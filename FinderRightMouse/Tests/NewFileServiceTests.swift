import Foundation
import XCTest
@testable import FinderRightMouseCore

final class NewFileServiceTests: XCTestCase {
    func testAllTemplateExtensionsAndNonOverwrite() throws {
        let directory = try temporaryDirectory()
        let service = NewFileService(templatesDirectory: templateDirectory())
        for template in FileTemplateID.allCases {
            let url = try service.createFile(named: "Example", template: template, in: directory)
            XCTAssertEqual(url.pathExtension, template.fileExtension)
            XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
            XCTAssertThrowsError(try service.createFile(named: "Example", template: template, in: directory))
        }
        let json = try Data(contentsOf: directory.appendingPathComponent("Example.json"))
        XCTAssertNoThrow(try JSONSerialization.jsonObject(with: json))
    }

    func testExistingFileContentIsNeverOverwritten() throws {
        let directory = try temporaryDirectory()
        let file = directory.appendingPathComponent("Example.txt")
        try Data("original".utf8).write(to: file)
        let service = NewFileService(templatesDirectory: templateDirectory())
        XCTAssertThrowsError(try service.createFile(named: "Example", template: .txt, in: directory))
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "original")
    }

    func testInvalidNameAndSymlinkDirectory() throws {
        let directory = try temporaryDirectory()
        let service = NewFileService(templatesDirectory: templateDirectory())
        XCTAssertThrowsError(try service.createFile(named: "../escape", template: .txt, in: directory))
        let link = directory.deletingLastPathComponent().appendingPathComponent("link-" + UUID().uuidString)
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: directory)
        defer { try? FileManager.default.removeItem(at: link) }
        XCTAssertThrowsError(try service.createFile(named: "safe", template: .txt, in: link))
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

    private func templateDirectory() -> URL {
        URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Resources/Templates")
    }
}
