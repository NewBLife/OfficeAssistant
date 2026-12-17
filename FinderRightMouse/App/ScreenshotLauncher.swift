import Foundation

public enum ScreenshotLauncher {
    public static func startInteractiveCapture() throws {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        process.arguments = ["-i", "-p"]
        try process.run()
    }
}
