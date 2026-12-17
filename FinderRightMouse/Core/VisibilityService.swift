import Darwin
import Foundation

public struct ItemFailure: Equatable {
    public let url: URL
    public let message: String
}

public struct BatchResult {
    public var succeeded: [URL] = []
    public var failures: [ItemFailure] = []
}

public struct HiddenItemRecord: Codable, Equatable {
    public let originalURL: URL
    public let parentURL: URL
    public let device: UInt64
    public let inode: UInt64
    public let birthSeconds: Int64
    public let birthNanoseconds: Int64
}

public final class HiddenItemJournal {
    private let url: URL

    public init(url: URL = SharedPaths.root.appendingPathComponent("hidden-items.json")) {
        self.url = url
    }

    public func load() throws -> [HiddenItemRecord] {
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        return try JSONDecoder().decode([HiddenItemRecord].self, from: Data(contentsOf: url))
    }

    public func save(_ records: [HiddenItemRecord]) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        try JSONEncoder().encode(records).write(to: url, options: .atomic)
    }
}

public final class VisibilityService {
    private let journal: HiddenItemJournal

    public init(journal: HiddenItemJournal = HiddenItemJournal()) {
        self.journal = journal
    }

    public func candidateCount(in directory: URL) throws -> Int {
        try safeChildren(in: directory).filter { child in
            (try? hiddenState(of: child)) == false
        }.count
    }

    public func hideDirectChildren(in directory: URL) -> BatchResult {
        var result = BatchResult()
        do {
            let parent = try validatedDirectory(directory)
            var records = try journal.load()
            for child in try safeChildren(in: parent) {
                do {
                    guard try !hiddenState(of: child) else { continue }
                    let identity = try fileIdentity(of: child)
                    try setHidden(true, for: child)
                    let record = HiddenItemRecord(originalURL: child, parentURL: parent,
                                                  device: identity.device, inode: identity.inode,
                                                  birthSeconds: identity.birthSeconds,
                                                  birthNanoseconds: identity.birthNanoseconds)
                    if !records.contains(where: { $0.parentURL == parent && $0.device == identity.device &&
                        $0.inode == identity.inode && $0.birthSeconds == identity.birthSeconds &&
                        $0.birthNanoseconds == identity.birthNanoseconds }) {
                        records.append(record)
                        do { try journal.save(records) }
                        catch {
                            try? setHidden(false, for: child)
                            records.removeLast()
                            throw error
                        }
                    }
                    result.succeeded.append(child)
                } catch {
                    result.failures.append(ItemFailure(url: child, message: error.localizedDescription))
                }
            }
        } catch {
            result.failures.append(ItemFailure(url: directory, message: error.localizedDescription))
        }
        return result
    }

    public func restoreHiddenChildren(in directory: URL) -> BatchResult {
        var result = BatchResult()
        do {
            let parent = try validatedDirectory(directory)
            var records = try journal.load()
            let children = try safeChildren(in: parent)
            for record in records.filter({ $0.parentURL == parent }) {
                guard let currentURL = children.first(where: {
                    guard let identity = try? fileIdentity(of: $0) else { return false }
                    return identity.device == record.device && identity.inode == record.inode &&
                        identity.birthSeconds == record.birthSeconds && identity.birthNanoseconds == record.birthNanoseconds
                }) else {
                    result.failures.append(ItemFailure(url: record.originalURL,
                                                       message: "文件已移动或被替换，未更改其他文件。"))
                    continue
                }
                do {
                    let wasHidden = try hiddenState(of: currentURL)
                    if wasHidden { try setHidden(false, for: currentURL) }
                    let updatedRecords = records.filter { $0 != record }
                    do { try journal.save(updatedRecords) }
                    catch {
                        if wasHidden { try? setHidden(true, for: currentURL) }
                        throw error
                    }
                    records = updatedRecords
                    result.succeeded.append(currentURL)
                } catch {
                    result.failures.append(ItemFailure(url: currentURL, message: error.localizedDescription))
                }
            }
        } catch {
            result.failures.append(ItemFailure(url: directory, message: error.localizedDescription))
        }
        return result
    }

    private func validatedDirectory(_ directory: URL) throws -> URL {
        guard directory.isFileURL, let resolved = realpath(directory.path, nil) else {
            throw NewFileError.unsafeDirectory
        }
        defer { free(resolved) }
        guard String(cString: resolved) == directory.path else { throw NewFileError.unsafeDirectory }
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: directory.path, isDirectory: &isDirectory),
              isDirectory.boolValue else { throw NewFileError.unsafeDirectory }
        return directory
    }

    private func safeChildren(in directory: URL) throws -> [URL] {
        let parent = try validatedDirectory(directory)
        let urls = try FileManager.default.contentsOfDirectory(at: parent,
                                                               includingPropertiesForKeys: [.isSymbolicLinkKey, .isHiddenKey])
        return urls.filter { url in
            let values = try? url.resourceValues(forKeys: [.isSymbolicLinkKey])
            return values?.isSymbolicLink != true
        }
    }

    private func hiddenState(of url: URL) throws -> Bool {
        if url.lastPathComponent.hasPrefix(".") { return true }
        return try url.resourceValues(forKeys: [.isHiddenKey]).isHidden ?? false
    }

    private func setHidden(_ hidden: Bool, for url: URL) throws {
        var values = URLResourceValues()
        values.isHidden = hidden
        var mutableURL = url
        try mutableURL.setResourceValues(values)
    }

    private func fileIdentity(of url: URL) throws -> (device: UInt64, inode: UInt64,
                                                      birthSeconds: Int64, birthNanoseconds: Int64) {
        var info = stat()
        guard lstat(url.path, &info) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .ENOENT) }
        return (UInt64(info.st_dev), UInt64(info.st_ino),
                Int64(info.st_birthtimespec.tv_sec), Int64(info.st_birthtimespec.tv_nsec))
    }
}
