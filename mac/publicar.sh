#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
#
# Prepara una versión: revisa, prueba, crea la app y firma la actualización. No sube nada: eso lo haces tú.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(sed -n "s/^const VERSION = '\([0-9.]*\)'.*/\1/p" app.js)
NEEDS=$(sed -n 's/^const SHELL = \([0-9]*\);.*/\1/p' app.js)
SHELL_HAS=$(sed -n 's/^let shellNumber = \([0-9]*\).*/\1/p' mac/Actualizador.swift)
OUT="dist/v$VERSION-beta"
stop() { echo "Alto: $1"; exit 1; }

[ -f mac/clave-publica.txt ] || stop "falta tu clave de firma. Créala una sola vez con ./mac/clave.sh crear"
[ "$NEEDS" -le "$SHELL_HAS" ] || stop "app.js pide una app de Mac ($NEEDS) más nueva que esta ($SHELL_HAS)."
grep -q "^## $VERSION" CHANGELOG.md || stop "CHANGELOG.md no tiene una sección para $VERSION."
grep "^## $VERSION" CHANGELOG.md | grep -q "sin publicar" && stop "en CHANGELOG.md, cambia 'sin publicar' por la fecha de $VERSION."
if [ "$(git rev-parse --show-toplevel 2>/dev/null)" = "$(pwd -P)" ]; then
  [ -z "$(git status --porcelain)" ] || stop "hay cambios sin guardar en git. Lo publicado debe ser igual al código del repositorio."
  git rev-parse -q --verify "refs/tags/v$VERSION-beta" >/dev/null && stop "la versión $VERSION ya existe. Sube el número en app.js."
fi

./mac/crear-app.sh
./tests/revisar-privacidad.sh
./tests/probar-app.sh
python3 tests/probar-actualizaciones.py

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
rm -rf "$OUT"; mkdir -p "$OUT"
awk -v v="## $VERSION" 'index($0, v) == 1 { on = 1; next } /^## |^### / { on = 0 } on' CHANGELOG.md | sed '/^$/d' > "$TMP/novedades.txt"
swiftc -O mac/Paquete.swift mac/firma/main.swift -o "$TMP/capycanto-firma"
echo "Firmando. Si macOS pide tu contraseña, es para leer tu clave del Llavero."
"$TMP/capycanto-firma" firmar mac/clave-publica.txt "$VERSION" "$NEEDS" "$TMP/novedades.txt" "$OUT/capycanto-web.json" \
  index.html style.css pitch.js transcribe.js library.js app.js icon.svg
mv "dist/CapyCanto-$VERSION-beta-macOS.zip" "$OUT/"
(cd "$OUT" && shasum -a 256 ./*.zip ./*.json > SHA256.txt)

cat <<FIN

Listo. En GitHub → Releases → Draft a new release:
  1. Etiqueta: v$VERSION-beta (marca "pre-release").
  2. Novedades: copia la sección $VERSION de CHANGELOG.md.
  3. Adjunta los tres archivos de $OUT
     capycanto-web.json es el que actualiza a quienes ya tienen la app.
FIN
