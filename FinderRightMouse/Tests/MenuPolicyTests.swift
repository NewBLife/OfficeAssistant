import Foundation
import XCTest
@testable import FinderRightMouseCore

final class MenuPolicyTests: XCTestCase {
    func testBackgroundMenuOrderAndActions() throws {
        let directory = try temporaryDirectory()
        let context = MenuContext(target: .background(directory), currentDirectory: directory)
        let items = MenuPolicy.menuItems(for: context, settings: .defaults,
                                         availability: .init(hostRunning: true, iTerm2Installed: true, vsCodeInstalled: true))
        XCTAssertEqual(items.map(\.title), ["新建文件", "常用目录", "截图", "拷贝路径", "添加到常用目录",
                                            "取消隐藏所有文件", "隐藏所有文件", "进入 终端", "进入 iTerm2", "进入 VSCode"])
        XCTAssertEqual(items.first?.children.map(\.title), ["文档", "Office", "代码"])
    }

    func testFileSelectionHidesFolderOnlyAndMultiSelectionActions() throws {
        let directory = try temporaryDirectory()
        let a = directory.appendingPathComponent("a.txt")
        let b = directory.appendingPathComponent("b.txt")
        FileManager.default.createFile(atPath: a.path, contents: Data())
        FileManager.default.createFile(atPath: b.path, contents: Data())
        let availability = AppAvailability(hostRunning: true, iTerm2Installed: false, vsCodeInstalled: false)
        let one = MenuPolicy.menuItems(for: .init(target: .items([a]), currentDirectory: directory),
                                       settings: .defaults, availability: availability)
        XCTAssertTrue(one.contains { $0.title == "锁定" })
        XCTAssertFalse(one.contains { $0.title == "添加到常用目录" })
        let many = MenuPolicy.menuItems(for: .init(target: .items([a, b]), currentDirectory: directory),
                                        settings: .defaults, availability: availability)
        XCTAssertFalse(many.contains { $0.title == "锁定" || $0.title.hasPrefix("进入 ") })
        XCTAssertTrue(many.contains { $0.title == "拷贝路径" })
    }

    func testAbsentHostDisablesActions() throws {
        let directory = try temporaryDirectory()
        let items = MenuPolicy.menuItems(for: .init(target: .background(directory), currentDirectory: directory),
                                         settings: .defaults,
                                         availability: .init(hostRunning: false, iTerm2Installed: false, vsCodeInstalled: false))
        XCTAssertFalse(items.first!.children.first!.children.first!.isEnabled)
        XCTAssertFalse(items.first { $0.title == "截图" }!.isEnabled)
    }

    func testNewFileTargetsSelectedFolder() throws {
        let directory = try temporaryDirectory()
        let folder = directory.appendingPathComponent("child", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let items = MenuPolicy.menuItems(for: .init(target: .items([folder]), currentDirectory: directory),
                                         settings: .defaults,
                                         availability: .init(hostRunning: true, iTerm2Installed: false, vsCodeInstalled: false))
        XCTAssertEqual(items.first?.children.first?.children.first?.command, .newFile(.txt, folder))
    }

    private func temporaryDirectory() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: url) }
        return url
    }
}
