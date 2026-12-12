// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md
//
// Pruebas de la detección de tono, del conversor de canciones y de la app completa dentro de un marco.
'use strict';

const wait = ms => new Promise(r => setTimeout(r, ms));
const freq = Pitch.midiToFreq;
const results = [];
let W, D, voice;   // ventana y documento de la app, y la voz sintética que reemplaza al micrófono

function log(ok, text) {
  results.push({ ok, text });
  const li = document.createElement('li');
  li.className = ok ? 'ok' : 'mal';
  li.textContent = (ok ? '✓ ' : '✗ ') + text;
  document.getElementById('log').append(li);
}
function check(text, ok, detail) { log(!!ok, text + (ok || detail === undefined ? '' : ' → ' + JSON.stringify(detail))); }
async function until(test, ms = 6000) { const t = performance.now(); while (performance.now() - t < ms) { const v = test(); if (v) return v; await wait(20); } return null; }

// ───────── Sonidos de prueba ─────────
// seq: [nota midi o null, segundos]. Voz con vibrato y armónicos.
function melody(seq, rate, vibrato = 0.2) {
  const pad = 0.5, total = Math.ceil((pad * 2 + seq.reduce((s, n) => s + n[1], 0)) * rate), x = new Float32Array(total);
  let at = Math.round(pad * rate), ph = 0;
  for (const [m, len] of seq) {
    const n = Math.round(len * rate);
    if (m !== null) for (let i = 0; i < n; i++) {
      const t = i / rate;
      ph += 2 * Math.PI * freq(m + vibrato * Math.sin(2 * Math.PI * 5.5 * t)) / rate;
      let v = 0;
      for (let h = 1; h < 10; h++) v += Math.sin(h * ph) / h;
      x[at + i] = 0.2 * v * Math.min(1, t / 0.02, (len - t) / 0.03);
    }
    at += n;
  }
  for (let i = 0; i < total; i++) x[i] += (Math.random() - 0.5) * 0.002;
  return x;
}
function wav(x, rate) {
  const v = new DataView(new ArrayBuffer(44 + x.length * 2)), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return v.buffer;
}

// ───────── Detección y conversión ─────────
function testPitch() {
  for (const rate of [44100, 48000]) {
    let worst = 0, missed = 0;
    for (let m = 36; m <= 84; m++) {
      const b = melody([[m + 0.23, 0.1]], rate, 0).subarray(rate / 2 + 500, rate / 2 + 3572), r = Pitch.detect(b, rate);
      if (r.freq) worst = Math.max(worst, Math.abs(Pitch.freqToMidi(r.freq) - m - 0.23) * 100); else missed++;
    }
    check('Tono de Do2 a Do6 a ' + rate + ' Hz, error menor a 3 cents', !missed && worst < 3, { worst, missed });
  }
  let ghosts = 0;
  for (let k = 0; k < 60; k++) if (Pitch.detect(Float32Array.from({ length: 3072 }, () => (Math.random() - 0.5) * 0.2), 48000).freq) ghosts++;
  check('No inventa notas con puro ruido', ghosts === 0, ghosts);
  check('No inventa notas en silencio', !Pitch.detect(new Float32Array(3072), 48000).freq);
}
function testTranscribe() {
  const seq = [[60, 0.4], [62, 0.2], [64, 0.15], [65, 0.6], [67, 0.6], [null, 0.6], [72, 0.5], [71, 0.25], [69, 0.12], [67, 0.9]];
  const r = Transcribe.transcribe(melody(seq, 16000)), want = seq.filter(n => n[0] !== null);
  check('Una melodía conocida sale con las mismas notas', r.notes.map(n => n.m).join() === want.map(n => n[0]).join(), r.notes.map(n => n.m));
  check('Las duraciones difieren menos de 50 ms', r.notes.length === want.length && r.notes.every((n, i) => Math.abs(n.b - n.a - want[i][1]) < 0.05), r.notes.map(n => +(n.b - n.a).toFixed(2)));
  check('Separa las frases donde hay una pausa', r.phrases.length === 2 && r.phrases[1].from === 5, r.phrases);
  const flat = Transcribe.transcribe(melody(want.map(([m, l]) => [m - 0.3, l]), 16000));
  check('Corrige una grabación desafinada 30 cents', flat.notes.map(n => n.m).join() === want.map(n => n[0]).join(), flat.notes.map(n => n.m));
  const slide = Transcribe.transcribe(melody([[60, 0.5], [61, 0.06], [62, 0.5], [64, 0.5], [65, 0.5], [67, 0.5]], 16000));
  check('Un adorno de paso no cuenta como nota', slide.notes.map(n => n.m).join() === '60,62,64,65,67', slide.notes.map(n => n.m));
  const leap = Transcribe.transcribe(melody([[76, 0.4], [64, 0.5], [62, 0.5], [74, 0.4], [60, 0.5]], 16000));
  check('Reconoce los saltos de octava', leap.notes.map(n => n.m).join() === '76,64,62,74,60', leap.notes.map(n => n.m));
  check('Silencio y ruido no producen notas', !Transcribe.transcribe(new Float32Array(32000)).notes.length && !Transcribe.transcribe(Float32Array.from({ length: 48000 }, () => Math.random() - 0.5)).notes.length);
  check('Un audio más corto que la ventana no falla', !Transcribe.transcribe(new Float32Array(300).fill(0.1)).notes.length);
}

