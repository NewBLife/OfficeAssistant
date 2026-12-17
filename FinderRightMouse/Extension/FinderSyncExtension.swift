import AppKit
import FinderSync
import FinderRightMouseCore

final class FinderSyncExtension: FIFinderSync {
    private let settingsStore = SettingsStore()
    private let requestStore = CommandRequestStore()

    override init() {
        super.init()
        reloadCoverage()
        DistributedNotificationCenter.default().addObserver(self, selector: #selector(settingsChanged(_:)),
                                                            name: SettingsStore.changedNotification, object: nil)
    }

    deinit { DistributedNotificationCenter.default().removeObserver(self) }

    @objc private func settingsChanged(_ notification: Notification) { reloadCoverage() }

    private func reloadCoverage() {
        let settings = (try? settingsStore.load()) ?? .defaults
        FIFinderSyncController.default().directoryURLs = Set(settings.monitoredDirectories)
    }

    override func menu(for menuKind: FIMenuKind) -> NSMenu? {
        guard let context = context(for: menuKind) else { return nil }
        let settings = (try? settingsStore.load()) ?? .defaults
        let availability = AppAvailability(
            hostRunning: !NSRunningApplication.runningApplications(withBundleIdentifier: "com.newb.FinderRightMouse").isEmpty,
            iTerm2Installed: NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.googlecode.iterm2") != nil,
            vsCodeInstalled: NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.microsoft.VSCode") != nil
        )
        let menu = NSMenu(title: "FinderRightMouse")
        for descriptor in MenuPolicy.menuItems(for: context, settings: settings, availability: availability) {
            menu.addItem(makeMenuItem(descriptor))
        }
        if !availability.hostRunning {
            menu.addItem(.separator())
            let openApp = NSMenuItem(title: "打开 FinderRightMouse 以启用", action: #selector(openHostApp), keyEquivalent: "")
            openApp.target = self
            menu.addItem(openApp)
        }
        return menu
    }

    private func context(for kind: FIMenuKind) -> MenuContext? {
        let controller = FIFinderSyncController.default()
        guard let targeted = controller.targetedURL() else { return nil }
        switch kind {
        case .contextualMenuForItems, .contextualMenuForSidebar:
            let selected = controller.selectedItemURLs() ?? [targeted]
            guard !selected.isEmpty else { return nil }
            let current = selected[0].deletingLastPathComponent()
            return MenuContext(target: .items(selected), currentDirectory: current)
        case .contextualMenuForContainer:
            return MenuContext(target: .background(targeted), currentDirectory: targeted)
        default:
            return nil
        }
    }

    private func makeMenuItem(_ descriptor: MenuItemDescriptor) -> NSMenuItem {
        let item = NSMenuItem(title: descriptor.title, action: nil, keyEquivalent: "")
        item.isEnabled = descriptor.isEnabled
        if let symbol = descriptor.symbolName { item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: descriptor.title) }
        if let command = descriptor.command {
            item.action = #selector(performCommand(_:))
            item.target = self
            item.representedObject = CommandBox(command)
            if case let .openDirectory(_, app) = command {
                let bundleID: String
                switch app {
                case .terminal: bundleID = "com.apple.Terminal"
                case .iTerm2: bundleID = "com.googlecode.iterm2"
                case .vsCode: bundleID = "com.microsoft.VSCode"
                }
                if let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleID) {
                    item.image = NSWorkspace.shared.icon(forFile: appURL.path)
                }
            }
        }
        if !descriptor.children.isEmpty {
            let submenu = NSMenu(title: descriptor.title)
            descriptor.children.forEach { submenu.addItem(makeMenuItem($0)) }
            item.submenu = submenu
        }
        return item
    }

    @objc private func performCommand(_ sender: NSMenuItem) {
        guard let box = sender.representedObject as? CommandBox else { return }
        do {
            let url = try requestStore.create(box.command)
            guard NSWorkspace.shared.open(url) else {
                requestStore.discard(url)
                throw CommandRequestError.hostUnavailable
            }
        } catch {
            let alert = NSAlert(error: error)
            alert.runModal()
        }
    }

    @objc private func openHostApp() {
        guard let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.newb.FinderRightMouse") else { return }
        NSWorkspace.shared.openApplication(at: appURL, configuration: .init(), completionHandler: nil)
    }
}

private final class CommandBox: NSObject {
    let command: MenuCommand
    init(_ command: MenuCommand) { self.command = command }
}
