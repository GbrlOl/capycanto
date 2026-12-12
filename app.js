// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md

// CapyCanto — piano, ejercicios e interfaz. El audio nunca sale del navegador.
{
const VERSION = '0.1.0';   // única fuente de la versión: crear-app.sh la lee de aquí
const SHELL = 1;             // app de Mac mínima que necesita esta página (shellNumber en mac/Actualizador.swift)
const $ = id => document.getElementById(id);
const { detect, freqToMidi, midiToFreq, median } = window.Pitch;

// ───────── Datos ─────────
const NAMES = {
  es: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
  en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
};
const VOICES = [['Bajo', 40, 60], ['Barítono', 45, 65], ['Tenor', 48, 69], ['Contralto', 53, 74], ['Mezzosoprano', 57, 77], ['Soprano', 60, 81]];
const INTERVALS = [[2, 'Segunda mayor'], [3, 'Tercera menor'], [4, 'Tercera mayor'], [5, 'Cuarta justa'], [7, 'Quinta justa'], [9, 'Sexta mayor'], [12, 'Octava']];
const MODES = {
  notas: ['Notas sueltas', 'Diez notas al azar dentro de tu rango. Las que más te cuestan salen más seguido.'],
  cancion: ['Canción', 'El piano te muestra la melodía y la voz original avanza a medida que aciertas.'],
  escala: ['Escala', 'Cinco notas subiendo y bajando. Cada ronda empieza un semitono más arriba.'],
  arpegio: ['Arpegio', 'Saltos del acorde mayor, subiendo y bajando. Cada ronda sube un semitono.'],
  intervalos: ['Intervalos', 'Dos notas seguidas: primero la base y después el salto.'],
  sostener: ['Sostener', 'Mantén cada nota afinada durante 6 segundos. Si te sales, el tiempo retrocede.'],
  libre: ['Libre', 'Toca una tecla y cántala, o canta cualquier cosa y mira qué nota es.'],
};
const STORE = 'capycanto';
const cfg = { low: 48, high: 65, voice: '', tol: 30, hold: 1, names: 'es', volume: 0.8, mic: '', octave: false, mode: 'notas', ready: false, song: '', phones: false, demo: true, guide: 'both', detail: false, reach: false, notes: {}, rounds: [] };
try { Object.assign(cfg, JSON.parse(localStorage.getItem(STORE)) || {}); } catch {}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch {} };

const name = m => NAMES[cfg.names][((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const num = (n, d = 0) => n.toLocaleString('es', { minimumFractionDigits: d, maximumFractionDigits: d });
const rand = n => Math.floor(Math.random() * n);

// ───────── Audio ─────────
let ctx, analyser, buf, work, master, stream, source, playing, mutedUntil = 0;
const samples = new Map();

function initAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = cfg.volume;
    master.connect(ctx.destination);
  }
  return ctx.resume();
}

// Piano sintetizado: parciales con decaimiento propio y dos cuerdas apenas desafinadas.
function pianoSample(m) {
  if (samples.has(m)) return samples.get(m);
  const sr = ctx.sampleRate, n = Math.round(sr * 2.4), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), f = midiToFreq(m);
  for (let h = 1; h <= 12 && f * h < 9000; h++) {
    const amp = Math.pow(h, -1.25), life = (2.6 * Math.pow(0.5, (m - 48) / 24)) / (1 + 0.32 * h);
    for (const s of [0.9997, 1.0003]) {
      const w = 2 * Math.PI * f * h * Math.sqrt(1 + 0.00012 * h * h) * s / sr;
      for (let i = 0; i < n; i++) d[i] += amp * Math.sin(w * i) * Math.exp(-i / sr / life);
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) { d[i] *= Math.min(1, i / (sr * 0.004)); peak = Math.max(peak, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] *= 0.7 / peak;
  samples.set(m, b);
  return b;
}

// Toca una nota. Mientras suena no se analiza el micrófono, para no confundir el piano con la voz.
function playNote(m, dur = 1.3) {
  const t = ctx.currentTime, src = ctx.createBufferSource(), g = ctx.createGain();
  if (playing) { playing.g.gain.setTargetAtTime(0, t, 0.02); playing.src.stop(t + 0.15); }
  src.buffer = pianoSample(m);
  g.gain.setValueAtTime(1, t + dur - 0.1);
  g.gain.setTargetAtTime(0, t + dur - 0.1, 0.04);
  src.connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.2);
  playing = { src, g };
  mutedUntil = performance.now() + dur * 1000 + 220;
  const key = keys.get(m);
  if (key) { key.classList.add('down'); setTimeout(() => key.classList.remove('down'), dur * 1000); }
}

async function openMic() {
  await initAudio();
  if (stream && stream.active) return;
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Insecure' });
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (cfg.mic) audio.deviceId = { ideal: cfg.mic };
  stream = await navigator.mediaDevices.getUserMedia({ audio });
  analyser = ctx.createAnalyser();
  const factor = Math.max(1, Math.round(ctx.sampleRate / 48000));   // interfaces a 96 o 192 kHz
  analyser.fftSize = 4096 * (factor > 2 ? 4 : factor);
  buf = new Float32Array(analyser.fftSize);
  work = { factor, rate: ctx.sampleRate / factor, data: new Float32Array(3072) };
  source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);
  stream.getAudioTracks()[0].onended = () => { closeMic(); stop(); say('', 'Micrófono desconectado', 'Revísalo y vuelve a empezar.'); };
  listMics();
}
function closeMic() {
  stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
  source?.disconnect();
  stream = source = analyser = null;
}
async function listMics() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
  $('mic').replaceChildren(new Option('Predeterminado', ''), ...list.map((d, i) => new Option(d.label || 'Micrófono ' + (i + 1), d.deviceId)));
  $('mic').value = list.some(d => d.deviceId === cfg.mic) ? cfg.mic : '';
}
function micError(e) {
  const text = {
    NotAllowedError: 'El navegador no tiene permiso para usar el micrófono. Actívalo en el icono junto a la dirección y, en Mac, en Ajustes del Sistema → Privacidad y seguridad → Micrófono.',
    NotFoundError: 'No encontré ningún micrófono conectado.',
    NotReadableError: 'Otra aplicación está ocupando el micrófono. Ciérrala y vuelve a intentarlo.',
    Insecure: 'Abre la app con “Abrir CapyCanto.command”: el navegador solo entrega el micrófono desde localhost.',
  }[e.name] || 'No pude abrir el micrófono (' + e.name + ').';
  say('', 'Sin micrófono', '');
  showPanel('<div class="card"><h2>Necesito escucharte</h2><p>' + text + '</p></div>');
}

// ───────── Piano en pantalla ─────────
const keys = new Map();
let viewLow = 48, viewHigh = 72, whites = 1;
const centers = new Map();   // centro de cada tecla, de 0 a 1