// ───────── La app ─────────
const $ = id => D.getElementById(id), text = id => $(id).textContent;
const goal = () => { const k = D.querySelector('#piano .goal'); return k ? +k.dataset.m : null; };
const myTurn = () => /Tu turno/.test(text('hint'));
const stored = () => JSON.parse(W.localStorage.capycanto || '{}');
const errors = [];

async function openApp(cfg, denyMic) {
  if (cfg) localStorage.capycanto = JSON.stringify(cfg);
  const f = document.createElement('iframe');
  f.src = '../index.html';
  const loaded = new Promise(r => { f.onload = r; });
  document.getElementById('box').replaceChildren(f);
  await loaded;
  W = f.contentWindow; D = f.contentDocument;
  W.addEventListener('error', e => errors.push(e.message));
  W.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  W.confirm = () => true;
  W.navigator.mediaDevices.getUserMedia = async () => {
    if (denyMic) throw new DOMException('no', 'NotAllowedError');
    const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination();
    await c.resume();
    o.type = 'sawtooth'; g.gain.value = 0;
    o.connect(g).connect(d); o.start();
    voice = { sing(m) { if (m !== null) o.frequency.setTargetAtTime(freq(m), c.currentTime, 0.012); g.gain.setTargetAtTime(m === null ? 0 : 0.03, c.currentTime, 0.01); } };
    return d.stream;
  };
  await wait(300);
}
const mode = m => D.querySelector('[data-mode=' + m + ']').click();
const drop = file => { const d = new W.DataTransfer(); d.items.add(file); W.dispatchEvent(new W.DragEvent('drop', { dataTransfer: d })); };
const BASE = { low: 57, high: 71, ready: true, hold: 0.6, tol: 30, mode: 'arpegio' };

// Canta lo que pida la app hasta que se cumpla done(). react: demora de la persona en ms.
async function perform(done, { react = 0, off = 0, max = 30000, mute = () => false } = {}) {
  const t = performance.now();
  let last = '', stops = 0, was = false;
  while (performance.now() - t < max && !done()) {
    const key = text('label'), m = goal(), turn = myTurn();
    if (turn && !was) stops++;
    was = turn;
    if (mute()) { voice.sing(null); last = ''; }
    else if (/^Escucha|^Después|^Esta/.test(text('hint'))) { voice.sing(null); last = ''; }
    else if (m !== null && key !== last) { last = key; setTimeout(() => voice.sing(m + off), react); }
    await wait(10);
  }
  voice.sing(null);
  return { ok: done(), stops, time: (performance.now() - t) / 1000 };
}

