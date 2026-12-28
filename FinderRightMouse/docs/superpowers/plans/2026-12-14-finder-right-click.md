# Finder Right Click Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a SwiftUI macOS app with a Finder Sync extension that places the approved file and directory actions in Finder's native context menu.

**Architecture:** A dedicated app under `FinderRightMouse/` contains a SwiftUI menu bar host, an AppKit Finder Sync extension, and a shared Swift framework. The extension derives context and menu items; the host performs confirmed file writes. A shared settings store and request channel connect the two processes.

**Tech Stack:** Swift 6, SwiftUI, AppKit, FinderSync, Foundation, Xcode project, XCTest, macOS 14+; no third-party runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-finder-right-click-design.md`

## Global Constraints

- The product is a separate Finder-only macOS app; its app UI uses SwiftUI and its menu uses Finder Sync Extension.
- Match the reference menu names, icons, and order where Finder allows; Finder controls final placement and appearance.
- Default monitored scope is the user's home directory and descendants; extra directories are user-configured.
- New-file types are TXT, Markdown, DOCX, XLSX, PPTX, Swift, Python, JavaScript, TypeScript, HTML, CSS, JSON, and Shell.
- Never overwrite an existing file. Office formats must be valid documents; JSON must contain valid initial JSON.
- Hide and restore operate on direct children of the current directory; restore only items this app successfully hid.
- First release is for local use; keep signing and packaging boundaries suitable for later distribution.

## Review Focus

- A symlink pointing outside the target directory must not make batch hide or create write outside the selected directory; Task 5 tests this.
- A file created between name validation and creation must survive unchanged, with a collision result returned; Task 4 tests this.
- A moved or replaced hidden file must not be restored by path alone; Task 5 tests identity checks.
- An absent host process must produce a visible unavailable state, not silently discard a menu command; Task 2 tests this.
- A stale favorite or missing external app must not crash menu generation; Tasks 3 and 6 test this.

---

## File map

- `FinderRightMouse/FinderRightMouse.xcodeproj/project.pbxproj`: app, extension, shared framework, tests, embedding, and signing settings.
- `FinderRightMouse/App/`: SwiftUI settings, menu bar lifecycle, command receiver, and result UI.
- `FinderRightMouse/Extension/`: Finder context acquisition, menu construction, and command dispatch.
- `FinderRightMouse/Core/`: pure menu policy, configuration models, file operations, and integrations.
- `FinderRightMouse/Resources/Templates/`: valid blank Office packages and text templates.
- `FinderRightMouse/Tests/`: unit and integration tests by component.
- `FinderRightMouse/scripts/`: build, test, and local installation checks.

### Task 1: Buildable app and embedded Finder extension

**Files:**
- Create: `FinderRightMouse/FinderRightMouse.xcodeproj/project.pbxproj`
- Create: `FinderRightMouse/App/FinderRightMouseApp.swift`, `FinderRightMouse/App/SettingsRootView.swift`
- Create: `FinderRightMouse/Extension/FinderSyncExtension.swift`, `FinderRightMouse/Extension/Info.plist`
- Create: `FinderRightMouse/Core/MenuContext.swift`
- Create: `FinderRightMouse/Tests/ProjectSmokeTests.swift`
- Create: `FinderRightMouse/scripts/test.sh`, `FinderRightMouse/scripts/build-app.sh`

**Interfaces:**
- Produces: `enum FinderTarget: Equatable { case background(URL), items([URL]) }`; `struct MenuContext { let target: FinderTarget; let currentDirectory: URL }`.
- Produces: `FinderSyncExtension: FIFinderSync` with `menu(for:) -> NSMenu?` and `FIFinderSyncController.default().directoryURLs` initialized to the home URL.

- [ ] **Step 1: Write the smoke test** `testBundleHasFinderSyncExtension`: assert the built app embeds one `.appex`, its extension point is `com.apple.FinderSync`, and the minimum OS is macOS 14.
- [ ] **Step 2: Run the smoke test** with `xcodebuild test -project FinderRightMouse/FinderRightMouse.xcodeproj -scheme FinderRightMouse -destination 'platform=macOS'`; expect the test to fail before target setup.
- [ ] **Step 3: Create the targets and minimal UI/extension**. Use a SwiftUI app target, Finder Sync app-extension target, shared framework target, and test target. Embed and sign the extension with the app; app launch displays settings and stays available from the menu bar.
- [ ] **Step 4: Run the build and smoke test** with `bash FinderRightMouse/scripts/test.sh`; expect a passing test and a built `.app` containing `Contents/PlugIns/FinderRightMouseFinderSync.appex`.
- [ ] **Step 5: Commit** the task files with `git commit -m 'feat: scaffold Finder right click app and extension'`.

### Task 2: Context-aware menu and reliable command handoff

**Files:**
- Create: `FinderRightMouse/Core/MenuPolicy.swift`, `FinderRightMouse/Core/MenuCommand.swift`, `FinderRightMouse/Core/CommandTransport.swift`
- Create: `FinderRightMouse/Extension/FinderContextReader.swift`, `FinderRightMouse/Extension/FinderMenuBuilder.swift`
- Create: `FinderRightMouse/App/CommandReceiver.swift`
- Test: `FinderRightMouse/Tests/MenuPolicyTests.swift`, `FinderRightMouse/Tests/CommandTransportTests.swift`

**Interfaces:**
- Consumes: `MenuContext` and `FinderTarget` from Task 1.
- Produces: `enum MenuCommand: Codable, Equatable` with cases for each approved action and target URLs.
- Produces: `func menuItems(for context: MenuContext, settings: MenuSettings, availability: AppAvailability) -> [MenuItemDescriptor]`.
- Produces: `protocol CommandTransport { func send(_ command: MenuCommand, completion: @escaping (Result<Void, Error>) -> Void) }`.

- [ ] **Step 1: Write policy and transport tests** for background, file, folder, and multi-selection, including menu order and the absent-host error case.
- [ ] **Step 2: Run those tests** with the Task 1 `xcodebuild test` command; expect failures for missing policy and transport.
- [ ] **Step 3: Implement context reading, pure menu policy, AppKit menu building, and a host request channel**. Keep `menu(for:)` free of disk traversal or blocking IPC. Disable write commands and provide a reopen-app hint when the receiver is unavailable.
- [ ] **Step 4: Run tests**; expect all context and transport assertions to pass.
- [ ] **Step 5: Commit** with `git commit -m 'feat: add Finder context menu and command transport'`.

### Task 3: Settings, coverage, and favorite directories

**Files:**
- Create: `FinderRightMouse/Core/MenuSettings.swift`, `FinderRightMouse/Core/SettingsStore.swift`, `FinderRightMouse/Core/FavoriteDirectoryStore.swift`
- Create: `FinderRightMouse/App/CoverageSettingsView.swift`, `FinderRightMouse/App/MenuSettingsView.swift`, `FinderRightMouse/App/FavoritesSettingsView.swift`
- Modify: `FinderRightMouse/Extension/FinderSyncExtension.swift`, `FinderRightMouse/App/SettingsRootView.swift`
- Test: `FinderRightMouse/Tests/SettingsStoreTests.swift`, `FinderRightMouse/Tests/FavoritesTests.swift`

**Interfaces:**
- Produces: `struct MenuSettings: Codable` with enabled command IDs, template IDs, and monitored directory URLs.
- Produces: `protocol SettingsStore { func load() throws -> MenuSettings; func save(_ settings: MenuSettings) throws }`.
- Produces: `func addFavorite(_ url: URL) throws` and `func availableFavorites() -> [FavoriteDirectory]`.

- [ ] **Step 1: Write tests** for default home coverage, shared settings round trip, duplicate favorite rejection, stale favorite rendering, and updated monitored-directory sets.
- [ ] **Step 2: Run tests**; expect failures for missing stores.
- [ ] **Step 3: Implement atomic shared settings and SwiftUI controls**. Refresh `directoryURLs` when coverage changes; use a folder picker for extra directories. The favorites submenu reads settings without blocking on a missing path.
- [ ] **Step 4: Run tests** and manually inspect the settings UI; expect persisted settings and no crash for a missing favorite.
- [ ] **Step 5: Commit** with `git commit -m 'feat: configure Finder coverage and favorites'`.

### Task 4: New-file templates and non-overwriting creation

**Files:**
- Create: `FinderRightMouse/Core/FileTemplate.swift`, `FinderRightMouse/Core/NewFileService.swift`
- Create: `FinderRightMouse/App/NewFileSheet.swift`
- Create: `FinderRightMouse/Resources/Templates/blank.docx`, `FinderRightMouse/Resources/Templates/blank.xlsx`, `FinderRightMouse/Resources/Templates/blank.pptx`
- Modify: `FinderRightMouse/App/CommandReceiver.swift`, `FinderRightMouse/Extension/FinderMenuBuilder.swift`
- Test: `FinderRightMouse/Tests/NewFileServiceTests.swift`, `FinderRightMouse/Tests/OfficeTemplateTests.swift`

**Interfaces:**
- Produces: `enum FileTemplateID: String, Codable, CaseIterable` for the 13 approved types.
- Produces: `func createFile(named: String, template: FileTemplateID, in directory: URL) throws -> URL`.

- [ ] **Step 1: Write tests** for all file extensions, UTF-8 text defaults, parseable JSON, valid Office ZIP package parts, slash rejection, and a collision introduced immediately before creation.
- [ ] **Step 2: Run tests**; expect failures for missing service and templates.
- [ ] **Step 3: Implement the categorized submenu, naming sheet, template resources, and exclusive destination creation**. Preserve an existing file on every collision; reveal/select the created URL in Finder.
- [ ] **Step 4: Run tests** and open DOCX, XLSX, and PPTX in compatible applications on the target Mac; expect editable blank documents.
- [ ] **Step 5: Commit** with `git commit -m 'feat: create Office and code files from templates'`.

### Task 5: Reversible hide and Finder lock

**Files:**
- Create: `FinderRightMouse/Core/HiddenItemJournal.swift`, `FinderRightMouse/Core/VisibilityService.swift`, `FinderRightMouse/Core/LockService.swift`
- Create: `FinderRightMouse/App/HideConfirmationView.swift`, `FinderRightMouse/App/OperationResultView.swift`
- Modify: `FinderRightMouse/App/CommandReceiver.swift`
- Test: `FinderRightMouse/Tests/VisibilityServiceTests.swift`, `FinderRightMouse/Tests/LockServiceTests.swift`

**Interfaces:**
- Produces: `func hideDirectChildren(in directory: URL) -> BatchResult` and `func restoreHiddenChildren(in directory: URL) -> BatchResult`.
- Produces: `func setLocked(_ locked: Bool, for url: URL) throws` and `func isLocked(_ url: URL) throws -> Bool`.
- `BatchResult` carries succeeded URLs and per-item failures; the journal stores file identity and original hidden state.

- [ ] **Step 1: Write tests** for confirmation count, non-recursion, pre-hidden item preservation, partial failure, symlink escape rejection, replaced/moved item identity mismatch, and lock/unlock round trip.
- [ ] **Step 2: Run tests**; expect failures for missing services.
- [ ] **Step 3: Implement the services and confirmation/result UI**. Revalidate directory membership and file identity immediately before each mutation; update the journal transactionally only after success.
- [ ] **Step 4: Run tests** in a temporary directory; expect restoration of only app-hidden original items and unchanged replacements.
- [ ] **Step 5: Commit** with `git commit -m 'feat: add reversible hide and file locking'`.

### Task 6: Screenshot, path copy, and application launchers

**Files:**
- Create: `FinderRightMouse/Core/PathCopyService.swift`, `FinderRightMouse/Core/ApplicationLauncher.swift`, `FinderRightMouse/Core/ScreenshotLauncher.swift`
- Modify: `FinderRightMouse/App/CommandReceiver.swift`, `FinderRightMouse/Extension/FinderMenuBuilder.swift`
- Test: `FinderRightMouse/Tests/PathCopyTests.swift`, `FinderRightMouse/Tests/ApplicationLauncherTests.swift`

**Interfaces:**
- Produces: `func pathText(for target: FinderTarget, currentDirectory: URL) -> String`.
- Produces: `func targetDirectory(for target: FinderTarget, currentDirectory: URL) -> URL?`.
- Produces: `func isInstalled(_ app: ExternalApp) -> Bool` and `func open(_ directory: URL, in app: ExternalApp, completion: @escaping (Result<Void, Error>) -> Void)`.

- [ ] **Step 1: Write tests** for background/selected/multi-path text, app detection with missing app, and no launcher action for multi-selection.
- [ ] **Step 2: Run tests**; expect failures for missing services.
- [ ] **Step 3: Implement clipboard copy, system screenshot invocation, Terminal/iTerm2/VSCode launch, and explicit launch errors**. Hide unavailable third-party entries.
- [ ] **Step 4: Run tests** and manually invoke available apps and screenshot from Finder; expect the chosen directory to open and the system screenshot UI to appear.
- [ ] **Step 5: Commit** with `git commit -m 'feat: add Finder utility actions and app launchers'`.

### Task 7: Installation flow and end-to-end acceptance

**Files:**
- Create: `FinderRightMouse/App/ExtensionStatusView.swift`, `FinderRightMouse/README.md`, `FinderRightMouse/docs/verification.md`
- Modify: `FinderRightMouse/App/SettingsRootView.swift`, `FinderRightMouse/scripts/build-app.sh`, `FinderRightMouse/scripts/test.sh`
- Test: `FinderRightMouse/Tests/ExtensionStatusTests.swift`

**Interfaces:**
- Consumes: all prior task APIs.
- Produces: status display for extension enabled state, monitored directory list, receiver health, and a link to the relevant macOS settings pane.

- [ ] **Step 1: Write the status test** for enabled, disabled, and unknown extension states with distinct user guidance.
- [ ] **Step 2: Run the test**; expect failure before the status model exists.
- [ ] **Step 3: Implement onboarding/status UI and local packaging instructions**. Document that Finder controls exact appearance and that extra directories require coverage setup.
- [ ] **Step 4: Run `bash FinderRightMouse/scripts/test.sh` and `bash FinderRightMouse/scripts/build-app.sh`**; expect tests to pass and the app/extension to be embedded and signed. If Apple tools remain absent, record the exact blocked commands in `FinderRightMouse/docs/verification.md` rather than claiming success.
- [ ] **Step 5: Perform Finder acceptance** for blank area, file, folder, multi-selection, Office files, hiding/recovery, permissions, screenshots, and launchers; record macOS version and outcomes in the verification document.
- [ ] **Step 6: Commit** with `git commit -m 'docs: verify Finder extension workflow'`.
