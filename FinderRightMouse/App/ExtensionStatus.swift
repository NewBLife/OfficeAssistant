import FinderSync

enum ExtensionStatus: Equatable {
    case enabled
    case disabled

    static func query() -> ExtensionStatus {
        FIFinderSyncController.isExtensionEnabled ? .enabled : .disabled
    }

    var description: String {
        switch self {
        case .enabled: return "Finder 扩展已启用"
        case .disabled: return "Finder 扩展尚未启用"
        }
    }
}
