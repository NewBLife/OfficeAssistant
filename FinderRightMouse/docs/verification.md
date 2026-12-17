# 验证记录

日期：2026-12-17

## 已完成的静态检查

- `plutil -lint`：Xcode 工程、主应用与扩展的 Info.plist 均通过。
- `xmllint --noout`：DOCX、XLSX、PPTX 包内的 XML 和关系文件均可解析。
- `unzip -tqq`：三个 Office 模板包均通过完整性检查。
- `bash -n`：模板、构建和测试脚本通过语法检查。
- Ruby 工程生成脚本已重新运行，26 个 Swift 源文件引用均指向现有文件。
- Xcode 27.2 安装后，已用 `swiftc -typecheck` 分别检查核心模块、主应用、Finder 扩展和测试源文件，均通过。静态类型检查仍无法替代完整构建、执行测试与 Finder 扩展加载验证。
- 尝试通过已安装的 PowerPoint 进行应用级打开验证时，应用控制服务连续两次异常退出；未取得可用验证结果。

## 已完成的构建与系统检查

- Xcode 许可已确认；`bash FinderRightMouse/scripts/test.sh`：17 项通过，0 项失败。
- `bash FinderRightMouse/scripts/build-app.sh`：Release 应用已生成；`codesign --verify --deep --strict` 通过，Finder 扩展和三类 Office 模板均在应用包内。
- 修复动态框架安装名后，应用可保持运行；系统日志确认先前扩展因未启用 App Sandbox 被拒绝，补充沙盒权限后插件已被 macOS 接受。
- 应用已安装在 `~/Applications/FinderRightMouse.app`；`pluginkit` 显示对应 Finder Sync 扩展已启用，主应用和扩展进程均已启动。
- 首次运行的覆盖目录改为通过系统用户账户取得实际主目录，避免沙盒扩展监控自己的容器目录；修正后 17 项测试再次全部通过，已更新安装包。

## 待执行的 Finder 交互检查

由于本次图形界面控制服务异常退出，尚未目视检查 Finder 右键菜单和逐项点击效果。请在 Finder 中依次检查：

1. 在主目录和额外覆盖目录分别右键窗口空白处、文件、文件夹、多选项。
2. 在 Word、Excel、PowerPoint 中打开并保存各自空白模板创建的文件。
3. 验证重名文件不覆盖、原本隐藏文件不被恢复、替换文件不被旧记录误操作、只读目录报告失败。
4. 验证系统截图、路径复制、终端、iTerm2、VSCode；未安装应用的菜单项目应隐藏。
5. 关闭设置窗口后，从菜单栏重新打开；再次在 Finder 右键新建文件，确认命名窗口出现。关闭主应用后确认扩展显示重新打开提示。

实机结果填写在此文档后再宣布可用。
