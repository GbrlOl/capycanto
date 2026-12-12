#!/usr/bin/env python3
# CapyCanto — Copyright (C) 2026 Gabriel Olmos
# SPDX-License-Identifier: AGPL-3.0-only
"""Prueba las actualizaciones con un GitHub simulado, claves desechables y una copia de la app.

No usa internet, tu clave real ni los datos de tu CapyCanto. Antes: ./mac/crear-app.sh
"""
import base64, http.server, json, os, pathlib, plistlib, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
os.chdir(ROOT)
ID = 'com.gabrielolmos.capycanto.prueba'
DATA = pathlib.Path.home() / 'Library/Application Support' / ID
PORT, FAKE = 8780, 8789
URL = f'http://127.0.0.1:{PORT}'
WEB = ['index.html', 'style.css', 'pitch.js', 'transcribe.js', 'library.js', 'app.js', 'icon.svg']
tmp = pathlib.Path(tempfile.mkdtemp())
fails = []


def check(text, ok, detail=''):
    print(('  ok   ' if ok else '  FALLA ') + text + ('' if ok else f' → {detail}'))
    if not ok:
        fails.append(text)


# ── GitHub simulado ──
releases, assets, seen = [], {}, []


class GitHub(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        seen.append((self.path, dict(self.headers)))
        if self.path == '/redirige':
            self.send_response(302); self.send_header('Location', 'file:///etc/hosts'); self.end_headers(); return
        body = json.dumps(releases).encode() if self.path.startswith('/releases') else assets.get(self.path)
        self.send_response(200 if body is not None else 404)
        self.send_header('Content-Length', str(len(body or b'')))
        self.send_header('Set-Cookie', 'rastreo=1')
        self.end_headers()
        try: self.wfile.write(body or b'')
        except OSError: pass

    def log_message(self, *a): pass


fake = http.server.ThreadingHTTPServer(('127.0.0.1', FAKE), GitHub)
threading.Thread(target=fake.serve_forever, daemon=True).start()


def publish(tag, data, **extra):
    path = f'/descargas/{tag}/{len(assets)}'
    assets[path] = data
    releases.insert(0, {'tag_name': tag, 'draft': False, 'prerelease': True, **extra,
                        'assets': [{'name': 'capycanto-web.json', 'browser_download_url': f'http://127.0.0.1:{FAKE}{path}'}]})


def reset():
    releases.clear(); assets.clear(); seen.clear()


# ── Firma y app de prueba ──
tool = tmp / 'firma'
subprocess.run(['swiftc', '-O', 'mac/Paquete.swift', 'mac/firma/main.swift', '-o', str(tool)], check=True, stderr=subprocess.DEVNULL)
for who in ('autor', 'intruso'):
    subprocess.run([tool, 'desechable', tmp / who, tmp / f'{who}.pub'], check=True)


def package(version, mark='nueva', needs=1, key='autor', extra=None):
    folder = tmp / f'web-{version}-{mark}'
    shutil.rmtree(folder, ignore_errors=True); folder.mkdir()
    for f in WEB: shutil.copy(f, folder / f)
    app = (folder / 'app.js').read_text()
    (folder / 'app.js').write_text(app.replace("const VERSION = '", f"const VERSION = '{version}'; const VIEJA = '", 1) + f'\n// {mark}\n')
    for name, text in (extra or {}).items(): (folder / name).write_text(text)
    notes, out = tmp / 'novedades.txt', tmp / f'{version}-{mark}.json'
    notes.write_text('- Más canciones\n- <b>Texto</b> literal')
    r = subprocess.run([tool, 'firmar', tmp / f'{key}.pub', version, str(needs), notes, out, '--archivo', tmp / key, *sorted(folder.iterdir())], capture_output=True, text=True)
    return out.read_bytes() if r.returncode == 0 else r.stderr


copy = tmp / 'Prueba.app'
shutil.copytree('dist/CapyCanto.app', copy)
info = copy / 'Contents/Info.plist'
plist = plistlib.loads(info.read_bytes())
plist.update(CFBundleIdentifier=ID, CapyCantoClavePublica=(tmp / 'autor.pub').read_text().strip(), CapyCantoVersiones=f'http://127.0.0.1:{FAKE}/releases',
             NSAppTransportSecurity={'NSAllowsArbitraryLoads': True})
info.write_bytes(plistlib.dumps(plist))
subprocess.run(['codesign', '--force', '--sign', '-', copy], check=True, stderr=subprocess.DEVNULL)
BUNDLED = plist['CFBundleShortVersionString']
running = None


def ask(path, method='GET', **headers):
    try:
        with urllib.request.urlopen(urllib.request.Request(URL + path, method=method, headers=headers), timeout=5) as r: return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e: return e.code, b'', e.headers


def state(): return json.loads(ask('/app/estado')[1])
def act(path): return json.loads(ask('/app/' + path, 'POST', Origin=f'http://localhost:{PORT}')[1])


def settle():
    for _ in range(100):
        s = state()
        if not s['checking'] and 'lastCheck' in s: return s
        time.sleep(.05)
    return s


def open_app(wait=True):
    global running
    close_app()
    running = subprocess.Popen([copy / 'Contents/MacOS/CapyCanto'], env={**os.environ, 'CAPYCANTO_PUERTO': str(PORT), 'CAPYCANTO_SIN_ABRIR': '1'}, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try: ask('/'); break
        except OSError: time.sleep(.05)
    return settle() if wait else state()


def close_app():
    global running
    if running: running.terminate(); running.wait(); running = None


def clean():
    close_app()
    shutil.rmtree(DATA, ignore_errors=True)
    subprocess.run(['defaults', 'delete', ID], capture_output=True)


served = lambda: ask('/app.js')[1]
original = pathlib.Path('app.js').read_bytes()

try:
    clean()
    print('Camino normal')
    s = open_app()
    check('sin versiones nuevas no ofrece nada', 'ready' not in s and not s['problem'] and s['version'] == BUNDLED, s)
    publish('v9.1.0-beta', package('9.1.0')); publish('v9.0.0-beta', package('9.0.0', 'intermedia'))
    publish('v9.9.0-beta', package('9.9.0', 'borrador'), draft=True)
    s = open_app()
    check('encuentra la más nueva e ignora los borradores', s.get('ready', {}).get('version') == '9.1.0', s)
    check('no cambia nada hasta que aceptes', served() == original and s['version'] == BUNDLED)
    s = act('actualizar')
    check('al aceptar entrega la versión nueva', s['version'] == '9.1.0' and b'// nueva' in served(), s)
    s = open_app()
    check('sigue ahí al reabrir', s['version'] == '9.1.0' and b'// nueva' in served() and 'ready' not in s, s)
    fake_list = list(releases); releases[:] = []
    check('funciona sin versiones publicadas', open_app()['version'] == '9.1.0'); releases[:] = fake_list
    s = act('volver')
    check('se puede volver a la versión incluida', s['version'] == BUNDLED and served() == original, s)
    check('y no insiste con la que quitaste', 'ready' not in open_app())
    act('buscar'); s = settle()
    check('salvo que la busques a mano', s.get('ready', {}).get('version') == '9.1.0', s)

    print('Intentos de engaño')
    good = json.loads(package('9.2.0', 'buena'))
    payload = base64.b64decode(good['payload'])
    changed = {**good, 'payload': base64.b64encode(payload.replace(b'9.2.0', b'9.3.0')).decode()}
    cases = {
        'contenido alterado después de firmar': ('v9.3.0', json.dumps(changed).encode()),
        'firmada por otra persona': ('v9.2.0', package('9.2.0', 'intrusa', key='intruso')),
        'sin firma': ('v9.2.0', json.dumps({**good, 'signature': ''}).encode()),
        'versión vieja con etiqueta nueva': ('v9.9.9', package('0.0.1', 'vieja')),
        'basura': ('v9.2.0', b'\x00\xff' * 500),
        'archivo gigante': ('v9.2.0', b'a' * (9 * 1024 * 1024)),
    }
    for text, (tag, data) in cases.items():
        clean(); reset(); publish(tag, data); s = open_app()
        check('rechaza: ' + text, 'ready' not in s and s['problem'] and act('actualizar')['version'] == BUNDLED and served() == original, s)
    clean(); reset(); publish('v9.2.0', b''); releases[0]['assets'][0]['browser_download_url'] = f'http://127.0.0.1:{FAKE}/redirige'
    s = open_app(); check('rechaza: redirección a un archivo del equipo', 'ready' not in s and s['problem'], s)
    check('la herramienta no firma con una clave que no es la del proyecto', subprocess.run(
        [tool, 'firmar', tmp / 'autor.pub', '9.2.0', '1', tmp / 'novedades.txt', tmp / 'x', '--archivo', tmp / 'intruso', 'index.html'], capture_output=True).returncode != 0)
    check('la herramienta no firma nombres de archivo peligrosos', isinstance(package('9.2.0', 'rara', extra={'.oculto.js': ''}), str))

    clean(); reset(); publish('v9.1.0', package('9.1.0')); open_app(); act('actualizar'); close_app()
    saved = DATA / 'capycanto-web.json'
    raw = json.loads(saved.read_bytes()); p = base64.b64decode(raw['payload'])
    raw['payload'] = base64.b64encode(p.replace(b'"notes":"', b'"notes":"x', 1)).decode(); saved.write_text(json.dumps(raw)); reset()
    s = open_app()
    check('si alteran la copia guardada, usa la incluida', s['version'] == BUNDLED and served() == original and not saved.exists(), s)

    print('Otros sitios abiertos en el navegador')
    clean(); reset(); publish('v9.1.0', package('9.1.0')); open_app()
    codes = [ask('/app/actualizar', 'POST')[0], ask('/app/actualizar', 'POST', Origin='https://sitio-ajeno.com')[0], ask('/app/actualizar', 'POST', Origin='null')[0], ask('/app/actualizar')[0], ask('/app/estado', Host='sitio-ajeno.com')[0]]
    check('no pueden dar órdenes a la app', codes == [403, 403, 403, 404, 403] and state()['version'] == BUNDLED, codes)
    h = ask('/')[2]
    check('la app impone las reglas de privacidad', "default-src 'self'" in h['Content-Security-Policy'] and 'camera=()' in h['Permissions-Policy'] and not h.get('Access-Control-Allow-Origin'))

    print('Privacidad y fallas')
    heads = [{k.lower(): v for k, v in x[1].items()} for x in seen]
    allowed = {'host', 'user-agent', 'accept', 'accept-language', 'accept-encoding', 'connection'}
    check('solo hace dos pedidos', [x[0].split('/')[1] for x in seen] == ['releases', 'descargas'], [x[0] for x in seen])
    check('no envía cookies, identificadores ni datos tuyos', all(set(x) <= allowed and x['user-agent'] == 'CapyCanto' for x in heads), heads)
    act('auto/no'); seen.clear(); open_app(wait=False); time.sleep(1.5)
    check('desactivado, no se conecta a nada', not seen and state()['auto'] is False, seen)
    clean(); reset(); publish('v9.1.0', package('9.1.0', 'exigente', needs=99)); s = open_app()
    check('si exige otra app de Mac, avisa y no aplica', s.get('needsApp', {}).get('version') == '9.1.0' and 'ready' not in s and act('actualizar')['version'] == BUNDLED, s)
    clean(); fake.shutdown(); fake.server_close(); s = open_app()
    check('sin internet abre igual', served() == original and s['problem'], s)
finally:
    clean()
    shutil.rmtree(tmp, ignore_errors=True)

print('Todo bien.' if not fails else f'{len(fails)} fallas.')
sys.exit(bool(fails))
