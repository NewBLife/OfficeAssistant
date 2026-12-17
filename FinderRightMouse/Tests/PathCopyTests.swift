import Foundation
import XCTest
@testable import FinderRightMouseCore

final class PathCopyTests: XCTestCase {
    func testBackgroundAndMultiplePaths() {
        let directory = URL(fileURLWithPath: "/tmp/example")
        let a = directory.appendingPathComponent("a.txt")
        let b = directory.appendingPathComponent("b.txt")
        XCTAssertEqual(PathCopyService.pathText(for: .background(directory), currentDirectory: directory), directory.path)
        XCTAssertEqual(PathCopyService.pathText(for: .items([a, b]), currentDirectory: directory),
                       a.path + "\n" + b.path)
    }
}
