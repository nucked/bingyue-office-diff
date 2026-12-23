#!/bin/bash
# Build 并阅.app. Signing is done in a clean /tmp staging directory because the
# workspace is managed by a file provider that may attach FinderInfo xattrs.
# Usage: bash scripts/build_app.sh
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
APP_NAME="并阅"
APP="$ROOT/${APP_NAME}.app"
ZIP="$ROOT/并阅-Office对比-macOS.zip"
BUILD="$ROOT/build"

NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "找不到可用的 Node.js（请安装 Node.js 22+，或设置 NODE_BIN 环境变量）。" >&2
  exit 1
fi
export PATH="$(dirname "$NODE_BIN"):$PATH"

PYTHON_BIN="${PYTHON_BIN:-$(command -v python3 || true)}"
if [ -z "$PYTHON_BIN" ] || [ ! -x "$PYTHON_BIN" ] || ! "$PYTHON_BIN" -c 'import PIL' >/dev/null 2>&1; then
  echo "生成图标需要带 Pillow 的 Python（pip install pillow），或设置 PYTHON_BIN 环境变量。" >&2
  exit 1
fi

STAGE="$(mktemp -d /tmp/bingyue-build.XXXXXX)"
VERIFY_DIR=""
cleanup() {
  case "$STAGE" in /tmp/bingyue-build.*) rm -rf "$STAGE" ;; esac
  case "${VERIFY_DIR:-}" in /tmp/bingyue-verify.*) rm -rf "$VERIFY_DIR" ;; esac
}
trap cleanup EXIT

STAGE_APP="$STAGE/${APP_NAME}.app"
CONTENTS="$STAGE_APP/Contents"
ICONSET="$STAGE/AppIcon.iconset"

echo "== 1/6 类型检查与单文件前端构建 =="
"$NODE_BIN" node_modules/typescript/lib/tsc.js --noEmit
"$NODE_BIN" node_modules/vite/bin/vite.js build

echo "== 2/6 生成应用图标 =="
"$PYTHON_BIN" scripts/make_icon.py "$STAGE/icon_1024.png" >/dev/null
mkdir -p "$ICONSET" "$BUILD/swiftcache"
for SIZE in 16 32 128 256 512; do
  sips -z "$SIZE" "$SIZE" "$STAGE/icon_1024.png" --out "$ICONSET/icon_${SIZE}x${SIZE}.png" >/dev/null
  DOUBLE=$((SIZE * 2))
  sips -z "$DOUBLE" "$DOUBLE" "$STAGE/icon_1024.png" --out "$ICONSET/icon_${SIZE}x${SIZE}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$STAGE/AppIcon.icns"

echo "== 3/6 编译 macOS 原生壳 =="
mkdir -p "$CONTENTS/MacOS" "$CONTENTS/Resources"
swiftc -O -swift-version 5 -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers \
  -module-cache-path "$BUILD/swiftcache" \
  macapp/Main.swift -o "$CONTENTS/MacOS/Bingyue"

echo "== 4/6 拷贝离线前端与资源 =="
cp dist/index.html "$CONTENTS/Resources/index.html"
cp "$STAGE/AppIcon.icns" "$CONTENTS/Resources/AppIcon.icns"

echo "== 5/6 写入 Info.plist =="
cat > "$CONTENTS/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
  <key>CFBundleDisplayName</key><string>并阅</string>
  <key>CFBundleName</key><string>并阅</string>
  <key>CFBundleIdentifier</key><string>com.nucked.bingyue</string>
  <key>CFBundleVersion</key><string>2</string>
  <key>CFBundleShortVersionString</key><string>1.1.0</string>
  <key>CFBundleExecutable</key><string>Bingyue</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSRequiresAquaSystemAppearance</key><true/>
  <key>LSMultipleInstancesProhibited</key><true/>
  <key>NSHumanReadableCopyright</key><string>并阅 · Office 与 iWork 文件对比</string>
</dict>
</plist>
PLIST
printf 'APPL????' > "$CONTENTS/PkgInfo"

echo "== 6/6 签名、离线自测并打包 =="
xattr -cr "$STAGE_APP" 2>/dev/null || true
codesign --force --deep --sign - "$STAGE_APP" >/dev/null
codesign --verify --deep --strict "$STAGE_APP"

rm -f "$ZIP"
ditto -c -k --norsrc --keepParent "$STAGE_APP" "$ZIP"

# Verify the artifact exactly as a user receives it (outside the file-provider
# managed workspace) and run the off-screen native WebKit smoke test.
VERIFY_DIR="$(mktemp -d /tmp/bingyue-verify.XXXXXX)"
ditto -x -k "$ZIP" "$VERIFY_DIR"
codesign --verify --deep --strict "$VERIFY_DIR/${APP_NAME}.app"
"$VERIFY_DIR/${APP_NAME}.app/Contents/MacOS/Bingyue" --self-test 2>/dev/null | tail -1

# Keep an easy-to-open copy in the project root too. Do not fail the build if the
# workspace file provider re-attaches FinderInfo to this convenience copy; the
# zip above is the signed distribution artifact.
rm -rf "$APP"
ditto "$STAGE_APP" "$APP"
xattr -cr "$APP" 2>/dev/null || true

echo
echo "应用: $APP"
echo "压缩包: $ZIP"
du -sh "$APP" "$ZIP"
