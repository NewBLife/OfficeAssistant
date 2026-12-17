import AppKit
import SwiftUI
import FinderRightMouseCore

@main
struct FinderRightMouseApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        MenuBarExtra("FinderRightMouse", systemImage: "cursorarrow.click.2") {
            Button("打开设置") { appDelegate.showSettings() }
            Divider()
            Button("退出") { NSApp.terminate(nil) }
        }
    }
}

@MainActor final class AppDelegate: NSObject, NSApplicationDelegate {
    private var settingsWindow: NSWindow?

    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls {
            if AppModel.shared.handle(url: url) { showSettings() }
        }
    }

    func showSettings() {
        if settingsWindow == nil {
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 680, height: 560),
                                  styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                  backing: .buffered, defer: false)
            window.title = "FinderRightMouse"
            window.isReleasedWhenClosed = false
            window.contentView = NSHostingView(rootView: SettingsRootView(model: AppModel.shared)
                .frame(minWidth: 620, minHeight: 500))
            window.center()
            settingsWindow = window
        }
        settingsWindow?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
}
