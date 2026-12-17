import Foundation

public final class SettingsStore {
    public static let changedNotification = Notification.Name("com.newb.FinderRightMouse.settingsChanged")
    private let url: URL

    public init(url: URL = SharedPaths.root.appendingPathComponent("settings.json")) {
        self.url = url
    }

    public func load() throws -> MenuSettings {
        guard FileManager.default.fileExists(atPath: url.path) else { return .defaults }
        return try JSONDecoder().decode(MenuSettings.self, from: Data(contentsOf: url))
    }

    public func save(_ settings: MenuSettings) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        let data = try JSONEncoder().encode(settings)
        try data.write(to: url, options: .atomic)
        DistributedNotificationCenter.default().post(name: Self.changedNotification, object: nil)
    }

    public func addFavorite(_ directory: URL) throws {
        let url = directory.standardizedFileURL
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory), isDirectory.boolValue else {
            throw CocoaError(.fileNoSuchFile)
        }
        var settings = try load()
        guard !settings.favorites.contains(where: { $0.url == url }) else { return }
        settings.favorites.append(FavoriteDirectory(url: url))
        try save(settings)
    }
}
