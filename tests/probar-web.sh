#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
# Abre las pruebas de la página en un puerto aparte, para no tocar tu progreso ni tus canciones.
cd "$(dirname "$0")/.." || exit 1
(sleep 1; open "http://localhost:8799/tests/") &
echo "Pruebas en http://localhost:8799/tests/ (Ctrl+C para terminar)"
exec python3 -m http.server 8799 --bind 127.0.0.1
