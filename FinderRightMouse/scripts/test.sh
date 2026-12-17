#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
xcodebuild -quiet test \
  -project FinderRightMouse/FinderRightMouse.xcodeproj \
  -scheme FinderRightMouse \
  -destination "platform=macOS,arch=$(uname -m)" \
  -derivedDataPath FinderRightMouse/.build \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual
