#!/bin/bash
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
# Prueba la app de Mac ya creada (dist/CapyCanto.app) sin abrir el navegador ni tocar el puerto real.
cd "$(dirname "$0")/.." || exit 1
BIN=dist/CapyCanto.app/Contents/MacOS/CapyCanto
[ -x "$BIN" ] || { echo "Primero ejecuta ./mac/crear-app.sh"; exit 1; }
P=8790; U=http://127.0.0.1:$P; fails=0; pids=()
trap 'kill "${pids[@]}" 2>/dev/null' EXIT
check() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FALLA $1: esperaba '$2', obtuve '$3'"; fails=$((fails+1)); fi; }
code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$@"; }
wait_for() { for _ in $(seq 50); do curl -s -m 1 -o /dev/null "$1" && return; sleep 0.1; done; }
run() { CAPYCANTO_PUERTO=$P CAPYCANTO_SIN_ABRIR=1 "$@" >/dev/null 2>&1 & pids+=($!); }

for arch in $(lipo -archs "$BIN"); do
  arch -"$arch" /usr/bin/true 2>/dev/null || { echo "$arch: no se puede ejecutar en este Mac, se omite"; continue; }
  echo "$arch"
  run arch -"$arch" "$BIN"; app=$!; wait_for $U/
  check "entrega la página" 200 "$(code $U/)"
  same=sí; for f in index.html style.css app.js library.js transcribe.js pitch.js icon.svg; do curl -s $U/$f | cmp -s - $f || same="no: $f"; done
  check "los archivos son idénticos a los del código" sí "$same"
  check "tipo correcto para JavaScript" "text/javascript; charset=utf-8" "$(curl -s -o /dev/null -w '%{content_type}' $U/app.js)"
  check "archivo inexistente" 404 "$(code $U/nada)"
  check "no deja salir de la carpeta" 404 "$(code --path-as-is "$U/../Info.plist")"
  check "no deja salir con %2e" 404 "$(code --path-as-is "$U/%2e%2e/Info.plist")"
  check "rechaza otros métodos" 405 "$(code -X POST -d x $U/)"
  check "rechaza otros dominios" 403 "$(code -H 'Host: sitio-ajeno.com' $U/)"
  check "soporta 60 pedidos a la vez" 60 "$(seq 60 | xargs -P 60 -I{} curl -s -o /dev/null -m 8 -w '%{http_code}\n' $U/app.js | grep -c 200)"
  check "solo escucha en este equipo" "127.0.0.1:$P" "$(lsof -nP -a -p $app -iTCP -sTCP:LISTEN -Fn | sed -n 's/^n//p' | sort -u | tr '\n' ' ' | sed 's/ $//')"
  kill $app; wait $app 2>/dev/null
done

echo "cerrar y reabrir enseguida"
same=sí
for _ in 1 2 3; do
  run "$BIN"; app=$!; wait_for $U/
  [ "$(lsof -nP -a -p $app -iTCP -sTCP:LISTEN -Fn | sed -n 's/^n//p' | sort -u)" = "127.0.0.1:$P" ] || same=no
  seq 20 | xargs -P 20 -I{} curl -s -o /dev/null -m 5 $U/app.js
  kill $app; wait $app 2>/dev/null
done
check "conserva el mismo puerto (ahí están tu progreso y tus canciones)" sí $same

echo "abrir justo después de Abrir CapyCanto.command"
python3 -m http.server $P --bind 127.0.0.1 >/dev/null 2>&1 & py=$!; pids+=($py); wait_for $U/
for _ in 1 2 3 4 5; do curl -s -o /dev/null $U/app.js; done
kill $py; wait $py 2>/dev/null
run "$BIN"; app=$!; wait_for $U/
check "toma el mismo puerto" "127.0.0.1:$P" "$(lsof -nP -a -p $app -iTCP -sTCP:LISTEN -Fn | sed -n 's/^n//p' | sort -u)"
kill $app; wait $app 2>/dev/null

echo "puerto ocupado por otro programa"
other=$(mktemp -d); echo hola > "$other/index.html"
python3 -m http.server $P --bind 127.0.0.1 --directory "$other" >/dev/null 2>&1 & pids+=($!); wait_for $U/
run "$BIN"; wait_for http://127.0.0.1:$((P+1))/
check "usa el puerto siguiente" 1 "$(curl -s http://127.0.0.1:$((P+1))/ | grep -c '<title>CapyCanto')"
[ $fails = 0 ] && echo "Todo bien." || { echo "$fails fallas."; exit 1; }