function buildPiano() {
  const [low, high] = run?.song ? run.song.range : [cfg.low, cfg.high];
  viewLow = low - 2; viewHigh = high + 2;
  while (isBlack(viewLow)) viewLow--;
  while (isBlack(viewHigh)) viewHigh++;
  whites = 0;
  for (let m = viewLow; m <= viewHigh; m++) if (!isBlack(m)) whites++;
  keys.clear(); centers.clear();
  const wide = $('piano').clientWidth / whites > 34;
  let w = 0;
  const nodes = [];
  for (let m = viewLow; m <= viewHigh; m++) {
    const black = isBlack(m), el = document.createElement('button');
    el.type = 'button'; el.tabIndex = -1;
    el.className = (black ? 'b' : 'w') + (m < low || m > high ? ' out' : '');
    el.setAttribute('aria-label', name(m));
    el.dataset.m = m;
    const size = black ? 0.62 : 1, left = black ? w - 0.31 : w;
    el.style.left = left / whites * 100 + '%';
    el.style.width = size / whites * 100 + '%';
    if (!black && (wide || m % 12 === 0)) el.textContent = name(m);
    centers.set(m, (left + size / 2) / whites);
    if (!black) w++;
    keys.set(m, el); nodes.push(el);
  }
  $('piano').replaceChildren(...nodes);
  paintGoal();
}
// Posición horizontal de cualquier tono, también entre teclas.
function xOf(m) {
  const c = Math.max(viewLow, Math.min(viewHigh, m)), a = Math.floor(c), x = centers.get(a), y = centers.get(a + 1) ?? x;
  return x + (y - x) * (c - a);
}
$('piano').addEventListener('pointerdown', async e => {
  const key = e.target.closest('button');
  if (!key) return;
  const m = +key.dataset.m;
  if (clip) return;
  await initAudio();
  playNote(m, 1.1);
  if (run?.mode === 'libre') setTarget({ m });
});

// ───────── Sesión de práctica ─────────
// run = { mode, queue, i, results } mientras hay una ronda; voice = última lectura del micrófono.
let run = null, cal = null, target = null, trial = null, root = null, starting = false;
let voice = { m: null, rms: 0, at: 0 }, recent = [], lastFrame = 0, lastHint = 0, loudAt = 0, hitTimer = 0;
const trail = [], goals = [];

function pickNotes(n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const prev = out[k - 1], pool = [];
    for (let m = cfg.low; m <= cfg.high; m++) {
      if (m === prev || (prev !== undefined && Math.abs(m - prev) > 9)) continue;
      pool.push([m, 1 + Math.min(4, cfg.notes[m]?.find ?? 1)]);
    }
    let r = Math.random() * pool.reduce((s, p) => s + p[1], 0);
    out.push((pool.find(p => (r -= p[1]) <= 0) || pool[0])[0]);
  }
  return out;
}
function buildQueue(mode) {
  if (mode === 'notas') return pickNotes(10).map(m => ({ m }));
  if (mode === 'sostener') return pickNotes(5).map(m => ({ m, hold: 6 }));
  if (mode === 'intervalos') {
    const fit = INTERVALS.filter(i => i[0] <= cfg.high - cfg.low), q = [];
    for (let k = 0; k < 5; k++) {
      const [size, label] = fit[rand(fit.length)], base = cfg.low + rand(cfg.high - cfg.low - size + 1);
      q.push({ m: base, label: label + ': la base' }, { m: base + size, label: label + ': ahora el salto' });
    }
    return q;
  }
  const full = cfg.high - cfg.low >= 12;
  const shape = mode === 'escala' ? [0, 2, 4, 5, 7, 5, 4, 2, 0] : full ? [0, 4, 7, 12, 7, 4, 0] : [0, 4, 7, 4, 0];
  const span = Math.max(...shape), top = cfg.high - span;
  root = root === null ? cfg.low + rand(Math.max(1, Math.ceil((top - cfg.low + 1) / 2))) : root >= top ? cfg.low : root + 1;
  return shape.map(s => ({ m: root + s, label: (mode === 'escala' ? 'Escala de ' : 'Arpegio de ') + name(root), dur: 0.8 }));
}

async function start() {
  if (starting) return;
  starting = true;
  try { await openMic(); } catch (e) { return micError(e); } finally { starting = false; }
  showPanel('');
  cal = null;
  if (cfg.mode === 'cancion') return startSong();
  run = { mode: cfg.mode, queue: cfg.mode === 'libre' ? [] : buildQueue(cfg.mode), i: -1, results: [] };
  trail.length = goals.length = 0;
  if (cfg.mode === 'libre') { setTarget(null); say('', 'Te escucho', 'Toca una tecla para tener una nota que imitar.'); }
  else next();
  syncButtons();
}
function stop() {
  clearTimeout(hitTimer);
  stopClip();
  if (playing) { playing.g.gain.cancelScheduledValues(0); playing.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); playing = null; }
  mutedUntil = Math.min(mutedUntil, performance.now() + 250);
  const sang = !!run?.song;
  run = cal = null;
  if (sang) buildPiano();
  setTarget(null);
  trail.length = goals.length = 0;
  face(false, 0);
  syncButtons();
  idle();
}
function next() {
  run.i++;
  if (run.i >= run.queue.length) return finish();
  setTarget(run.queue[run.i]);
  playNote(target.m, target.dur);
  drawDots();
}
function setTarget(t, flowing) {
  const now = performance.now(), last = goals[goals.length - 1];
  if (last && !last.end) last.end = now;
  target = t;
  trial = t && { held: 0, voiced: 0, find: null, outSince: 0, first: 0, attack: [], cents: [], done: false, quiet: 0 };
  if (t) {
    goals.push({ m: t.m, start: now });
    const [title] = MODES[cfg.mode];
    say(t.label || (run.mode === 'libre' ? title : title + ' · ' + (run.i + 1) + ' de ' + run.queue.length), name(t.m), flowing ? $('hint').textContent : 'Escucha…');
  }
  if (!flowing) recent = [];
  paintGoal();
}
function repeat() { if (target && !trial.done && !clip) { playNote(target.m, target.dur); recent = []; hint('Escucha…', true); } }
function skip() {
  if (!run || !target || run.mode === 'libre' || trial.done) return;
  if (run.song) return clip ? undefined : stepDone(false);
  run.results.push({ m: target.m, ok: false });
  next();
}

// Las notas breves de una canción se cantan de paso: ahí la exigencia es un poco menor.
const tol = () => Math.max(cfg.tol, target?.loose ? 45 : 0);

// Distancia en cents entre la voz y la nota objetivo.
const centsOff = m => centsTo(m, target.m);
function centsTo(m, goal) {
  let c = (m - goal) * 100;
  if (cfg.octave) c -= Math.round(c / 1200) * 1200;
  return c;
}

