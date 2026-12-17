import Foundation
import XCTest
@testable import FinderRightMouseCore

final class FileLockServiceTests: XCTestCase {
    func testLockAndUnlock() throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        FileManager.default.createFile(atPath: file.path, contents: Data())
        defer {
            try? FileLockService.setLocked(false, for: file)
            try? FileManager.default.removeItem(at: file)
        }
        XCTAssertFalse(try FileLockService.isLocked(file))
        try FileLockService.setLocked(true, for: file)
        XCTAssertTrue(try FileLockService.isLocked(file))
        try FileLockService.setLocked(false, for: file)
        XCTAssertFalse(try FileLockService.isLocked(file))
    }
}