async function testBasics() {
  localStorage.clear();
  await openApp();
  check('La primera vez propone medir la voz', text('go') === 'Medir mi voz');
  $('open-about').click();
  check('Acerca de muestra versión, autor, licencia y enlaces', $('about').open && /^v\d+\.\d+\.\d+ · beta$/.test(text('version')) && /by Gabriel Olmos/.test(text('about')) && /AGPLv3/.test(text('about'))
    && $('about').querySelector('a[href="https://www.instagram.com/gabrielolmosmusic/"]') && $('about').querySelector('a[href="https://github.com/GbrlOl"]'));
  $('about').close();

  $('go').click();
  await until(() => voice); await wait(300);
  voice.sing(50); await wait(1600); $('go').click();
  voice.sing(70); await wait(1600); $('go').click();
  voice.sing(null); await wait(100);
  check('Medir la voz guarda el rango con su margen', stored().low === 51 && stored().high === 68, stored());

  let blocked = '';
  D.addEventListener('securitypolicyviolation', e => { blocked = e.effectiveDirective + ' ' + e.blockedURI; });
  await W.fetch('https://example.com/', { mode: 'no-cors' }).catch(() => {});
  await wait(100);
  check('La página no puede enviar datos a otro sitio', /^connect-src https:\/\/example\.com/.test(blocked), blocked);

  await openApp(BASE, true);
  $('go').click(); await wait(300);
  check('Explica qué hacer si el micrófono está bloqueado', /permiso/.test(text('panel')) && text('go') === 'Empezar');
}

async function testExercises() {
  await openApp(BASE);
  $('go').click();
  await until(myTurn);
  const m = goal(), hintFor = async v => { voice.sing(v); await wait(500); return text('hint'); };
  check('Espera si nadie canta', (await wait(800), goal() === m && myTurn()));
  check('Pide subir cuando falta', /Sube 3 semitonos/.test(await hintFor(m - 3)), text('hint'));
  check('Pide bajar cuando sobra', /Baja 2 semitonos/.test(await hintFor(m + 2)), text('hint'));
  check('Avisa cuando casi llegas', /Casi: sube/.test(await hintFor(m - 0.6)), text('hint'));
  check('Reconoce la octava equivocada', /una octava abajo/.test(await hintFor(m - 12)), text('hint'));
  const r = await perform(() => text('hint') === 'Ronda terminada', { off: 0.05 });
  check('Completa una ronda y muestra el resumen', r.ok && /^(\d+) de \1$/.test(text('note')) && /desvío medio/.test(text('panel')), [text('note'), text('panel')]);
  check('Guarda la ronda', stored().rounds.length === 1 && text('go') === 'Otra ronda');

  for (const k of ['notas', 'escala', 'intervalos', 'sostener']) {
    mode(k); $('go').click();
    await until(myTurn);
    const before = text('label'), n = goal(), dots = D.querySelectorAll('#dots i').length;
    check('Ejercicio ' + k + ': pide notas dentro del rango', n >= BASE.low && n <= BASE.high && dots >= 5, [n, dots]);
    $('skip').click(); await wait(100);
    check('Ejercicio ' + k + ': Saltar marca la nota y avanza', D.querySelectorAll('#dots .skip').length === 1 && (text('label') !== before || goal() !== n));
    $('go').click();
  }
  await wait(200);
  mode('libre'); $('go').click(); await wait(300);
  voice.sing(62.2); await wait(500);
  check('Libre nombra la nota que cantas', text('note') === 'Re4', text('note'));
  voice.sing(null); $('go').click();

  mode('escala'); $('go').click(); await until(() => goal()); await wait(100); $('go').click();   // corta la nota a medio sonar
  mode('libre'); $('go').click(); await wait(300); voice.sing(65); await wait(500);
  check('Terminar corta el piano y vuelve a escuchar enseguida', text('note') === 'Fa4', text('note'));
  voice.sing(null); $('go').click();

  await openApp({ ...BASE, octave: true });
  $('go').click(); await until(myTurn);
  const label = text('note'); voice.sing(goal() - 12);
  check('Con "otra octava" acepta cantar más abajo', await until(() => /Eso es|Clavada/.test(text('hint')), 2500), [label, text('hint')]);
  voice.sing(null);

  $('open-settings').focus();
  const e = new W.KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
  $('open-settings').dispatchEvent(e);
  check('La barra espaciadora respeta el botón enfocado', !e.defaultPrevented);
}

