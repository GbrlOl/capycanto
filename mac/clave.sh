#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
#
# Clave con la que el autor firma las actualizaciones. La privada se guarda en el Llavero de macOS, nunca en el proyecto.
#   crear       una sola vez, antes de la primera versión
#   respaldar   la copia un minuto al portapapeles, para tu gestor de contraseñas
#   restaurar   en otro Mac, desde tu respaldo
#   comprobar   revisa que el Llavero funcione
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
swiftc -O mac/Paquete.swift mac/firma/main.swift -o "$TMP/capycanto-firma"
case "${1:-}" in
  crear|restaurar) "$TMP/capycanto-firma" "$1" mac/clave-publica.txt ;;
  *) "$TMP/capycanto-firma" "$@" ;;
esac