function listen(now, dt) {
  const { factor, data, rate } = work;
  analyser.getFloatTimeDomainData(buf);
  const from = buf.length - data.length * factor;
  for (let i = 0; i < data.length; i++) {
    let s = 0;
    for (let k = 0; k < factor; k++) s += buf[from + i * factor + k];
    data[i] = s / factor;
  }
  const muted = now < mutedUntil, r = muted ? { freq: 0, rms: 0 } : detect(data, rate);
  if (r.freq) {
    recent.push(freqToMidi(r.freq));
    if (recent.length > 5) recent.shift();
    if (recent.length >= 3) voice = { m: median(clip ? recent.slice(-3) : recent), rms: r.rms, at: now };
  } else if (now - voice.at > 160) { voice = { m: null, rms: r.rms, at: voice.at }; recent = []; }
  if (r.rms > 0.0015) loudAt = now;
  const m = voice.m;
  if (cal) calibrate(m, dt);
  else if (run?.song && (clip || !target)) meter(clip && cfg.phones && target && m !== null ? centsOff(m) : null);
  else if (run && target) judge(m, now, dt, muted);
  else if (run && m !== null) { const n = Math.round(m); say('', name(n), 'Toca una tecla para tener una nota que imitar.'); meter((m - n) * 100); }
  else meter(null);
  trail.push({ t: now, m, ok: !!target && m !== null && Math.abs(centsOff(m)) <= tol() });
  while (trail.length && now - trail[0].t > 9000) trail.shift();
  while (goals.length && goals[0].end && now - goals[0].end > 9000) goals.shift();
  face(!!target && trail[trail.length - 1].ok, m === null ? 0 : Math.min(1, 0.45 + voice.rms * 8));
}

function judge(m, now, dt, muted) {
  const need = target.hold || cfg.hold;
  if (trial.done) return;
  if (muted) return meter(null);
  if (!trial.heard) trial.heard = loudAt = trial.quiet = now;
  if (m === null) {
    meter(null);
    if (now - loudAt > 4000) hint('No me llega sonido. Revisa el micrófono en Ajustes.');
    else if (now - trial.quiet > 400) hint('Tu turno: cántala');
    if (now - trial.quiet > 6000 && now - loudAt < 4000) { trial.quiet = now; repeat(); }
    trial.held = Math.max(0, trial.held - dt);
  } else {
    trial.quiet = now;
    const c = centsOff(m), off = Math.abs(c), dir = c < 0 ? 'Sube' : 'Baja';
    if (!trial.first) trial.first = now;
    trial.voiced += dt;
    if (now - trial.first < 350) trial.attack.push(c);
    if (off <= tol()) {
      trial.outSince = 0;
      trial.held += dt;
      trial.cents.push(c);
      // Encontrada: 0,25 s afinado. Solo cuenta el tiempo cantando, no los silencios.
      if (trial.find === null && trial.held >= 0.25) trial.find = Math.max(0, trial.voiced - trial.held);
    } else {
      trial.outSince ||= now;
      if (now - trial.outSince > 250) trial.held = Math.max(0, trial.held - dt * 1.5);   // perdona resbalones cortos
      if (!trial.held) trial.cents = [];
    }
    meter(c);
    if (off <= tol()) hint('Ahí está, mantenla');
    else if (off < 100) hint('Casi: ' + dir.toLowerCase() + ' un poquito');
    else if (Math.abs(off - 1200) < 100) hint('Es la misma nota, pero una octava ' + (c < 0 ? 'abajo' : 'arriba'));
    else { const st = Math.round(off / 100); hint(dir + ' ' + st + (st === 1 ? ' semitono' : ' semitonos')); }
  }
  keys.get(target.m)?.style.setProperty('--p', Math.min(100, trial.held / need * 100) + '%');
  if (trial.held >= need) hit(need);
}

function hit(need) {
  if (run.mode === 'libre') { trial.held = need; return; }
  if (run.song) return stepDone(true);
  trial.done = true;
  const avg = mean(trial.cents), r = {
    m: target.m, ok: true,
    attack: median(trial.attack),
    err: mean(trial.cents.map(Math.abs)),
    sd: Math.sqrt(mean(trial.cents.map(c => (c - avg) ** 2))),
    find: trial.find ?? 0,
  };
  run.results.push(r);
  const old = cfg.notes[r.m];
  cfg.notes[r.m] = { n: (old?.n || 0) + 1, find: old ? old.find * 0.7 + r.find * 0.3 : r.find };
  save();
  hint(r.err < 10 ? '¡Clavada!' : '¡Eso es!', true);
  drawDots();
  hitTimer = setTimeout(next, 650);
}

function finish() {
  const all = run.results, ok = all.filter(r => r.ok), mode = run.mode;
  run = null;
  setTarget(null);
  trail.length = goals.length = 0;
  meter(null);
  face(false, 0);
  syncButtons();
  if (!ok.length) { showPanel('<div class="card"><h2>Ronda terminada</h2><p>Saltaste todas las notas. Prueba con la exigencia en Fácil o mide tu voz en Ajustes.</p></div>'); return say('', 'Fin', ''); }
  const err = mean(ok.map(r => r.err)), sd = mean(ok.map(r => r.sd)), find = mean(ok.map(r => r.find));
  const near = ok.filter(r => Math.abs(r.attack) < 300).map(r => r.attack), lean = near.length >= 3 ? mean(near) : 0;
  const before = cfg.rounds.filter(r => r.mode === mode).slice(-5);
  cfg.rounds.push({ at: Date.now(), mode, err, sd, find, ok: ok.length, total: all.length });
  cfg.rounds = cfg.rounds.slice(-200);
  save();
  syncButtons();
  const tip = lean < -25 ? 'Sueles entrar por debajo de la nota. Imagínala un instante antes de cantarla, en vez de buscarla desde abajo.'
    : lean > 25 ? 'Sueles entrar por encima de la nota. Empieza más suave, con menos aire de golpe.'
    : sd > 14 ? 'Encuentras bien las notas, pero el tono se mueve. El ejercicio Sostener te va a ayudar.'
    : find > 2.5 ? 'Llegas a la nota, pero tardas. Escúchala entera antes de empezar a cantar.'
    : 'Buena entrada y tono firme. Puedes subir la exigencia en Ajustes.';
  const trend = before.length >= 2 ? (() => { const d = mean(before.map(r => r.find)) - find; return Math.abs(d) < 0.2 ? ' Vas parejo con tus rondas anteriores.' : d > 0 ? ' Encontraste las notas ' + num(d, 1) + ' s más rápido que en tus últimas rondas.' : ' Tardaste ' + num(-d, 1) + ' s más que en tus últimas rondas.'; })() : '';
  say('', ok.length + ' de ' + all.length, 'Ronda terminada');
  showPanel('<div class="card"><div class="figs">' + fig(num(err) + ' cents', 'desvío medio al sostener') + fig('±' + num(sd) + ' cents', 'cuánto se mueve tu tono') + fig(num(find, 1) + ' s', 'en encontrar cada nota') + '</div><p>' + tip + trend + '</p></div>');
}
const fig = (v, l) => '<div><b>' + v + '</b><span>' + l + '</span></div>';

