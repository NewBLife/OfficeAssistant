import Foundation

public struct AppAvailability {
    public var hostRunning: Bool
    public var iTerm2Installed: Bool
    public var vsCodeInstalled: Bool

    public init(hostRunning: Bool, iTerm2Installed: Bool, vsCodeInstalled: Bool) {
        self.hostRunning = hostRunning
        self.iTerm2Installed = iTerm2Installed
        self.vsCodeInstalled = vsCodeInstalled
    }
}

public enum MenuPolicy {
    public static func menuItems(for context: MenuContext, settings: MenuSettings,
                                 availability: AppAvailability) -> [MenuItemDescriptor] {
        let selected = context.target.selectedURLs
        let directory = context.currentDirectory.standardizedFileURL
        let newFileDirectory: URL = {
            guard selected.count == 1, let item = selected.first else { return directory }
            return isDirectory(item) ? item : item.deletingLastPathComponent()
        }()
        let enabled = availability.hostRunning
        var items: [MenuItemDescriptor] = []

        let categories = ["文档", "Office", "代码"]
        let templateGroups = categories.compactMap { category -> MenuItemDescriptor? in
            let templates = settings.enabledTemplates.filter { $0.category == category }
            guard !templates.isEmpty else { return nil }
            return MenuItemDescriptor(category, children: templates.map {
                MenuItemDescriptor($0.title, command: .newFile($0, newFileDirectory), isEnabled: enabled)
            })
        }
        if !templateGroups.isEmpty && !settings.disabledCommands.contains("newFile") {
            items.append(MenuItemDescriptor("新建文件", symbolName: "doc.badge.plus",
                                            children: templateGroups, isEnabled: enabled))
        }

        if !settings.disabledCommands.contains("favorites") {
            let favorites = settings.favorites.map {
                MenuItemDescriptor($0.name, symbolName: "folder", command: .openFavorite($0.url),
                                   isEnabled: enabled && isDirectory($0.url))
            }
            items.append(MenuItemDescriptor("常用目录", symbolName: "heart.fill", children: favorites,
                                            isEnabled: enabled && !favorites.isEmpty))
        }

        if !settings.disabledCommands.contains("screenshot") {
            items.append(MenuItemDescriptor("截图", symbolName: "camera.viewfinder",
                                            command: .screenshot, isEnabled: enabled))
        }
        if !settings.disabledCommands.contains("copyPath") {
            items.append(MenuItemDescriptor("拷贝路径", symbolName: "link",
                                            command: .copyPath(context.target, directory), isEnabled: enabled))
        }

        let favoriteTarget: URL? = {
            if selected.isEmpty { return directory }
            guard selected.count == 1, isDirectory(selected[0]) else { return nil }
            return selected[0]
        }()
        if let favoriteTarget, !settings.disabledCommands.contains("addFavorite") {
            items.append(MenuItemDescriptor("添加到常用目录", symbolName: "heart.badge.plus",
                                            command: .addFavorite(favoriteTarget), isEnabled: enabled))
        }

        if !settings.disabledCommands.contains("restoreAll") {
            items.append(MenuItemDescriptor("取消隐藏所有文件", symbolName: "eye",
                                            command: .restoreAll(directory), isEnabled: enabled))
        }
        if !settings.disabledCommands.contains("hideAll") {
            items.append(MenuItemDescriptor("隐藏所有文件", symbolName: "eye.slash",
                                            command: .hideAll(directory), isEnabled: enabled))
        }

        if selected.count == 1 && !settings.disabledCommands.contains("lock") {
            let locked = (try? FileLockService.isLocked(selected[0])) ?? false
            items.append(MenuItemDescriptor(locked ? "解锁" : "锁定", symbolName: "lock.fill",
                                            command: .setLock(selected[0], !locked), isEnabled: enabled))
        }

        if let openDirectory = targetDirectory(for: context.target, currentDirectory: directory) {
            if !settings.disabledCommands.contains("terminal") {
                items.append(MenuItemDescriptor("进入 终端", symbolName: "terminal",
                                                command: .openDirectory(openDirectory, .terminal), isEnabled: enabled))
            }
            if availability.iTerm2Installed && !settings.disabledCommands.contains("iTerm2") {
                items.append(MenuItemDescriptor("进入 iTerm2", symbolName: "terminal.fill",
                                                command: .openDirectory(openDirectory, .iTerm2), isEnabled: enabled))
            }
            if availability.vsCodeInstalled && !settings.disabledCommands.contains("vsCode") {
                items.append(MenuItemDescriptor("进入 VSCode", symbolName: "chevron.left.forwardslash.chevron.right",
                                                command: .openDirectory(openDirectory, .vsCode), isEnabled: enabled))
            }
        }
        return items
    }

    public static func targetDirectory(for target: FinderTarget, currentDirectory: URL) -> URL? {
        switch target {
        case .background: return currentDirectory
        case let .items(urls):
            guard urls.count == 1 else { return nil }
            return isDirectory(urls[0]) ? urls[0] : urls[0].deletingLastPathComponent()
        }
    }

    private static func isDirectory(_ url: URL) -> Bool {
        var isDirectory: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) && isDirectory.boolValue
    }
}
