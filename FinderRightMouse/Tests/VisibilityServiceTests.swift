import Foundation
import XCTest
@testable import FinderRightMouseCore

final class VisibilityServiceTests: XCTestCase {
    func testHideAndRestorePreservesPreviouslyHiddenFile() throws {
        let directory = try temporaryDirectory()
        let target = directory.appendingPathComponent("target", isDirectory: true)
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        let visible = target.appendingPathComponent("visible.txt")
        let alreadyHidden = target.appendingPathComponent(".private")
        FileManager.default.createFile(atPath: visible.path, contents: Data())
        FileManager.default.createFile(atPath: alreadyHidden.path, contents: Data())
        let journal = HiddenItemJournal(url: directory.appendingPathComponent("journal.json"))
        let service = VisibilityService(journal: journal)
        let hidden = service.hideDirectChildren(in: target)
        XCTAssertTrue(hidden.succeeded.contains(visible), "\(hidden.failures)")
        XCTAssertFalse(hidden.succeeded.contains(alreadyHidden))
        let restored = service.restoreHiddenChildren(in: target)
        XCTAssertTrue(restored.succeeded.contains(visible))
        XCTAssertTrue(try alreadyHidden.resourceValues(forKeys: [.isHiddenKey]).isHidden ?? false)
    }

    func testReplacedFileIsNotRestoredByPath() throws {
        let directory = try temporaryDirectory()
        let target = directory.appendingPathComponent("target", isDirectory: true)
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        let item = target.appendingPathComponent("item.txt")
        FileManager.default.createFile(atPath: item.path, contents: Data())
        let service = VisibilityService(journal: HiddenItemJournal(url: directory.appendingPathComponent("journal.json")))
        XCTAssertEqual(service.hideDirectChildren(in: target).succeeded.count, 1)
        try FileManager.default.removeItem(at: item)
        FileManager.default.createFile(atPath: item.path, contents: Data())
        let result = service.restoreHiddenChildren(in: target)
        XCTAssertTrue(result.succeeded.isEmpty)
        XCTAssertEqual(result.failures.count, 1)
    }

    func testSymlinkOutsideDirectoryIsSkipped() throws {
        let directory = try temporaryDirectory()
        let target = directory.appendingPathComponent("target", isDirectory: true)
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        let outside = directory.appendingPathComponent("outside.txt")
        FileManager.default.createFile(atPath: outside.path, contents: Data())
        let link = target.appendingPathComponent("link.txt")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: outside)
        let service = VisibilityService(journal: HiddenItemJournal(url: directory.appendingPathComponent("journal.json")))
        XCTAssertEqual(service.hideDirectChildren(in: target).succeeded.count, 0)
        XCTAssertFalse(try outside.resourceValues(forKeys: [.isHiddenKey]).isHidden ?? false)
    }

    private func temporaryDirectory() throws -> URL {
        let physical = realpath(FileManager.default.temporaryDirectory.path, nil)!
        defer { free(physical) }
        let url = URL(fileURLWithPath: String(cString: physical))
            .appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: url) }
        return url
    }
}
