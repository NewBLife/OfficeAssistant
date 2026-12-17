import Foundation
import XCTest
@testable import FinderRightMouseCore

final class CommandRequestStoreTests: XCTestCase {
    func testCommandCanBeConsumedOnlyOnce() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = CommandRequestStore(requestsDirectory: directory)
        let command = MenuCommand.newFile(.swift, directory)
        let requestURL = try store.create(command)
        XCTAssertEqual(try store.consume(requestURL), command)
        XCTAssertThrowsError(try store.consume(requestURL))
    }

    func testRejectsUnrelatedURL() {
        let store = CommandRequestStore()
        XCTAssertThrowsError(try store.consume(URL(string: "https://example.com/command/fake")!))
    }
}
