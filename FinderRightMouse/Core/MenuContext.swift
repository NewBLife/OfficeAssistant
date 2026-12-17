import Foundation

public enum FinderTarget: Codable, Equatable {
    case background(URL)
    case items([URL])

    public var selectedURLs: [URL] {
        if case let .items(urls) = self { return urls }
        return []
    }
}

public struct MenuContext: Codable, Equatable {
    public let target: FinderTarget
    public let currentDirectory: URL

    public init(target: FinderTarget, currentDirectory: URL) {
        self.target = target
        self.currentDirectory = currentDirectory
    }
}

public enum ExternalApp: String, Codable, CaseIterable {
    case terminal
    case iTerm2
    case vsCode
}
