#!/usr/bin/env bash
# KlinikRehber iOS — imzasız IPA üretir (macOS + Xcode gerekir).
# Çıktı: ios/build/KlinikRehber-unsigned.ipa
# Windows'ta Sideloadly/AltStore ile Apple ID'nizle imzalayıp iPhone'a kurabilirsiniz.
set -euo pipefail

cd "$(dirname "$0")"
PROJECT="KlinikRehber.xcodeproj"
SCHEME="KlinikRehber"
BUILD_DIR="build"
IPA_NAME="KlinikRehber-unsigned.ipa"

if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "Hata: xcodebuild bulunamadı. Bu betik macOS + Xcode ile çalışır." >&2
  exit 1
fi

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"

xcodebuild \
  -project "$PROJECT" \
  -scheme "$SCHEME" \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$BUILD_DIR/DerivedData" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build

APP_PATH="$BUILD_DIR/DerivedData/Build/Products/Release-iphoneos/KlinikRehber.app"
if [ ! -d "$APP_PATH" ]; then
  echo "Hata: derlenmiş uygulama bulunamadı: $APP_PATH" >&2
  exit 1
fi

rm -rf "$BUILD_DIR/Payload" "$BUILD_DIR/$IPA_NAME"
mkdir -p "$BUILD_DIR/Payload"
cp -R "$APP_PATH" "$BUILD_DIR/Payload/"
(cd "$BUILD_DIR" && zip -qry "$IPA_NAME" Payload)
rm -rf "$BUILD_DIR/Payload"

echo ""
echo "Hazır: ios/$BUILD_DIR/$IPA_NAME"
echo "Kurulum: Sideloadly/AltStore ile Apple ID'nizle imzalayıp cihaza yükleyin."