// ───────── Medir el rango ─────────
async function startMeasure() {
  $('settings').close();
  if (run) stop();
  try { await openMic(); } catch (e) { return micError(e); }
  cal = { step: 'low', low: null, high: null, ref: null, held: 0 };
  trail.length = goals.length = 0;
  showPanel('');
  say('Medir mi voz · 1 de 2', '…', 'Canta una “a” y baja hasta tu nota más grave sin forzar. Mantenla un segundo.');
  syncButtons();
}
function calibrate(m, dt) {
  if (m === null) { cal.ref = null; cal.held = 0; return; }
  if (cal.ref === null || Math.abs(m - cal.ref) > 0.6) { cal.ref = m; cal.held = 0; return; }
  cal.held += dt;
  if (cal.held < 0.7) return;
  const n = Math.round(m), old = cal[cal.step];
  if (old === null || (cal.step === 'low' ? n < old : n > old)) { cal[cal.step] = n; $('note').textContent = name(n); paintGoal(); syncButtons(); }
}
function measureNext() {
  if (cal.step === 'low') {
    cal.step = 'high'; cal.ref = null; cal.held = 0;
    say('Medir mi voz · 2 de 2', '…', 'Ahora sube hasta tu nota más aguda sin forzar ni gritar. Mantenla un segundo.');
    paintGoal();
    return syncButtons();
  }
  if (cal.high - cal.low < 9) return hint('Solo veo ' + (cal.high - cal.low) + ' semitonos. Intenta subir un poco más.', true);
  // Un margen para practicar cómodo, lejos de los extremos.
  const room = cal.high - cal.low >= 14;
  const measured = name(cal.low) + ' a ' + name(cal.high);
  cfg.low = cal.low + (room ? 1 : 0); cfg.high = cal.high - (room ? 2 : 0); cfg.voice = ''; cfg.ready = true;
  root = null;
  save();
  stop();
  buildPiano();
  showPanel('<div class="card"><h2>Tu voz llega de ' + measured + '</h2><p>Vas a practicar entre ' + name(cfg.low) + ' y ' + name(cfg.high) + ', donde puedes cantar sin esfuerzo. Vuelve a medirla cuando tengas la voz caliente.</p></div>');
}

// ───────── Canción: la acapella avanza con cada acierto ─────────
// run.song = { rec, audio, shift, range, phrase, steps, step, phase, head, skipped }
// Un "paso" es una nota que hay que cantar; las muy breves suenan solas salvo que se pidan todas.
const ONSET = 0.06;   // la sílaba empieza un poco antes que su tono
let songs = [], clip = null, importing = '';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// Suena un tramo de la grabación. withPiano agrega las notas tocadas en el piano.
function playClip(from, to, voiceOn = true, withPiano = false) {
  stopClip();
  const { audio, rec, shift } = run.song, t = ctx.currentTime + 0.02, out = ctx.createGain(), src = ctx.createBufferSource(), len = Math.max(0.05, to - from);
  const level = voiceOn ? Math.min(6, 0.8 / rec.peak) * (withPiano ? 0.8 : 1) : 0;
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(level, t + 0.015);
  src.buffer = audio;
  src.connect(out).connect(ctx.destination);
  src.start(t, from);
  const nodes = [src];
  if (withPiano) for (const n of rec.notes) if (n.a >= from && n.a < to) {
    const p = ctx.createBufferSource(), pg = ctx.createGain(), at = t + n.a - from, end = at + Math.max(0.18, n.b - n.a);
    p.buffer = pianoSample(n.m + shift);
    pg.gain.setValueAtTime(voiceOn ? 0.45 : 0.9, at);
    pg.gain.setTargetAtTime(0, end, 0.05);
    p.connect(pg).connect(master);
    p.start(at); p.stop(end + 0.4);
    nodes.push(p);
  }
  clip = { nodes, out, t, from, to };
  if (!cfg.phones) mutedUntil = performance.now() + len * 1000 + 200;
}
function stopClip() {
  if (!clip) return;
  const t = ctx.currentTime;
  clip.out.gain.cancelScheduledValues(t);
  clip.out.gain.setTargetAtTime(0, t, 0.012);
  for (const n of clip.nodes) { try { n.stop(t + 0.07); } catch {} }
  clip = null;
}
const clipHead = () => clip.from + Math.max(0, ctx.currentTime - clip.t);

// Octavas que hay que mover la melodía para que te quede lo más cómoda posible.
function shiftFor(rec) {
  const cost = k => rec.notes.reduce((s, n) => s + (n.b - n.a) * (Math.max(0, cfg.low - n.m - k) + Math.max(0, n.m + k - cfg.high)), 0);
  return [0, -12, 12, -24, 24].reduce((best, k) => cost(k) < cost(best) - 0.01 ? k : best, 0);
}
// Notas que no alcanzas ni así (con un semitono de gracia). Si aceptas otra octava, todas te sirven.
const isOut = (n, shift) => !cfg.octave && (n.m + shift < cfg.low - 1 || n.m + shift > cfg.high + 1);

async function startSong() {
  const rec = songs.find(s => s.id === cfg.song) || songs[0];
  if (!rec) return idle();
  say('', 'Un momento…', 'Preparando ' + rec.name);
  let audio;
  try { audio = await Library.audio(rec, ctx); } catch { return showPanel('<div class="card"><h2>No pude abrir el audio de esta canción</h2><p>Quítala de la lista y vuelve a cargarla.</p></div>'); }
  if (cfg.mode !== 'cancion' || run) return;
  const shift = shiftFor(rec), ms = rec.notes.map(n => n.m + shift);
  for (const m of new Set(ms)) { pianoSample(m); await new Promise(r => setTimeout(r)); }
  run = { mode: 'cancion', queue: [], results: [], i: 0, song: { rec, audio, shift, range: [Math.min(...ms), Math.max(...ms)], phrase: 0, steps: [], step: 0, head: 0 } };
  trail.length = goals.length = 0;
  buildPiano();
  syncButtons();
  const first = rec.phrases.findIndex((_, i) => !rec.done[i]);
  startPhrase(first < 0 ? 0 : first);
}

