#!/usr/bin/ruby --disable-gems
# Regenerates the checked-in Xcode project without third-party tooling.

root = File.expand_path('..', __dir__)
project_dir = File.join(root, 'FinderRightMouse.xcodeproj')
Dir.mkdir(project_dir) unless Dir.exist?(project_dir)

@next_id = 0
@objects = {}

def oid
  @next_id += 1
  format('F%023X', @next_id)
end

def add_object(isa, fields)
  id = oid
  @objects[id] = { 'isa' => isa }.merge(fields)
  id
end

def serialize(value, depth = 0)
  indent = "\t" * depth
  case value
  when Hash
    body = value.map { |key, item| "#{indent}\t#{key} = #{serialize(item, depth + 1)};" }.join("\n")
    "{\n#{body}\n#{indent}}"
  when Array
    return '()' if value.empty?
    "(\n" + value.map { |item| "#{indent}\t#{serialize(item, depth + 1)}," }.join("\n") + "\n#{indent})"
  when Integer
    value.to_s
  else
    '"' + value.to_s.gsub('\\', '\\\\').gsub('"', '\\"').gsub("\n", '\\n') + '"'
  end
end

def file_reference(path, type = 'sourcecode.swift')
  add_object('PBXFileReference', {
    'lastKnownFileType' => type, 'path' => path, 'sourceTree' => '<group>'
  })
end

def build_file(file_ref, settings = nil)
  fields = { 'fileRef' => file_ref }
  fields['settings'] = settings if settings
  add_object('PBXBuildFile', fields)
end

def phase(kind, files, extra = {})
  add_object(kind, { 'buildActionMask' => 2_147_483_647, 'files' => files,
                     'runOnlyForDeploymentPostprocessing' => 0 }.merge(extra))
end

app_sources = %w[App/FinderRightMouseApp.swift App/AppModel.swift App/SettingsRootView.swift App/ExtensionStatus.swift App/ApplicationLauncher.swift App/ScreenshotLauncher.swift]
extension_sources = %w[Extension/FinderSyncExtension.swift]
core_sources = %w[
  Core/MenuContext.swift Core/FileTemplate.swift Core/MenuCommand.swift Core/MenuSettings.swift
  Core/SettingsStore.swift Core/MenuPolicy.swift Core/FileLockService.swift Core/PathCopyService.swift
  Core/NewFileService.swift Core/VisibilityService.swift Core/CommandRequestStore.swift
]
test_sources = %w[
  Tests/MenuPolicyTests.swift Tests/NewFileServiceTests.swift Tests/PathCopyTests.swift
  Tests/SettingsStoreTests.swift Tests/CommandRequestStoreTests.swift Tests/VisibilityServiceTests.swift
  Tests/OfficeTemplateTests.swift
  Tests/FileLockServiceTests.swift
]

source_refs = {}
(app_sources + extension_sources + core_sources + test_sources).each do |path|
  source_refs[path] = file_reference(path)
end
app_info = file_reference('App/Info.plist', 'text.plist.xml')
extension_info = file_reference('Extension/Info.plist', 'text.plist.xml')
app_entitlements = file_reference('App/App.entitlements', 'text.plist.xml')
extension_entitlements = file_reference('Extension/Extension.entitlements', 'text.plist.xml')
templates = file_reference('Resources/Templates', 'folder')

app_product = add_object('PBXFileReference', { 'explicitFileType' => 'wrapper.application',
                                             'includeInIndex' => 0, 'path' => 'FinderRightMouse.app',
                                             'sourceTree' => 'BUILT_PRODUCTS_DIR' })
extension_product = add_object('PBXFileReference', { 'explicitFileType' => 'wrapper.app-extension',
                                                   'includeInIndex' => 0, 'path' => 'FinderRightMouseFinderSync.appex',
                                                   'sourceTree' => 'BUILT_PRODUCTS_DIR' })
core_product = add_object('PBXFileReference', { 'explicitFileType' => 'wrapper.framework',
                                              'includeInIndex' => 0, 'path' => 'FinderRightMouseCore.framework',
                                              'sourceTree' => 'BUILT_PRODUCTS_DIR' })
test_product = add_object('PBXFileReference', { 'explicitFileType' => 'wrapper.cfbundle',
                                              'includeInIndex' => 0, 'path' => 'FinderRightMouseTests.xctest',
                                              'sourceTree' => 'BUILT_PRODUCTS_DIR' })

product_group = add_object('PBXGroup', { 'children' => [app_product, extension_product, core_product, test_product],
                                         'name' => 'Products', 'sourceTree' => '<group>' })
main_group = add_object('PBXGroup', { 'children' => source_refs.values + [app_info, extension_info,
                                                                          app_entitlements, extension_entitlements,
                                                                          templates, product_group],
                                      'sourceTree' => '<group>' })

