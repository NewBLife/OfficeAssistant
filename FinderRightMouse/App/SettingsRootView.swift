import FinderSync
import SwiftUI
import UniformTypeIdentifiers
import FinderRightMouseCore

struct SettingsRootView: View {
    @ObservedObject var model: AppModel
    @State private var newFileName = "未命名"
    @State private var pickingDirectory = false
    @State private var pickingFavorite = false
    @State private var extensionStatus: ExtensionStatus = .disabled

    var body: some View {
        TabView {
            Form {
                Text("Finder 右键扩展")
                    .font(.headline)
                Text(extensionStatus.description)
                if !SharedPaths.appGroupAvailable {
                    Text("当前使用本机应用支持目录保存设置与操作记录。")
                        .foregroundStyle(.secondary)
                }
                Button("刷新扩展状态") { extensionStatus = .query() }
                Button("打开系统扩展设置") {
                    FIFinderSyncController.showExtensionManagementInterface()
                }
                Text("首次使用请在系统设置 → 隐私与安全性 → 扩展中启用 FinderRightMouse。")
                Text("Finder 决定扩展菜单最终的外观和位置。")
                    .foregroundStyle(.secondary)
                Button("添加覆盖目录") { pickingDirectory = true }
                ForEach(model.settings.monitoredDirectories, id: \.self) { url in
                    HStack {
                        Text(url.path).lineLimit(1)
                        Spacer()
                        Button("移除") { model.removeMonitoredDirectory(url) }
                    }
                }
            }
            .padding()
            .tabItem { Label("覆盖范围", systemImage: "folder") }

            Form {
                Text("常用目录").font(.headline)
                Button("添加常用目录") { pickingFavorite = true }
                ForEach(model.settings.favorites) { favorite in
                    HStack {
                        Text(favorite.name)
                        Text(favorite.url.path).foregroundStyle(.secondary).lineLimit(1)
                        Spacer()
                        Button("移除") { model.removeFavorite(favorite.url) }
                    }
                }
                if model.settings.favorites.isEmpty { Text("在 Finder 中右键添加常用目录。") }
            }
            .padding()
            .tabItem { Label("常用目录", systemImage: "heart") }

            Form {
                Text("菜单项目").font(.headline)
                commandToggle("新建文件", id: "newFile")
                commandToggle("常用目录", id: "favorites")
                commandToggle("截图", id: "screenshot")
                commandToggle("拷贝路径", id: "copyPath")
                commandToggle("添加到常用目录", id: "addFavorite")
                commandToggle("取消隐藏所有文件", id: "restoreAll")
                commandToggle("隐藏所有文件", id: "hideAll")
                commandToggle("锁定 / 解锁", id: "lock")
                commandToggle("进入 终端", id: "terminal")
                commandToggle("进入 iTerm2", id: "iTerm2")
                commandToggle("进入 VSCode", id: "vsCode")
            }
            .padding()
            .tabItem { Label("菜单", systemImage: "list.bullet") }

            Form {
                Text("新建文件类型").font(.headline)
                ForEach(FileTemplateID.allCases) { template in
                    Toggle(template.title, isOn: Binding(
                        get: { model.settings.enabledTemplates.contains(template) },
                        set: { enabled in
                            if enabled && !model.settings.enabledTemplates.contains(template) {
                                model.settings.enabledTemplates.append(template)
                            } else if !enabled {
                                model.settings.enabledTemplates.removeAll { $0 == template }
                            }
                            model.saveSettings()
                        }
                    ))
                }
            }
            .padding()
            .tabItem { Label("文件模板", systemImage: "doc.badge.plus") }
        }
        .fileImporter(isPresented: $pickingDirectory, allowedContentTypes: [.folder]) { result in
            if case let .success(url) = result { model.addMonitoredDirectory(url) }
        }
        .onAppear { extensionStatus = .query() }
        .fileImporter(isPresented: $pickingFavorite, allowedContentTypes: [.folder]) { result in
            if case let .success(url) = result { model.addFavorite(url) }
        }
        .sheet(item: $model.newFileRequest) { request in
            VStack(alignment: .leading, spacing: 16) {
                Text("新建 \(request.template.title)").font(.headline)
                Text(request.directory.path).foregroundStyle(.secondary)
                TextField("文件名", text: $newFileName)
                HStack {
                    Spacer()
                    Button("取消") { model.newFileRequest = nil }
                    Button("创建") { model.createFile(named: newFileName, request: request) }
                        .keyboardShortcut(.defaultAction)
                }
            }
            .padding(24)
            .frame(width: 420)
        }
        .sheet(item: $model.hideRequest) { request in
            VStack(alignment: .leading, spacing: 16) {
                Text("隐藏当前目录中的 \(request.count) 项？").font(.headline)
                Text("仅处理当前目录。本工具会记录成功隐藏的项目，供“取消隐藏所有文件”恢复。")
                HStack {
                    Spacer()
                    Button("取消") { model.hideRequest = nil }
                    Button("隐藏") { model.confirmHide(request) }
                        .keyboardShortcut(.defaultAction)
                }
            }
            .padding(24)
            .frame(width: 420)
        }
        .alert("操作结果", isPresented: Binding(
            get: { model.message != nil },
            set: { if !$0 { model.message = nil } }
        )) { Button("确定") { model.message = nil } } message: {
            Text(model.message ?? "")
        }
    }

    private func commandToggle(_ title: String, id: String) -> some View {
        Toggle(title, isOn: Binding(
            get: { !model.settings.disabledCommands.contains(id) },
            set: { enabled in
                if enabled { model.settings.disabledCommands.remove(id) }
                else { model.settings.disabledCommands.insert(id) }
                model.saveSettings()
            }
        ))
    }
}