function startPhrase(i, forceDemo) {
  const s = run.song, { notes, phrases } = s.rec, p = phrases[i], list = notes.slice(p.from, p.to);
  s.phrase = i; s.step = 0; s.aim = -1; s.skipped = 0;
  s.start = Math.max(0, list[0].a - 0.3, i ? notes[p.from - 1].b : 0);
  s.end = Math.min(s.audio.duration, list[list.length - 1].b + 0.3, p.to < notes.length ? Math.max(list[list.length - 1].b, notes[p.to].a - ONSET) : Infinity);
  const can = cfg.reach ? list : list.filter(n => !isOut(n, s.shift)), main = cfg.detail ? can : can.filter(n => n.b - n.a >= 0.16);
  s.steps = [];
  for (const n of main.length ? main : can) {
    const last = s.steps[s.steps.length - 1];
    if (last && last.m === n.m && n.a - last.b < 0.25) last.b = n.b; else s.steps.push({ ...n });
  }
  // Si la frase parte con notas que no alcanzas, suenan solas y tú entras después.
  s.lead = !s.steps.length || list.some(n => n.a < s.steps[0].a && !can.includes(n));
  drawDots();
  if (cfg.demo || forceDemo) {
    s.phase = 'demo';
    setTarget(null);
    say('Frase ' + (i + 1) + ' de ' + phrases.length, 'Escucha', 'Después la cantas tú' + (s.shift ? ', ' + (Math.abs(s.shift) > 12 ? 'dos octavas' : 'una octava') + ' más ' + (s.shift > 0 ? 'aguda' : 'grave') + ' para tu voz.' : '.'));
    playClip(s.start, s.end, cfg.guide !== 'piano', cfg.guide !== 'voice');
  } else { stopClip(); beginSinging(); }
}
function beginSinging() {
  const s = run.song, first = s.steps[0];
  if (!s.lead) return waitStep(0);
  s.phase = 'flow'; s.step = -1;
  setTarget(null);
  say('Frase ' + (s.phrase + 1) + ' de ' + s.rec.phrases.length, 'Escucha', first ? 'Esta parte no está en tu rango. Entras en ' + name(first.m + s.shift) + '.' : 'Esta frase no está en tu rango: suena sola.');
  playClip(s.start, first && !cfg.phones ? Math.max(s.start, first.a - ONSET) : s.end);
}
// Queda esperando que cantes el paso k.
function waitStep(k) {
  const s = run.song;
  s.phase = 'sing'; s.step = k; s.head = s.steps[k].a;
  for (const n of s.steps.slice(k)) { n.ok = undefined; n.got = 0; }
  aimStep(k);
  hint('Tu turno: cántala', true);
}
function aimStep(k, flowing) {
  const s = run.song, n = s.steps[k], len = n.b - n.a;
  s.aim = k;
  setTarget({ m: n.m + s.shift, hold: Math.min(0.35, Math.max(0.12, len * 0.5)), loose: len < 0.3, dur: 0.7,
    label: 'Frase ' + (s.phrase + 1) + ' de ' + s.rec.phrases.length + ' · nota ' + (k + 1) + ' de ' + s.steps.length }, flowing);
}
// Acertaste (o saltaste) el paso actual: la voz original suena hasta la siguiente nota.
function stepDone(ok) {
  const s = run.song, k = s.step, next = s.steps[k + 1];
  trial.done = true;
  s.steps[k].ok = ok;
  if (!ok) s.skipped++;
  s.phase = 'flow';
  hint(ok ? '¡Eso es!' : 'La saltamos', true);
  playClip(k || s.lead ? s.steps[k].a - ONSET : s.start, next && !cfg.phones ? next.a - ONSET : s.end);
}
function songTick(dt) {
  const s = run.song;
  if (!clip) return;
  const head = s.head = clipHead(), over = head >= clip.to;
  if (s.phase === 'demo') {
    const n = s.rec.notes.find(x => head >= x.a && head < x.b), m = n ? n.m + s.shift : null;
    for (const [k, el] of keys) el.classList.toggle('goal', k === m);
    if (n && $('note').textContent !== name(m)) $('note').textContent = name(m);
    if (over) { stopClip(); beginSinging(); }
    return;
  }
  if (!cfg.phones) {
    if (over) { stopClip(); s.steps[s.step + 1] ? waitStep(s.step + 1) : phraseDone(); }
    return;
  }
  // Con audífonos el micrófono sigue abierto. Cada nota tiene su propia ventana, algo más ancha que ella,
  // porque detectar el tono toma una décima: si vas a tiempo, la canción no se detiene.
  for (let k = s.step + 1; k < s.steps.length && s.steps[k].a - 0.15 <= head; k++) {
    const n = s.steps[k];
    if (n.ok || voice.m === null || head > late(n)) continue;
    if (Math.abs(centsTo(voice.m, n.m + s.shift)) <= Math.max(cfg.tol, n.b - n.a < 0.3 ? 45 : 0)) n.got = (n.got || 0) + dt;
    if (n.got >= 0.06) { n.ok = true; hint('¡Sigue así!', true); }
  }
  while (s.steps[s.step + 1]?.ok) s.step++;
  const missed = s.steps[s.step + 1];
  if (missed && (head > late(missed) || over)) { stopClip(); return waitStep(s.step + 1); }
  if (over) { stopClip(); return phraseDone(); }
  const aim = s.steps.findLastIndex(n => n.a - 0.15 <= head);
  if (aim > s.aim) aimStep(aim, true);
}
const late = n => n.a + Math.max(0.38, Math.min(0.5, (n.b - n.a) * 0.7));
function phraseDone() {
  const s = run.song, i = s.phrase;
  if (!s.rec.done[i] || s.rec.done[i] === 'auto' || (s.steps.length && !s.skipped)) s.rec.done[i] = !s.steps.length ? 'auto' : s.skipped ? 'skip' : 'ok';
  Library.save(s.rec).catch(() => {});
  if (i + 1 < s.rec.phrases.length) return startPhrase(i + 1);
  const { name: title, phrases, done } = s.rec, count = v => phrases.filter((_, k) => done[k] === v).length, good = count('ok'), auto = count('auto'), all = good + auto === phrases.length;
  stop();
  say('', good + ' de ' + (phrases.length - auto), 'frases cantadas completas');
  showPanel('<div class="card"><h2>Llegaste al final de ' + esc(title) + '</h2><p>' + (all ? (auto ? 'Cantaste completas todas las frases que están en tu rango.' : 'Cantaste todas las frases sin saltar notas.') + ' Prueba subiendo la exigencia o cantando todas las notas, también las breves.' : 'Las frases en rosa tienen notas que saltaste. Toca Cantar y elígelas abajo para repetirlas.') + '</p></div>');
}
function drawPhrases() {
  const s = run.song;
  $('dots').innerHTML = s.rec.phrases.map((_, i) => '<button tabindex="-1" data-phrase="' + i + '" aria-label="Frase ' + (i + 1) + '" title="Frase ' + (i + 1) + '" class="' + (s.rec.done[i] || '') + (i === s.phrase ? ' now' : '') + '"></button>').join('');
}
$('dots').addEventListener('click', e => { const i = e.target.dataset.phrase; if (i !== undefined && run?.song) startPhrase(+i); });
$('phrase').addEventListener('click', () => run?.song && startPhrase(run.song.phrase, true));