app_source_phase = phase('PBXSourcesBuildPhase', app_sources.map { |p| build_file(source_refs[p]) })
extension_source_phase = phase('PBXSourcesBuildPhase', extension_sources.map { |p| build_file(source_refs[p]) })
core_source_phase = phase('PBXSourcesBuildPhase', core_sources.map { |p| build_file(source_refs[p]) })
test_source_phase = phase('PBXSourcesBuildPhase', test_sources.map { |p| build_file(source_refs[p]) })
app_resource_phase = phase('PBXResourcesBuildPhase', [build_file(templates)])
app_frameworks_phase = phase('PBXFrameworksBuildPhase', [build_file(core_product)])
extension_frameworks_phase = phase('PBXFrameworksBuildPhase', [build_file(core_product)])
test_frameworks_phase = phase('PBXFrameworksBuildPhase', [build_file(core_product)])
core_frameworks_phase = phase('PBXFrameworksBuildPhase', [])
copy_settings = { 'ATTRIBUTES' => %w[CodeSignOnCopy RemoveHeadersOnCopy] }
app_embed_extension = phase('PBXCopyFilesBuildPhase', [build_file(extension_product, copy_settings)],
                            { 'dstPath' => '', 'dstSubfolderSpec' => 13, 'name' => 'Embed App Extensions' })
app_embed_core = phase('PBXCopyFilesBuildPhase', [build_file(core_product, copy_settings)],
                       { 'dstPath' => '', 'dstSubfolderSpec' => 10, 'name' => 'Embed Frameworks' })
extension_embed_core = phase('PBXCopyFilesBuildPhase', [build_file(core_product, copy_settings)],
                             { 'dstPath' => '', 'dstSubfolderSpec' => 10, 'name' => 'Embed Frameworks' })

project_settings = { 'MACOSX_DEPLOYMENT_TARGET' => '14.0', 'SDKROOT' => 'macosx',
                     'SWIFT_VERSION' => '5.0', 'CLANG_ENABLE_MODULES' => 'YES' }
project_debug = add_object('XCBuildConfiguration', { 'buildSettings' => project_settings.merge('DEBUG_INFORMATION_FORMAT' => 'dwarf'), 'name' => 'Debug' })
project_release = add_object('XCBuildConfiguration', { 'buildSettings' => project_settings.merge('DEBUG_INFORMATION_FORMAT' => 'dwarf-with-dsym'), 'name' => 'Release' })
project_configs = add_object('XCConfigurationList', { 'buildConfigurations' => [project_debug, project_release],
                                                     'defaultConfigurationIsVisible' => 0, 'defaultConfigurationName' => 'Debug' })

def target_configs(settings)
  debug = add_object('XCBuildConfiguration', { 'buildSettings' => settings.merge('SWIFT_OPTIMIZATION_LEVEL' => '-Onone', 'ENABLE_TESTABILITY' => 'YES'), 'name' => 'Debug' })
  release = add_object('XCBuildConfiguration', { 'buildSettings' => settings.merge('SWIFT_OPTIMIZATION_LEVEL' => '-O'), 'name' => 'Release' })
  add_object('XCConfigurationList', { 'buildConfigurations' => [debug, release],
                                      'defaultConfigurationIsVisible' => 0, 'defaultConfigurationName' => 'Debug' })
end

common = { 'CODE_SIGN_STYLE' => 'Manual', 'CODE_SIGN_IDENTITY' => '-',
           'MACOSX_DEPLOYMENT_TARGET' => '14.0', 'SWIFT_VERSION' => '5.0',
           'CLANG_ENABLE_MODULES' => 'YES' }
app_configs = target_configs(common.merge('PRODUCT_BUNDLE_IDENTIFIER' => 'com.newb.FinderRightMouse',
                                          'INFOPLIST_FILE' => 'App/Info.plist',
                                          'PRODUCT_NAME' => 'FinderRightMouse',
                                          'LD_RUNPATH_SEARCH_PATHS' => '@executable_path/../Frameworks'))
extension_configs = target_configs(common.merge('PRODUCT_BUNDLE_IDENTIFIER' => 'com.newb.FinderRightMouse.FinderSync',
                                                'INFOPLIST_FILE' => 'Extension/Info.plist',
                                                'CODE_SIGN_ENTITLEMENTS' => 'Extension/Extension.entitlements',
                                                'PRODUCT_NAME' => 'FinderRightMouseFinderSync',
                                                'APPLICATION_EXTENSION_API_ONLY' => 'YES',
                                                'LD_RUNPATH_SEARCH_PATHS' => '@executable_path/../Frameworks'))
core_configs = target_configs(common.merge('PRODUCT_BUNDLE_IDENTIFIER' => 'com.newb.FinderRightMouse.Core',
                                           'GENERATE_INFOPLIST_FILE' => 'YES',
                                           'PRODUCT_NAME' => 'FinderRightMouseCore',
                                           'DYLIB_INSTALL_NAME_BASE' => '@rpath',
                                           'DEFINES_MODULE' => 'YES', 'SKIP_INSTALL' => 'YES',
                                           'APPLICATION_EXTENSION_API_ONLY' => 'YES'))
