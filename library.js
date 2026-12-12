// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md

// CapyCanto — canciones cargadas por la persona. Se guardan en este navegador (IndexedDB), nunca se suben.
(function () {
  'use strict';

  const decoded = new Map();   // audio listo para sonar, por canción
  let opening;

  function db() {
    return opening ||= new Promise((ok, fail) => {
      const r = indexedDB.open('capycanto', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { opening = null; fail(r.error); };
    });
  }
  async function store(mode, act) {
    const base = await db();
    return new Promise((ok, fail) => {
      const tx = base.transaction('songs', mode), req = act(tx.objectStore('songs'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  }

  const list = async () => (await store('readonly', s => s.getAll())).sort((a, b) => b.added - a.added);
  const save = song => store('readwrite', s => s.put(song));
  const remove = id => { decoded.delete(id); return store('readwrite', s => s.delete(id)); };

  async function audio(song, ctx) {
    if (!decoded.has(song.id)) {
      decoded.clear();   // una canción puede ocupar 100 MB: solo se mantiene la actual
      decoded.set(song.id, await ctx.decodeAudioData(await song.file.arrayBuffer()));
    }
    return decoded.get(song.id);
  }

  async function add(file, ctx, report) {
    report('Leyendo el audio…');
    if (file.size > 600e6) throw new Error('El archivo pesa más de 600 MB. Prueba con una versión en MP3 o M4A.');
    let buffer;
    try { buffer = await ctx.decodeAudioData(await file.arrayBuffer()); }
    catch { throw new Error('No pude abrir ese archivo. Prueba con WAV, MP3, M4A o FLAC.'); }

    if (buffer.duration > 900) throw new Error('La canción dura más de 15 minutos. Córtala y vuelve a intentarlo.');

    const off = new OfflineAudioContext(1, Math.ceil(buffer.duration * 16000), 16000), src = off.createBufferSource();
    src.buffer = buffer;
    src.connect(off.destination);
    src.start();
    const mono = (await off.startRendering()).getChannelData(0);
    let peak = 1e-4;   // del audio original, para ajustar el volumen sin saturar
    for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }

    const found = await new Promise((ok, fail) => {
      const w = new Worker('transcribe.js');
      w.onmessage = e => { if (e.data.done) { w.terminate(); ok(e.data.done); } else report('Buscando las notas… ' + Math.round(e.data.progress * 100) + ' %'); };
      w.onerror = () => { w.terminate(); fail(new Error('Falló el análisis de la canción.')); };
      w.postMessage(mono, [mono.buffer]);
    });
    if (found.notes.length < 4) throw new Error('No encontré una voz clara. Tiene que ser una acapella: solo la voz, sin música.');

    const song = { id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), file, added: Date.now(), duration: buffer.duration, peak, notes: found.notes, phrases: found.phrases, done: {} };
    navigator.storage?.persist?.().catch(() => {});   // pide al navegador no borrar las canciones para liberar espacio
    try { await save(song); } catch { throw new Error('No hay espacio en el navegador para guardar esta canción.'); }
    decoded.clear();
    decoded.set(song.id, buffer);
    return song;
  }

  window.Library = { list, add, save, remove, audio };
})();
