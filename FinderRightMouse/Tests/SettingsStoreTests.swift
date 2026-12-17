import Foundation
import XCTest
@testable import FinderRightMouseCore

final class SettingsStoreTests: XCTestCase {
    func testDefaultCoverageAndRoundTrip() throws {
        let directory = try temporaryDirectory()
        let store = SettingsStore(url: directory.appendingPathComponent("settings.json"))
        XCTAssertEqual(try store.load().monitoredDirectories,
                       [FileManager.default.homeDirectoryForCurrentUser])
        var settings = try store.load()
        settings.enabledTemplates = [.txt, .docx]
        try store.save(settings)
        XCTAssertEqual(try store.load(), settings)
    }

    func testDuplicateFavoriteIsIgnored() throws {
        let directory = try temporaryDirectory()
        let store = SettingsStore(url: directory.appendingPathComponent("settings.json"))
        try store.addFavorite(directory)
        try store.addFavorite(directory)
        XCTAssertEqual(try store.load().favorites.count, 1)
    }

    private func temporaryDirectory() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: url) }
        return url
    }
}
