import AppKit
import FinderRightMouseCore
import SwiftUI

struct NewFileRequest: Identifiable {
    let id = UUID()
    let template: FileTemplateID
    let directory: URL
}

struct HideRequest: Identifiable {
    let id = UUID()
    let directory: URL
    let count: Int
}

@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()
    @Published var settings: MenuSettings
    @Published var newFileRequest: NewFileRequest?
    @Published var hideRequest: HideRequest?
    @Published var message: String?

    private let settingsStore = SettingsStore()
    private let requestStore = CommandRequestStore()
    private let visibility = VisibilityService()

    init() {
        settings = (try? settingsStore.load()) ?? .defaults
    }

    @discardableResult
    func handle(url: URL) -> Bool {
        do {
            let command = try requestStore.consume(url)
            try handle(command)
            switch command {
            case .newFile, .hideAll: return true
            default: return false
            }
        } catch {
            message = error.localizedDescription
            return true
        }
    }

    private func handle(_ command: MenuCommand) throws {
        switch command {
        case let .newFile(template, directory):
            newFileRequest = NewFileRequest(template: template, directory: directory)
        case let .openFavorite(url):
            guard NSWorkspace.shared.open(url) else { throw CocoaError(.fileReadUnknown) }
        case .screenshot:
            try ScreenshotLauncher.startInteractiveCapture()
        case let .copyPath(target, directory):
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(PathCopyService.pathText(for: target, currentDirectory: directory), forType: .string)
        case let .addFavorite(directory):
            try settingsStore.addFavorite(directory)
            settings = try settingsStore.load()
        case let .hideAll(directory):
            hideRequest = HideRequest(directory: directory, count: try visibility.candidateCount(in: directory))
        case let .restoreAll(directory):
            show(visibility.restoreHiddenChildren(in: directory), verb: "恢复")
        case let .setLock(url, locked):
            try FileLockService.setLocked(locked, for: url)
        case let .openDirectory(directory, app):
            ApplicationLauncher.open(directory, in: app) { [weak self] result in
                DispatchQueue.main.async {
                    if case let .failure(error) = result {
                        self?.message = error.localizedDescription
                        (NSApp.delegate as? AppDelegate)?.showSettings()
                    }
                }
            }
        }
    }

    func createFile(named name: String, request: NewFileRequest) {
        do {
            let templates = Bundle.main.resourceURL!.appendingPathComponent("Templates", isDirectory: true)
            let url = try NewFileService(templatesDirectory: templates)
                .createFile(named: name, template: request.template, in: request.directory)
            NSWorkspace.shared.activateFileViewerSelecting([url])
            newFileRequest = nil
        } catch { message = error.localizedDescription }
    }

    func confirmHide(_ request: HideRequest) {
        hideRequest = nil
        show(visibility.hideDirectChildren(in: request.directory), verb: "隐藏")
    }

    func saveSettings() {
        do { try settingsStore.save(settings) }
        catch { message = error.localizedDescription }
    }

    func addMonitoredDirectory(_ url: URL) {
        let normalized = url.standardizedFileURL
        guard !settings.monitoredDirectories.contains(normalized) else { return }
        settings.monitoredDirectories.append(normalized)
        saveSettings()
    }

    func removeMonitoredDirectory(_ url: URL) {
        settings.monitoredDirectories.removeAll { $0 == url }
        saveSettings()
    }

    func removeFavorite(_ url: URL) {
        settings.favorites.removeAll { $0.url == url }
        saveSettings()
    }

    func addFavorite(_ url: URL) {
        do {
            try settingsStore.addFavorite(url)
            settings = try settingsStore.load()
        } catch { message = error.localizedDescription }
    }

    private func show(_ result: BatchResult, verb: String) {
        let summary = "\(verb)成功 \(result.succeeded.count) 项，失败 \(result.failures.count) 项。"
        let details = result.failures.prefix(5).map { "\($0.url.lastPathComponent)：\($0.message)" }.joined(separator: "\n")
        message = details.isEmpty ? summary : summary + "\n" + details
    }
}