// Las notas caen hacia su tecla; la canción solo baja cuando aciertas.
function drawSong(W, H) {
  const s = run.song, base = H - 16, px = Math.max(80, H / 3.2), y = t => base - (t - s.head) * px, half = Math.max(7, W / whites * 0.3);
  for (let m = viewLow; m <= viewHigh; m++) { g.fillStyle = isBlack(m) ? '#2a211b' : '#3a2f28'; g.fillRect(Math.round(xOf(m) * W), 0, 1, H); }
  if (target) { g.fillStyle = '#ff9a3c1f'; g.fillRect(xOf(target.m) * W - half, 0, half * 2, H); }
  const p = s.rec.phrases[s.phrase];
  g.font = '600 13px ui-rounded, "Avenir Next", sans-serif'; g.textAlign = 'center';
  s.rec.notes.forEach((n, i) => {
    const top = y(n.b) + 2, bottom = y(n.a);
    if (bottom < 0 || top > H) return;
    const x = xOf(n.m + s.shift) * W, here = i >= p.from && i < p.to, step = here && s.steps.find(q => q.m === n.m && n.a >= q.a && n.b <= q.b + 1e-6);
    g.globalAlpha = !here ? 0.28 : step ? 1 : 0.5;
    g.fillStyle = step && step.ok ? '#2fd6c3' : step && step.ok === false ? '#ff5f7e' : isOut(n, s.shift) ? '#9b8cff' : '#ff9a3c';
    g.beginPath(); g.roundRect(x - half, top, half * 2, Math.max(6, bottom - top), 5); g.fill();
    if (here && bottom - top > 22 && half > 13) { g.fillStyle = '#241003'; g.fillText(NAMES[cfg.names][(n.m % 12 + 12) % 12], x, bottom - 7); }
  });
  g.globalAlpha = 1;
  g.fillStyle = '#b3a397'; g.fillRect(0, base, W, 1);
  drawVoice(W, base);
}

// Lista de canciones
function songPanel() {
  if (run || cal || cfg.mode !== 'cancion' || !cfg.ready) return;
  if (importing) return showPanel('<div class="card"><h2>Convirtiendo la voz en notas</h2><p role="status">' + esc(importing) + '</p></div>');
  if (!songs.some(s => s.id === cfg.song)) cfg.song = songs[0]?.id || '';
  if (!songs.length) return showPanel('<div class="card"><h2>Canta tus canciones favoritas</h2><p>Carga una acapella (solo la voz, sin música) o arrástrala hasta aquí. La convierto en notas de piano para que la cantes frase por frase. El archivo se queda en tu equipo.</p></div>');
  const check = (k, text) => '<label class="check"><input type="checkbox" data-opt="' + k + '"' + (cfg[k] ? ' checked' : '') + '> ' + text + '</label>';
  const pick = (k, text, opts) => '<label>' + text + '<select data-opt="' + k + '">' + opts.map(([v, l]) => '<option value="' + v + '"' + (String(cfg[k]) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>';
  showPanel('<div class="card"><div class="songs">' + songs.map(s => {
    const ms = s.notes.map(n => n.m), ok = Object.values(s.done).filter(d => d === 'ok').length, k = shiftFor(s), far = s.notes.filter(n => isOut(n, k)).length;
    return '<div class="song' + (s.id === cfg.song ? ' on' : '') + '"><button class="pick" data-song="' + s.id + '" aria-pressed="' + (s.id === cfg.song) + '"><b>' + esc(s.name) + '</b><small>' + s.phrases.length + ' frases · de ' + name(Math.min(...ms)) + ' a ' + name(Math.max(...ms)) + (ok ? ' · ' + ok + (ok === 1 ? ' lograda' : ' logradas') : '') + (far ? ' · ' + far + (far === 1 ? ' nota' : ' notas') + ' fuera de tu rango' : '') + '</small></button><button class="del" data-del="' + s.id + '" aria-label="Quitar ' + esc(s.name) + '">Quitar</button></div>';
  }).join('') + '</div><div class="row"><button id="load">Cargar otra acapella</button></div><div class="opts">'
    + pick('guide', 'Al escuchar la frase', [['both', 'Voz y piano'], ['voice', 'Solo la voz'], ['piano', 'Solo el piano']])
    + pick('detail', 'Notas que debo cantar', [['false', 'Las principales'], ['true', 'Todas, también las breves']])
    + pick('reach', 'Notas fuera de mi rango', [['false', 'Suenan solas'], ['true', 'Quiero intentarlas']])
    + check('phones', 'Uso audífonos (la canción sigue sin pausas)') + check('demo', 'Escuchar cada frase antes') + '</div></div>');
}
async function importSong(file) {
  if (importing || !file) return;
  if (run || cal) stop();
  cfg.mode = 'cancion'; cfg.ready = true;
  importing = 'Leyendo el audio…';
  idle(); syncButtons();
  let problem = '';
  try {
    await initAudio();
    const rec = await Library.add(file, ctx, text => { importing = text; songPanel(); });
    cfg.song = rec.id;
    songs = await Library.list();
  } catch (e) { problem = e.message; }
  importing = '';
  save();
  if (run || cal) return;
  idle(); syncButtons();
  if (problem) hint(problem, true);
}
$('file').addEventListener('change', e => { importSong(e.target.files[0]); e.target.value = ''; });
$('panel').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'load') $('file').click();
  else if (b.dataset.song) { cfg.song = b.dataset.song; save(); songPanel(); }
  else if (b.dataset.del) {
    const s = songs.find(x => x.id === b.dataset.del);
    if (!confirm('¿Quitar “' + s.name + '” de CapyCanto? Tu archivo original no se borra.')) return;
    await Library.remove(s.id); songs = await Library.list(); idle(); syncButtons();
  }
});
$('panel').addEventListener('change', e => { const k = e.target.dataset.opt; if (k) { cfg[k] = e.target.type === 'checkbox' ? e.target.checked : k === 'detail' || k === 'reach' ? e.target.value === 'true' : e.target.value; save(); } });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); importSong(e.dataTransfer.files[0]); });

