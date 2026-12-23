#!/bin/bash
# Etter pod install. Bruk en startet iPhone-simulator på Apple Silicon.
set -eu
cd "$(dirname "$0")/.."
sdk=(ios/Pods/google-cast-sdk/*/GoogleCast.xcframework/ios-arm64_x86_64-simulator/GoogleCast.framework/GoogleCast)
tmp=$(mktemp -d)
trap 'rm -f "$tmp/CastVersion" && rmdir "$tmp"' EXIT
xcrun --sdk iphonesimulator clang -target arm64-apple-ios18.0-simulator \
  -framework Foundation -framework CoreFoundation -framework Security -framework UIKit \
  -framework SystemConfiguration -Wl,-dead_strip test/CastVersion.m "${sdk[0]}" -lc++ -lz -o "$tmp/CastVersion"
xcrun simctl spawn "${1:-booted}" "$tmp/CastVersion" 2612221937 "$(node scripts/iosBuild.cjs)" 1088.0.0 9999.23.59
