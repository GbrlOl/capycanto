#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
#
# Crea dist/CapyCanto.app y el .zip para publicar. Solo necesita las Command Line Tools de Apple.
#   ./mac/crear-app.sh                crea la app
#   ./mac/crear-app.sh --escritorio   además la copia al escritorio
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(sed -n "s/^const VERSION = '\([0-9.]*\)'.*/\1/p" app.js)
[ -n "$VERSION" ] || { echo "No encontré la versión en app.js"; exit 1; }
APP=dist/CapyCanto.app
KEY=""
if [ -f mac/clave-publica.txt ]; then KEY=$(tr -d '[:space:]' < mac/clave-publica.txt)
else echo "Aviso: falta mac/clave-publica.txt; esta app no buscará actualizaciones (ver ./mac/clave.sh)."; fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp index.html style.css pitch.js transcribe.js library.js app.js icon.svg "$APP/Contents/Resources/web/"
cp LICENSE NOTICE.md TRADEMARKS.md "$APP/Contents/Resources/"

echo "Compilando para Apple Silicon e Intel…"
for arch in arm64 x86_64; do
  # Sin librerías de compatibilidad: la app no las usa y Apple ya no las distribuye para Intel.
  swiftc -O -runtime-compatibility-version none -target "$arch-apple-macos11.0" mac/Paquete.swift mac/Servidor.swift mac/Actualizador.swift mac/main.swift -o "$TMP/$arch"
done
lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$APP/Contents/MacOS/CapyCanto"

echo "Dibujando el ícono…"
mkdir "$TMP/CapyCanto.iconset"
swiftc mac/icono.swift -o "$TMP/icono"
"$TMP/icono" icon.svg "$TMP/CapyCanto.iconset"
iconutil -c icns "$TMP/CapyCanto.iconset" -o "$APP/Contents/Resources/CapyCanto.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>CapyCanto</string>
  <key>CFBundleDisplayName</key><string>CapyCanto</string>
  <key>CFBundleIdentifier</key><string>com.gabrielolmos.capycanto</string>
  <key>CFBundleExecutable</key><string>CapyCanto</string>
  <key>CFBundleIconFile</key><string>CapyCanto</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleDevelopmentRegion</key><string>es</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>CapyCantoClavePublica</key><string>$KEY</string>
  <key>CapyCantoVersiones</key><string>https://api.github.com/repos/GbrlOl/capycanto/releases?per_page=10</string>
  <key>NSHumanReadableCopyright</key><string>Copyright (C) 2026 Gabriel Olmos</string>
</dict></plist>
PLIST
plutil -lint -s "$APP/Contents/Info.plist"
xattr -cr "$APP"
codesign --force --sign - "$APP"          # firma local; no es un certificado de pago de Apple
codesign --verify --strict "$APP"

ZIP="dist/CapyCanto-$VERSION-beta-macOS.zip"
rm -f "$ZIP"
ditto -c -k --norsrc --noextattr --keepParent "$APP" "$ZIP"
echo "Listo: $APP y $ZIP"

if [ "${1:-}" = "--escritorio" ]; then
  rm -rf "$HOME/Desktop/CapyCanto.app"
  ditto "$APP" "$HOME/Desktop/CapyCanto.app"
  echo "Copiada al escritorio."
fi
