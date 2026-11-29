#!/bin/bash
# Kopierer widget-koden inn i Xcode-målet «SkjoldWidget» (lag målet én gang i Xcode først, se docs/widgets.md).
set -e
cd "$(dirname "$0")/../.."
DEST=ios/SkjoldWidget
if [ ! -d "$DEST" ]; then
  echo "Fant ikke $DEST. Lag Widget Extension-målet «SkjoldWidget» i Xcode først (docs/widgets.md)."; exit 1
fi
rm -f "$DEST"/SkjoldWidget*.swift "$DEST"/AppIntent.swift
cp widgets/ios/SkjoldWidget/SkjoldWidget.swift "$DEST"/SkjoldWidget.swift
cp widgets/ios/SkjoldWidget/SkjoldWidget.entitlements "$DEST"/SkjoldWidget.entitlements
echo "Ferdig: widget-koden ligger i $DEST. Bygg i Xcode."
