import Foundation

public enum CommandRequestError: LocalizedError {
    case invalidURL
    case missingRequest
    case hostUnavailable

    public var errorDescription: String? {
        switch self {
        case .invalidURL: return "无效的菜单操作请求。"
        case .missingRequest: return "菜单操作请求已过期，请重试。"
        case .hostUnavailable: return "无法打开 FinderRightMouse，请重新启动应用。"
        }
    }
}

public final class CommandRequestStore {
    private let requestsDirectory: URL

    public init(requestsDirectory: URL = SharedPaths.root.appendingPathComponent("Requests", isDirectory: true)) {
        self.requestsDirectory = requestsDirectory
    }

    public func create(_ command: MenuCommand) throws -> URL {
        try FileManager.default.createDirectory(at: requestsDirectory, withIntermediateDirectories: true)
        let id = UUID().uuidString
        let file = requestsDirectory.appendingPathComponent(id + ".json")
        try JSONEncoder().encode(command).write(to: file, options: .atomic)
        guard let url = URL(string: "finderrightmouse://command/\(id)") else { throw CommandRequestError.invalidURL }
        return url
    }

    public func consume(_ url: URL) throws -> MenuCommand {
        guard url.scheme == "finderrightmouse", url.host == "command",
              let id = UUID(uuidString: url.lastPathComponent) else { throw CommandRequestError.invalidURL }
        let file = requestsDirectory.appendingPathComponent(id.uuidString + ".json")
        guard FileManager.default.fileExists(atPath: file.path) else { throw CommandRequestError.missingRequest }
        let command = try JSONDecoder().decode(MenuCommand.self, from: Data(contentsOf: file))
        try FileManager.default.removeItem(at: file)
        return command
    }

    public func discard(_ url: URL) {
        guard url.scheme == "finderrightmouse", url.host == "command",
              let id = UUID(uuidString: url.lastPathComponent) else { return }
        try? FileManager.default.removeItem(at: requestsDirectory.appendingPathComponent(id.uuidString + ".json"))
    }
}
