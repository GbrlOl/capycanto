#!/bin/bash
# Doble clic para abrir CapyCanto. El navegador solo da acceso al micrófono
# desde una dirección segura, y localhost cuenta como tal.
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:$PORT"
if curl -s "$URL" | grep -q "<title>CapyCanto"; then open "$URL"; exit; fi
(sleep 1; open "$URL") &
echo "CapyCanto está en $URL — deja esta ventana abierta mientras practicas."
exec python3 -m http.server "$PORT" --bind 127.0.0.1