// ───────── Interfaz ─────────
function say(label, note, text) { $('label').textContent = label; $('note').textContent = note; hint(text, true); }
function hint(text, force) {
  const now = performance.now();
  if (!force && (text === $('hint').textContent || now - lastHint < 220)) return;
  $('hint').textContent = text; lastHint = now;
}
function meter(c) {
  const n = $('needle');
  n.style.opacity = c === null ? 0 : 1;
  $('cents').textContent = c === null ? '' : Math.abs(c) > 999 ? '' : (Math.round(c) > 0 ? '+' : Math.round(c) < 0 ? '−' : '') + Math.abs(Math.round(c)) + ' cents';
  if (c === null) return;
  n.style.left = 50 + Math.max(-49, Math.min(49, c / 2)) + '%';
  n.classList.toggle('in', Math.abs(c) <= tol());
}
function face(happy, open) {
  document.body.classList.toggle('happy', happy);
  document.body.classList.toggle('singing', open > 0);
  $('mouth').style.transform = 'scale(' + (0.7 + open * 0.4) + ',' + (0.35 + open * 0.75) + ')';
}
function paintGoal() {
  const m = cal ? cal[cal.step] : target?.m;
  for (const [k, el] of keys) { el.classList.toggle('goal', k === m); el.style.removeProperty('--p'); }
}
function drawDots() {
  if (run?.song) return drawPhrases();
  const q = run && run.mode !== 'libre' ? run.queue : [];
  $('dots').innerHTML = q.map((_, i) => '<i class="' + (run.results[i] ? (run.results[i].ok ? 'ok' : 'skip') : i === run.i ? 'now' : '') + '"></i>').join('');
}
function showPanel(html) { $('panel').innerHTML = html; }
function syncButtons() {
  document.body.classList.toggle('busy', !!(run || cal));   // el aviso de versión nueva no interrumpe
  const exercise = run && run.mode !== 'libre', singing = cfg.mode === 'cancion' && !cal;
  $('phrase').hidden = !run?.song;
  $('repeat').disabled = !run; $('skip').disabled = !exercise;
  $('go').textContent = cal ? 'Esta es mi nota' : run ? 'Terminar' : !cfg.ready ? 'Medir mi voz' : singing ? (songs.length ? 'Cantar' : 'Cargar acapella') : cfg.rounds.length ? 'Otra ronda' : 'Empezar';
  $('go').disabled = (!!cal && cal[cal.step] === null) || (!run && singing && !!importing);
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === cfg.mode);
  const tab = $('modes').querySelector('[aria-pressed=true]');
  if (tab) $('modes').scrollLeft = tab.offsetLeft - $('modes').offsetLeft - 60;
  if (!run) drawDots();
}
function idle() {
  meter(null);
  if (!cfg.ready) {
    say('', 'Hola', 'Escucha una nota, cántala y te digo si subes o bajas.');
    return showPanel('<div class="card"><h2>Primero, conozcamos tu voz</h2><p>Canta tu nota cómoda más grave y la más aguda para que el piano te pida solo notas que puedes alcanzar. Toma medio minuto. El audio se analiza en tu equipo y no se guarda.</p><div class="row"><button id="pick">Prefiero elegir mi rango</button></div></div>');
  }
  const [title, about] = MODES[cfg.mode];
  say('', title, about);
  showPanel('');
  if (cfg.mode === 'cancion') songPanel();
}
$('panel').addEventListener('click', e => { if (e.target.id === 'pick') { cfg.ready = true; save(); idle(); syncButtons(); openSettings(); } });

$('modes').innerHTML = Object.entries(MODES).map(([k, v]) => '<button data-mode="' + k + '">' + v[0] + '</button>').join('');
$('modes').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  cfg.mode = b.dataset.mode; root = null; save();
  stop();
  syncButtons();
});
const go = () => cal ? (cal[cal.step] !== null && measureNext()) : run ? stop() : cfg.ready && cfg.mode === 'cancion' && !songs.length ? $('file').click() : cfg.ready ? start() : startMeasure();
$('go').addEventListener('click', go);
$('repeat').addEventListener('click', repeat);
$('skip').addEventListener('click', skip);
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space' && e.target.closest?.('button, select, input')) return;   // quien navega con teclado activa lo enfocado
  if (e.code === 'Space') { e.preventDefault(); run ? repeat() : go(); }
  else if (e.code === 'ArrowRight' && run) skip();
  else if (e.code === 'ArrowLeft' && run?.song) startPhrase(run.song.phrase, true);
  else if (e.code === 'Escape' && (run || cal)) stop();
});

// Tras un clic con el mouse el botón suelta el foco, para que la barra espaciadora siga repitiendo la nota.
addEventListener('click', e => { if (e.detail) e.target.closest?.('button')?.blur(); });

// ───────── Actualizaciones ─────────
// Las busca y comprueba la app de escritorio; la página solo muestra el resultado y pide aplicarlas.
// Si se abre sin la app (por ejemplo, desde el código), /app/estado no existe y todo esto queda oculto.
let desk = null, postponed = '';
async function desktop(action) {
  try {
    const r = await fetch('/app/' + (action || 'estado'), action ? { method: 'POST' } : {});
    if (!r.ok) return false;
    desk = await r.json();
  } catch { return false; }
  paintUpdate();
  return true;
}
function paintUpdate() {
  const stale = desk.version !== VERSION, news = stale ? { version: desk.version } : desk.ready || desk.needsApp;
  $('update').hidden = !news || news.version === postponed;
  if (news) {
    $('update-text').textContent = 'CapyCanto ' + news.version + (stale ? ' ya está activa' : desk.ready ? ' está lista' : ' necesita la app nueva');
    $('update-notes').textContent = stale ? 'Recarga la página para usarla.' : desk.ready ? news.notes : 'Descárgala y reemplaza la que tienes. Tu progreso y tus canciones se conservan.';
    $('update-go').textContent = stale ? 'Recargar' : desk.ready ? 'Actualizar' : 'Ir a la descarga';
  }
  $('updates').hidden = !desk.updates;
  $('auto').checked = desk.auto;
  $('go-back').hidden = !desk.updated;
  $('go-back').textContent = 'Volver a la ' + desk.bundled;
}
$('update-later').addEventListener('click', () => { postponed = (desk.version !== VERSION ? desk : desk.ready || desk.needsApp).version; paintUpdate(); });
$('update-go').addEventListener('click', async () => {
  if (desk.version === VERSION) {
    if (!desk.ready) return void window.open('https://github.com/GbrlOl/capycanto/releases', '_blank', 'noopener');
    await desktop('actualizar');
    if (desk.version === VERSION) { $('update-notes').textContent = desk.problem || 'No pude actualizar. Inténtalo de nuevo.'; return; }
  }
  location.reload();
});
$('auto').addEventListener('change', e => desktop(e.target.checked ? 'auto/si' : 'auto/no'));
$('go-back').addEventListener('click', async () => { await desktop('volver'); location.reload(); });
$('search').addEventListener('click', async () => {
  postponed = '';
  $('search-result').textContent = 'Buscando…';
  await desktop('buscar');
  while (desk?.checking) { await new Promise(r => setTimeout(r, 400)); if (!await desktop()) break; }
  const news = desk?.ready || desk?.needsApp;
  $('search-result').textContent = desk?.problem || (news ? 'Hay una versión nueva: ' + news.version + '. Cierra esta ventana para verla.' : 'Tienes la última versión.');
});
(async () => {
  for (const pause of [0.5, 3, 6, 15]) { await new Promise(r => setTimeout(r, pause * 1000)); if (!await desktop() && !desk) return; }
  setInterval(desktop, 15 * 60 * 1000, '');
})();