// Frases: 1) dentro del rango, 2) con una nota inalcanzable en medio, 3) toda inalcanzable, 4) parte con una inalcanzable.
const SONG = [[60, 0.5], [62, 0.4], [64, 0.5], [null, 1.1], [67, 0.4], [69, 0.4], [76, 0.5], [67, 0.5], [null, 1.1], [76, 0.5], [77, 0.4], [76, 0.4], [null, 1.1], [76, 0.4], [64, 0.5], [62, 0.5]];
const phrase = i => D.querySelector('[data-phrase="' + i + '"]');
const inPhrase = i => text('label').startsWith('Frase ' + (i + 1) + ' ');

async function testSongs() {
  await openApp({ ...BASE, mode: 'cancion', demo: false });
  check('Sin canciones invita a cargar una', text('go') === 'Cargar acapella');
  const failed = () => until(() => $('hint').textContent && !/Convirtiendo/.test(text('panel')) && /No (pude|encontré)/.test(text('hint')), 8000);
  drop(new W.File(['hola'], 'nota.wav')); await wait(50);
  check('Rechaza un archivo que no es audio', await failed(), text('hint'));
  await wait(300); $('hint').textContent = '';
  drop(new W.File([wav(new Float32Array(44100), 44100)], 'silencio.wav')); await wait(50);
  check('Rechaza un audio sin voz', await failed(), text('hint'));

  const evil = '<img src=x onerror=window.hacked=1>';
  drop(new W.File([wav(melody(SONG, 44100), 44100)], evil + '.wav'));
  check('Convierte una acapella', await until(() => /4 frases/.test(text('panel')), 15000), text('panel'));
  check('El nombre del archivo se muestra como texto', D.querySelector('.song b').textContent === evil && !W.hacked);
  check('Avisa cuántas notas quedan fuera del rango', /5 notas fuera de tu rango/.test(text('panel')), text('panel'));

  $('go').click(); await until(myTurn);
  let r = await perform(() => inPhrase(1));
  check('Sin audífonos: avanza nota por nota', r.ok && phrase(0).classList.contains('ok'), r);
  check('La nota inalcanzable no se pide', / de 3$/.test(text('label')), text('label'));
  r = await perform(() => inPhrase(2));
  check('La nota inalcanzable suena sola y la frase queda lograda', r.ok && phrase(1).classList.contains('ok'), r);
  check('Una frase toda fuera de rango suena sola', await until(() => inPhrase(3), 5000) && phrase(2).classList.contains('auto'), phrase(2).className);
  check('Si la frase parte fuera de rango, avisa dónde entras', /Entras en Mi4/.test(text('hint')), text('hint'));
  await until(myTurn);
  $('skip').click(); await until(myTurn);
  r = await perform(() => !phrase(3));
  check('Al final resume las frases logradas', text('note') === '2 de 3' && /rosa/.test(text('panel')), [text('note'), text('panel')]);

  await openApp({ ...stored(), phones: true });
  await until(() => D.querySelector('.song'));
  check('La canción y el avance siguen ahí al volver', /2 logradas/.test(text('panel')), text('panel'));
  $('go').click(); await until(() => phrase(0)); phrase(0).click();
  r = await perform(() => inPhrase(1), { react: 150 });
  check('Con audífonos: a tiempo no se detiene', r.ok && r.stops === 1 && r.time < 3.2, r);
  phrase(0).click();
  r = await perform(() => inPhrase(1), { max: 4000, mute: () => / 2 de 3$/.test(text('label')) });
  check('Con audífonos: si te callas, espera', !r.ok && / 2 de 3$/.test(text('label')) && myTurn(), [r, text('label')]);
  phrase(0).click(); await wait(100);
  r = await perform(() => / 2 de 3$/.test(text('label')), { off: 1, max: 2000 });
  check('Con audífonos: desafinado no avanza', !r.ok, text('label'));

  const label = text('label');
  drop(new W.File([wav(melody(SONG, 44100), 44100)], 'otra.wav')); await wait(100);
  await until(() => D.querySelectorAll('.song').length === 2, 15000);
  check('Se pueden tener varias canciones', D.querySelectorAll('.song').length === 2, label);
  D.querySelector('.del').click(); await until(() => D.querySelectorAll('.song').length === 1);
  check('Quitar una canción deja las demás', D.querySelectorAll('.song').length === 1);

  await openApp({ ...stored(), phones: false, reach: true });
  await until(() => D.querySelector('.song')); $('go').click(); await until(() => phrase(1)); phrase(1).click();
  check('"Quiero intentarlas" sí pide las notas difíciles', await until(() => / de 4$/.test(text('label'))), text('label'));
  $('go').click();

  await openApp({ ...stored(), reach: false, demo: true });
  await until(() => D.querySelector('.song')); $('go').click(); await until(() => phrase(0)); phrase(0).click();
  const played = new Set(); await until(() => { if (goal()) played.add(goal()); return myTurn(); }, 5000);
  check('Al escuchar la frase el piano toca sus notas', [...played].join() === '60,62,64', [...played]);
  $('go').click();
}

