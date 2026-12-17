import Foundation

public enum MenuCommand: Codable, Equatable {
    case newFile(FileTemplateID, URL)
    case openFavorite(URL)
    case screenshot
    case copyPath(FinderTarget, URL)
    case addFavorite(URL)
    case hideAll(URL)
    case restoreAll(URL)
    case setLock(URL, Bool)
    case openDirectory(URL, ExternalApp)
}

public struct MenuItemDescriptor: Equatable {
    public let title: String
    public let symbolName: String?
    public let command: MenuCommand?
    public let children: [MenuItemDescriptor]
    public let isEnabled: Bool

    public init(_ title: String, symbolName: String? = nil, command: MenuCommand? = nil,
                children: [MenuItemDescriptor] = [], isEnabled: Bool = true) {
        self.title = title
        self.symbolName = symbolName
        self.command = command
        self.children = children
        self.isEnabled = isEnabled
    }
}