// Acerca de
$('version').textContent = 'v' + VERSION + ' · beta';
$('open-about').addEventListener('click', () => { if (run || cal) stop(); $('about').showModal(); });
$('about').addEventListener('click', e => { if (e.target === $('about')) $('about').close(); });

// Ajustes
function openSettings() {
  if (run || cal) stop();
  const opts = (from, to) => { const o = []; for (let m = from; m <= to; m++) o.push(new Option(name(m), m)); return o; };
  $('voice').replaceChildren(new Option('A mi medida', ''), ...VOICES.map(v => new Option(v[0] + ' (' + name(v[1]) + ' a ' + name(v[2]) + ')', v[0])));
  $('low').replaceChildren(...opts(36, 72)); $('high').replaceChildren(...opts(45, 86));
  for (const id of ['voice', 'low', 'high', 'tol', 'hold', 'names', 'volume']) $(id).value = cfg[id];
  $('octave').checked = cfg.octave;
  if (!$('settings').open) $('settings').showModal();
}
$('open-settings').addEventListener('click', openSettings);
$('measure').addEventListener('click', startMeasure);
$('settings').addEventListener('input', async e => {
  const { id, value } = e.target;
  if (id === 'auto') return;
  if (id === 'octave') cfg.octave = e.target.checked;
  else if (id === 'voice') { const v = VOICES.find(x => x[0] === value); cfg.voice = value; if (v) [, cfg.low, cfg.high] = v; }
  else if (id === 'names' || id === 'mic') cfg[id] = value;
  else cfg[id] = +value;
  if (id === 'low' || id === 'high') {
    cfg.voice = '';   // mínimo 9 semitonos, para que quepan la escala y el arpegio
    if (cfg.high - cfg.low < 9) id === 'low' ? cfg.high = cfg.low + 9 : cfg.low = cfg.high - 9;
  }
  if (id === 'volume' && master) master.gain.value = cfg.volume;
  if (id === 'mic') closeMic();
  save();
  if (['voice', 'low', 'high', 'names'].includes(id)) { root = null; buildPiano(); openSettings(); $(id).focus(); }
  setZone();
});
const setZone = () => { $('zone').style.width = tol() + '%'; };

// Progreso
$('open-progress').addEventListener('click', () => {
  if (run || cal) stop();
  const rounds = cfg.rounds.slice(-10), hard = Object.entries(cfg.notes).sort((a, b) => b[1].find - a[1].find).slice(0, 5);
  const bars = rows => { const max = Math.max(...rows.map(r => r[1]), 0.1); return '<div class="bars">' + rows.map(([l, v, t]) => '<div><span>' + l + '</span><i style="width:' + v / max * 100 + '%"></i><em>' + t + '</em></div>').join('') + '</div>'; };
  const total = Object.values(cfg.notes).reduce((s, n) => s + n.n, 0);
  $('progress-body').innerHTML = !total || !rounds.length ? '<p>Termina tu primera ronda y aquí verás cuánto tardas en encontrar cada nota y cuáles te cuestan más.</p>'
    : '<p>' + total + (total === 1 ? ' nota afinada' : ' notas afinadas') + ' en ' + cfg.rounds.length + (cfg.rounds.length === 1 ? ' ronda.' : ' rondas.') + '</p><div><p>Tiempo en encontrar la nota, por ronda</p><p class="note">Menos es mejor. La más reciente va al final.</p></div>'
      + bars(rounds.map(r => { const d = new Date(r.at); return [d.getDate() + '/' + (d.getMonth() + 1), r.find, num(r.find, 1) + ' s']; }))
      + '<p>Las notas que más te cuestan</p>' + bars(hard.map(([m, n]) => [name(+m), n.find, num(n.find, 1) + ' s']));
  $('progress').showModal();
});

// ───────── Dibujo: la estela de la voz sube desde las teclas ─────────
const canvas = $('trail'), g = canvas.getContext('2d');
function draw(now) {
  const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  if (run?.song) return drawSong(W, H);
  const base = H - 16, speed = H / 7000, y = t => base - (now - t) * speed, x = m => xOf(m) * W;
  for (let m = viewLow; m <= viewHigh; m++) {
    g.fillStyle = isBlack(m) ? '#2a211b' : '#3a2f28';
    g.fillRect(Math.round(x(m)), 0, 1, H);
  }
  const t = cfg.tol / 100, span = m => [x(m - t), Math.max(6, x(m + t) - x(m - t))];
  if (target) { const [a, w] = span(target.m); g.fillStyle = '#ff9a3c26'; g.fillRect(a, 0, w, H); }
  g.fillStyle = '#ff9a3c66';
  for (const s of goals) { const [a, w] = span(s.m), bottom = s.end ? y(s.end) : H, top = y(s.start); g.fillRect(a, top, w, bottom - top - 2); }
  g.lineWidth = 5; g.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i];
    if (a.m === null || b.m === null || Math.abs(a.m - b.m) > 3) continue;
    g.strokeStyle = b.ok ? '#2fd6c3' : target || goals.length ? '#ff5f7e' : '#f6efe9';
    g.beginPath(); g.moveTo(x(a.m), y(a.t)); g.lineTo(x(b.m), y(b.t)); g.stroke();
  }
  drawVoice(W, base);
}
// La bolita de la voz y la tecla que está sonando.
function drawVoice(W, base) {
  const on = analyser && voice.m !== null && (run || cal), sung = on ? Math.round(voice.m) : null;
  if (on) {
    const ok = trail[trail.length - 1]?.ok;
    g.fillStyle = ok ? '#2fd6c3' : '#f6efe9';
    g.beginPath(); g.arc(xOf(voice.m) * W, base, 9, 0, 7); g.fill();
  }
  for (const [k, el] of keys) { el.classList.toggle('sung', k === sung); el.classList.toggle('hit', k === sung && k === target?.m); }
}
function frame(now) {
  requestAnimationFrame(frame);
  draw(now);
}
// La escucha va en su propio reloj: no depende de lo rápido que dibuje la pantalla.
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (analyser && (run || cal)) listen(now, dt);
  if (run?.song) songTick(dt);
}, 25);

let width = 0;
const resized = new ResizeObserver(() => { const w = $('piano').clientWidth; if (w !== width) { width = w; buildPiano(); } });
resized.observe($('piano'));
setZone();
buildPiano();
idle();
syncButtons();
requestAnimationFrame(frame);
Library.list().then(l => { songs = l; songPanel(); syncButtons(); }).catch(() => {});
}