// La app de escritorio simulada: responde /app/… como lo hace mac/Actualizador.swift.
async function testUpdates() {
  const pre = { version: '', updates: true, auto: true, checking: false, problem: '', updated: false, bundled: '0.1.0' }, calls = [];
  await openApp({ ...BASE });
  const shown = () => !$('update').hidden && W.getComputedStyle($('update')).display !== 'none';
  await wait(900);
  check('Sin la app de escritorio no aparece nada de actualizaciones', !shown() && $('updates').hidden);

  await openApp({ ...BASE });
  const real = W.fetch, desk = { ...pre, version: text('version').match(/v([\d.]+)/)[1], ready: { version: '9.1.0', notes: '- Más canciones\n<img src=x onerror=window.hacked=1>' } };
  W.fetch = async (url, o) => {
    if (!String(url).startsWith('/app/')) return real.call(W, url, o);
    calls.push((o?.method || 'GET') + ' ' + url);
    if (url === '/app/auto/no') desk.auto = false;
    if (url === '/app/actualizar') desk.problem = 'No pude guardar la actualización.';
    return new Response(JSON.stringify(desk));
  };
  check('Avisa que hay una versión lista', await until(shown, 3000) && /9\.1\.0 está lista/.test(text('update-text')), text('update-text'));
  check('Las novedades se muestran como texto', /<img/.test(text('update-notes')) && !W.hacked);
  $('go').click(); await until(myTurn);
  check('El aviso no interrumpe mientras cantas', !shown());
  $('go').click(); await wait(100);
  check('y vuelve al terminar', shown());
  check('No actualiza sin tu permiso', !calls.some(c => c.startsWith('POST')), calls);
  $('update-go').click(); await wait(200);
  check('Si falla al actualizar, lo explica', calls.includes('POST /app/actualizar') && /No pude guardar/.test(text('update-notes')), text('update-notes'));
  $('update-later').click();
  check('Después oculta el aviso', !shown());
  $('open-settings').click(); $('auto').click(); await wait(100);
  check('En Ajustes se puede desactivar', calls.includes('POST /app/auto/no') && !$('auto').checked, calls);
  $('settings').close();
}

document.getElementById('run').addEventListener('click', async e => {
  const sum = document.getElementById('sum');
  // Las pruebas borran los datos guardados en esta dirección: nunca en la de uso real.
  if (+location.port >= 8765 && +location.port <= 8769) { sum.textContent = 'Esta es la dirección real de la app y aquí se borraría tu progreso. Usa ./tests/probar-web.sh'; return; }
  e.target.disabled = true;
  sum.textContent = 'Corriendo…';
  indexedDB.deleteDatabase('capycanto');
  for (const [title, test] of [['tono', testPitch], ['conversión', testTranscribe], ['inicio', testBasics], ['ejercicios', testExercises], ['canciones', testSongs], ['actualizaciones', testUpdates]]) {
    try { await test(); } catch (x) { log(false, 'Se interrumpió ' + title + ': ' + (x.stack || x)); }
    await wait(20);
  }
  check('Ningún error en la página', !errors.length, errors);
  document.getElementById('box').replaceChildren();
  localStorage.clear(); indexedDB.deleteDatabase('capycanto');
  const bad = results.filter(r => !r.ok).length;
  sum.textContent = bad ? bad + ' de ' + results.length + ' pruebas fallaron' : 'Pasaron las ' + results.length + ' pruebas';
  window.finished = true;
});