test_configs = target_configs(common.merge('PRODUCT_BUNDLE_IDENTIFIER' => 'com.newb.FinderRightMouse.Tests',
                                           'GENERATE_INFOPLIST_FILE' => 'YES',
                                           'PRODUCT_NAME' => 'FinderRightMouseTests'))

core_target = add_object('PBXNativeTarget', { 'buildConfigurationList' => core_configs,
                                            'buildPhases' => [core_source_phase, core_frameworks_phase],
                                            'buildRules' => [], 'dependencies' => [],
                                            'name' => 'FinderRightMouseCore', 'productName' => 'FinderRightMouseCore',
                                            'productReference' => core_product, 'productType' => 'com.apple.product-type.framework' })
extension_target = add_object('PBXNativeTarget', { 'buildConfigurationList' => extension_configs,
                                                 'buildPhases' => [extension_source_phase, extension_frameworks_phase, extension_embed_core],
                                                 'buildRules' => [], 'dependencies' => [],
                                                 'name' => 'FinderRightMouseFinderSync', 'productName' => 'FinderRightMouseFinderSync',
                                                 'productReference' => extension_product, 'productType' => 'com.apple.product-type.app-extension' })
app_target = add_object('PBXNativeTarget', { 'buildConfigurationList' => app_configs,
                                           'buildPhases' => [app_source_phase, app_frameworks_phase, app_resource_phase,
                                                             app_embed_core, app_embed_extension],
                                           'buildRules' => [], 'dependencies' => [],
                                           'name' => 'FinderRightMouse', 'productName' => 'FinderRightMouse',
                                           'productReference' => app_product, 'productType' => 'com.apple.product-type.application' })
test_target = add_object('PBXNativeTarget', { 'buildConfigurationList' => test_configs,
                                            'buildPhases' => [test_source_phase, test_frameworks_phase],
                                            'buildRules' => [], 'dependencies' => [],
                                            'name' => 'FinderRightMouseTests', 'productName' => 'FinderRightMouseTests',
                                            'productReference' => test_product, 'productType' => 'com.apple.product-type.bundle.unit-test' })

def dependency(target, name)
  proxy = add_object('PBXContainerItemProxy', { 'containerPortal' => 'PROJECT_ID', 'proxyType' => 1,
                                              'remoteGlobalIDString' => target, 'remoteInfo' => name })
  add_object('PBXTargetDependency', { 'target' => target, 'targetProxy' => proxy })
end

@objects[extension_target]['dependencies'] = [dependency(core_target, 'FinderRightMouseCore')]
@objects[app_target]['dependencies'] = [dependency(core_target, 'FinderRightMouseCore'),
                                        dependency(extension_target, 'FinderRightMouseFinderSync')]
@objects[test_target]['dependencies'] = [dependency(core_target, 'FinderRightMouseCore')]
project_id = add_object('PBXProject', { 'attributes' => { 'LastUpgradeCheck' => '1600' },
                                      'buildConfigurationList' => project_configs,
                                      'compatibilityVersion' => 'Xcode 14.0', 'developmentRegion' => 'en',
                                      'hasScannedForEncodings' => 0, 'knownRegions' => ['en'],
                                      'mainGroup' => main_group, 'productRefGroup' => product_group,
                                      'projectDirPath' => '', 'projectRoot' => '',
                                      'targets' => [app_target, extension_target, core_target, test_target] })
@objects.each_value do |fields|
  fields['containerPortal'] = project_id if fields['containerPortal'] == 'PROJECT_ID'
end

contents = "// !$*UTF8*$!\n" + serialize({ 'archiveVersion' => 1, 'classes' => {}, 'objectVersion' => 56,
                                         'objects' => @objects, 'rootObject' => project_id }) + "\n"
File.write(File.join(project_dir, 'project.pbxproj'), contents)
scheme_path = File.join(project_dir, 'xcshareddata', 'xcschemes', 'FinderRightMouse.xcscheme')
if File.exist?(scheme_path)
  scheme = File.read(scheme_path)
  scheme = scheme.gsub(/BlueprintIdentifier="[A-F0-9]{24}" BuildableName="FinderRightMouse.app"/,
                       'BlueprintIdentifier="APP_TARGET_ID" BuildableName="FinderRightMouse.app"')
  scheme = scheme.gsub(/BlueprintIdentifier="[A-F0-9]{24}" BuildableName="FinderRightMouseTests.xctest"/,
                       'BlueprintIdentifier="TEST_TARGET_ID" BuildableName="FinderRightMouseTests.xctest"')
  scheme = scheme.gsub('APP_TARGET_ID', app_target).gsub('TEST_TARGET_ID', test_target)
  File.write(scheme_path, scheme)
end
puts "Generated #{File.join(project_dir, 'project.pbxproj')}"
