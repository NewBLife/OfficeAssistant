import Foundation
import XCTest

final class OfficeTemplateTests: XCTestCase {
    func testOfficeTemplatesHaveRequiredPackageParts() throws {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Resources/Templates")
        for (name, required) in [
            ("docx", "word/document.xml"),
            ("xlsx", "xl/workbook.xml"),
            ("pptx", "ppt/presentation.xml")
        ] {
            let file = root.appendingPathComponent("blank.\(name)")
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/usr/bin/unzip")
            process.arguments = ["-Z1", file.path]
            let output = Pipe()
            process.standardOutput = output
            try process.run()
            process.waitUntilExit()
            XCTAssertEqual(process.terminationStatus, 0, name)
            let listing = String(data: output.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
            XCTAssertTrue(listing.contains("[Content_Types].xml"), name)
            XCTAssertTrue(listing.contains(required), name)
        }
    }
}
