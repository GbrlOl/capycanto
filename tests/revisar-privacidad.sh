#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
# Revisa lo que se subiría a GitHub y lo que va dentro del .zip. Falla si encuentra algo privado.
cd "$(dirname "$0")/.." || exit 1
fails=0
bad() { echo "  FALLA $1"; printf '%s\n' "$2" | head -8 | sed 's/^/          /'; fails=$((fails+1)); }
none() { if [ -n "$2" ]; then bad "$1" "$2"; else echo "  ok   $1"; fi; }

# Con git: lo versionado y lo que "git add ." agregaría. Sin git: todo menos lo que se ignora.
OWN=$(git rev-parse --show-toplevel 2>/dev/null)
if [ "$OWN" = "$(pwd -P)" ]; then LIST=$(git ls-files -co --exclude-standard); else LIST=$(find . -type f -not -path './dist/*' -not -name .DS_Store | sed 's|^\./||'); fi
search() { printf '%s\n' "$LIST" | tr '\n' '\0' | xargs -0 grep -InE "$@" 2>/dev/null | cut -c1-110; }

echo "Archivos que se publican: $(printf '%s\n' "$LIST" | wc -l | tr -d ' ')"
none "sin canciones, claves, certificados ni archivos del sistema" "$(printf '%s\n' "$LIST" | grep -iE '\.(wav|mp3|m4a|flac|aiff?|ogg|key|pem|p8|p12|cer|clave|env|keychain(-db)?|mobileprovision)$|(^|/)(\.env.*|\.DS_Store|id_(rsa|ed25519)|clave-privada.*)$')"
none "sin claves privadas ni tokens" "$(search -e '-----BEGIN [A-Z ]*PRIVATE KEY' -e 'gh[pousr]_[A-Za-z0-9]{30}' -e 'github_pat_[A-Za-z0-9_]{20}' -e 'AKIA[0-9A-Z]{16}' -e 'sk-[A-Za-z0-9_-]{20}')"
# Una clave de firma son 32 bytes en base64. La única permitida es la pública.
none "sin claves de firma fuera de clave-publica.txt" "$(search '(^|[^A-Za-z0-9+/])[A-Za-z0-9+/]{43}=([^=]|$)' | grep -v '^mac/clave-publica.txt:')"
none "sin correos personales" "$(search '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}' | grep -viE 'users\.noreply\.github\.com|iconset|@2x')"
none "sin rutas de este Mac" "$(search "/Users/[A-Za-z0-9]|/home/[a-z]")"
none "sin archivos de más de 1 MB" "$(printf '%s\n' "$LIST" | tr '\n' '\0' | xargs -0 -I{} find {} -size +1M 2>/dev/null)"
none "las imágenes no llevan ubicación" "$(printf '%s\n' "$LIST" | grep -iE '\.(jpe?g|png)$' | while read -r f; do sips -g all "$f" 2>/dev/null | grep -i gps | sed "s|^|$f: |"; done)"

if [ "$OWN" = "$(pwd -P)" ]; then
  none "el historial tampoco tiene canciones ni claves" "$(git log --all --name-only --format= 2>/dev/null | sort -u | grep -iE '\.(wav|mp3|m4a|flac|aiff?|key|pem|p8|p12|clave|env)$')"
  MAIL=$(git config user.email)
  case "$MAIL" in *users.noreply.github.com|"") ;; *) echo "  AVISO tus commits mostrarán tu correo real. Para ocultarlo: git config user.email TU_CORREO_NOREPLY" ;; esac
fi

APP=dist/CapyCanto.app
if [ -d "$APP" ]; then
  echo "App"
  none "el programa no contiene rutas ni usuario de este Mac" "$(strings -a "$APP/Contents/MacOS/CapyCanto" | grep -F -e "$HOME" -e "/Users/" | head -5)"
  none "solo trae los archivos esperados" "$(cd "$APP" && find . -type f | grep -vE '^\./Contents/(Info\.plist|MacOS/CapyCanto|_CodeSignature/CodeResources|Resources/(CapyCanto\.icns|LICENSE|(NOTICE|TRADEMARKS)\.md|web/[a-z]+\.(html|css|js|svg)))$')"
fi
[ $fails = 0 ] && echo "Nada privado a la vista." || { echo "$fails problemas: no publiques todavía."; exit 1; }
