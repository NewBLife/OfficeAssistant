import Darwin
import Foundation

public enum NewFileError: LocalizedError {
    case invalidName
    case unsafeDirectory
    case alreadyExists
    case templateMissing(FileTemplateID)

    public var errorDescription: String? {
        switch self {
        case .invalidName: return "文件名不能为空，也不能包含路径分隔符。"
        case .unsafeDirectory: return "目标目录不可用，或它经过符号链接跳转。"
        case .alreadyExists: return "同名文件已存在，请修改名称。"
        case let .templateMissing(template): return "缺少 \(template.title) 的空白模板。"
        }
    }
}

public final class NewFileService {
    private let templatesDirectory: URL

    public init(templatesDirectory: URL) {
        self.templatesDirectory = templatesDirectory
    }

    public func createFile(named name: String, template: FileTemplateID, in directory: URL) throws -> URL {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed != ".", trimmed != "..",
              !trimmed.contains("/"), !trimmed.contains(":") else { throw NewFileError.invalidName }
        guard directory.isFileURL,
              let directoryRealPath = realPath(directory),
              directoryRealPath == directory.path else { throw NewFileError.unsafeDirectory }
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: directory.path, isDirectory: &isDirectory),
              isDirectory.boolValue else { throw NewFileError.unsafeDirectory }

        let suffix = "." + template.fileExtension
        let fileName = trimmed.lowercased().hasSuffix(suffix.lowercased()) ? trimmed : trimmed + suffix
        let destination = directory.appendingPathComponent(fileName, isDirectory: false)
        let data: Data
        if let initial = template.initialText {
            data = Data(initial.utf8)
        } else {
            let source = templatesDirectory.appendingPathComponent("blank.\(template.fileExtension)")
            guard FileManager.default.fileExists(atPath: source.path) else { throw NewFileError.templateMissing(template) }
            data = try Data(contentsOf: source)
        }

        let directoryDescriptor = open(directory.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
        guard directoryDescriptor >= 0 else { throw NewFileError.unsafeDirectory }
        defer { _ = close(directoryDescriptor) }
        let descriptor = openat(directoryDescriptor, fileName, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o644)
        guard descriptor >= 0 else {
            if errno == EEXIST { throw NewFileError.alreadyExists }
            throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
        }
        do {
            try data.withUnsafeBytes { bytes in
                guard let base = bytes.baseAddress else { return }
                var offset = 0
                while offset < bytes.count {
                    let count = write(descriptor, base.advanced(by: offset), bytes.count - offset)
                    if count < 0 && errno == EINTR { continue }
                    guard count > 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
                    offset += count
                }
            }
            guard close(descriptor) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        } catch {
            _ = close(descriptor)
            _ = unlinkat(directoryDescriptor, fileName, 0)
            throw error
        }
        return destination
    }

    private func realPath(_ url: URL) -> String? {
        guard let result = realpath(url.path, nil) else { return nil }
        defer { free(result) }
        return String(cString: result)
    }
}
