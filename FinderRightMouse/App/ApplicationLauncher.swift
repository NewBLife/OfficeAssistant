import AppKit
import Foundation
import FinderRightMouseCore

public enum ApplicationLauncher {
    public static func bundleID(for app: ExternalApp) -> String {
        switch app {
        case .terminal: return "com.apple.Terminal"
        case .iTerm2: return "com.googlecode.iterm2"
        case .vsCode: return "com.microsoft.VSCode"
        }
    }

    public static func isInstalled(_ app: ExternalApp) -> Bool {
        NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleID(for: app)) != nil
    }

    public static func open(_ directory: URL, in app: ExternalApp,
                            completion: @escaping (Result<Void, Error>) -> Void) {
        guard let appURL = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleID(for: app)) else {
            completion(.failure(CocoaError(.fileNoSuchFile)))
            return
        }
        NSWorkspace.shared.open([directory], withApplicationAt: appURL, configuration: .init()) { _, error in
            if let error { completion(.failure(error)) }
            else { completion(.success(())) }
        }
    }
}
