import Darwin
import Foundation

public enum FileLockService {
    public static func isLocked(_ url: URL) throws -> Bool {
        var info = stat()
        guard lstat(url.path, &info) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .ENOENT) }
        return (info.st_flags & UInt32(UF_IMMUTABLE)) != 0
    }

    public static func setLocked(_ locked: Bool, for url: URL) throws {
        var info = stat()
        guard lstat(url.path, &info) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .ENOENT) }
        let flag = UInt32(UF_IMMUTABLE)
        let newFlags = locked ? info.st_flags | flag : info.st_flags & ~flag
        guard chflags(url.path, newFlags) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EPERM) }
    }
}
