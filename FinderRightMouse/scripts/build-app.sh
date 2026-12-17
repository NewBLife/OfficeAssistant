#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
xcodebuild -quiet build \
  -project FinderRightMouse/FinderRightMouse.xcodeproj \
  -scheme FinderRightMouse \
  -configuration Release \
  -destination "platform=macOS,arch=$(uname -m)" \
  -derivedDataPath FinderRightMouse/.build \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual
app="FinderRightMouse/.build/Build/Products/Release/FinderRightMouse.app"
test -d "$app/Contents/PlugIns/FinderRightMouseFinderSync.appex"
test -d "$app/Contents/Resources/Templates"
mkdir -p FinderRightMouse/dist
ditto "$app" FinderRightMouse/dist/FinderRightMouse.app
printf '应用已生成：%s\n' "$PWD/FinderRightMouse/dist/FinderRightMouse.app"
