# FinderRightMouse

Finder 右键增强工具，使用 SwiftUI 主应用和 Finder Sync 扩展。首版提供新建 TXT、Markdown、Office 和代码文件，常用目录、截图、路径复制、隐藏与恢复、锁定，以及用终端、iTerm2、VSCode 打开目录。

## 环境

- macOS 14 或更新版本
- Xcode 16 或更新版本，以及 Xcode Command Line Tools
- 本机开发阶段使用临时签名；公开分发前需要开发者签名、公证、App Group 共享容器和更完整的兼容性验证

## 构建

在上级工作区运行：

```bash
bash FinderRightMouse/scripts/test.sh
bash FinderRightMouse/scripts/build-app.sh
```

生成的应用位于 `FinderRightMouse/dist/FinderRightMouse.app`。工程文件由 `scripts/generate-project.rb` 生成并已纳入版本管理；增减 Swift 源文件后重新运行 `ruby --disable-gems FinderRightMouse/scripts/generate-project.rb`。

## 开始使用

1. 将应用复制到“应用程序”目录并打开一次。本机已安装在 `~/Applications/FinderRightMouse.app`。
2. 在系统设置的“隐私与安全性 → 扩展”中启用 FinderRightMouse 的 Finder 扩展。
3. 在应用的“覆盖范围”中确认主目录，并按需添加外接磁盘或其他文件夹。
4. 在 Finder 的受覆盖目录中右键文件、文件夹或空白处。

应用启动后在菜单栏后台运行，不显示 Dock 图标，也不会自动打开设置。通过菜单栏可打开设置或退出；关闭设置窗口后，Finder 操作仍可使用。完全退出应用后，扩展会显示打开应用的提示。Finder 决定扩展菜单在原生右键菜单中的最终位置与外观。

## 数据

当前本机版将设置、常用目录、操作请求与隐藏恢复记录保存在 `~/Library/Application Support/FinderRightMouse/`。Finder 扩展启用了 App Sandbox，并通过仅覆盖该目录的本机临时文件访问权限共享数据。后续分发版应改用 App Group `group.com.newb.FinderRightMouse` 和正式开发者签名。恢复命令只处理本工具成功隐藏的项目；移动到其他目录或被替换的项目不会按旧路径恢复。新建文件不会覆盖同名文件。

设计与实施计划分别见 [设计规格](../docs/superpowers/specs/2026-12-14-finder-right-click-design.md)和[实施计划](../docs/superpowers/plans/2026-12-14-finder-right-click.md)。
