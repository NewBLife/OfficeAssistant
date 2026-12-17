import Darwin
import Foundation

public struct FavoriteDirectory: Codable, Equatable, Identifiable {
    public let url: URL
    public var name: String
    public var id: URL { url }

    public init(url: URL, name: String? = nil) {
        self.url = url.standardizedFileURL
        self.name = name ?? url.lastPathComponent
    }
}

public struct MenuSettings: Codable, Equatable {
    public var monitoredDirectories: [URL]
    public var favorites: [FavoriteDirectory]
    public var enabledTemplates: [FileTemplateID]
    public var disabledCommands: Set<String>

    public static var defaults: MenuSettings {
        MenuSettings(monitoredDirectories: [SharedPaths.userHome],
                     favorites: [], enabledTemplates: FileTemplateID.allCases, disabledCommands: [])
    }
}

public enum SharedPaths {
    public static let appGroupID = "group.com.newb.FinderRightMouse"

    public static var userHome: URL {
        let path = getpwuid(getuid()).map { String(cString: $0.pointee.pw_dir) }
            ?? FileManager.default.homeDirectoryForCurrentUser.path
        return URL(fileURLWithPath: path, isDirectory: true)
    }

    public static var appGroupAvailable: Bool {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID) != nil
    }

    public static var root: URL {
        if let group = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID) {
            return group.appendingPathComponent("Data", isDirectory: true)
        }
        return userHome
            .appendingPathComponent("Library/Application Support/FinderRightMouse", isDirectory: true)
    }
}
