// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md

// CapyCanto — convierte una acapella en notas. Corre en un Web Worker para no congelar la página.
// 1) tono por cuadro (YIN con varios candidatos + camino más barato), 2) notas, 3) frases.
(function (root) {
  'use strict';

  const RATE = 16000, HOP = 160, WIN = 1024;      // un cuadro cada 10 ms
  const F_MIN = 65, F_MAX = 1100;
  const UNVOICED = 0.42, SWITCH = 0.18;           // costo de callar y de pasar de voz a silencio
  const STEP = HOP / RATE;

  // Candidatos de tono de cada cuadro.
  function candidates(x, gate, progress) {
    const tauMax = Math.ceil(RATE / F_MIN), tauMin = Math.floor(RATE / F_MAX), W = WIN - tauMax;
    const n = Math.max(0, Math.floor((x.length - WIN) / HOP)), d = new Float32Array(tauMax + 1);
    const cands = new Array(n), rms = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      const o = f * HOP;
      let e = 0;
      for (let i = 0; i < WIN; i++) e += x[o + i] * x[o + i];
      rms[f] = Math.sqrt(e / WIN);
      cands[f] = [];
      if (progress && f % 500 === 0) progress(f / n);
      if (rms[f] < gate) continue;
      let run = 0;
      d[0] = 1;
      for (let t = 1; t <= tauMax; t++) {
        let s = 0;
        for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + t]; s += v * v; }
        run += s;
        d[t] = run > 0 ? s * t / run : 1;
      }
      for (let t = tauMin; t < tauMax; t++) {
        if (d[t] < 0.5 && d[t] <= d[t - 1] && d[t] < d[t + 1]) {
          const den = d[t - 1] - 2 * d[t] + d[t + 1], sh = den > 0 ? 0.5 * (d[t - 1] - d[t + 1]) / den : 0;
          // Toda onda se repite también al doble de su período. Si uno más corto explica casi igual de bien
          // el sonido, este es solo su eco una octava (o más) abajo.
          const echo = cands[f].some(q => { const k = Math.round(t / q.t); return k > 1 && Math.abs(t / q.t - k) < 0.04 * k && q.d < d[t] + 0.01; });
          cands[f].push({ t, d: d[t], m: 69 + 12 * Math.log2(RATE / (t + sh) / 440), c: Math.max(0, d[t]) + 0.12 * t / tauMax + (echo ? 0.1 : 0) });
        }
      }
      cands[f].sort((a, b) => a.c - b.c);
      cands[f].length = Math.min(cands[f].length, 5);
    }
    return { cands, rms };
  }

  // Elige en cada cuadro el candidato que da la melodía más continua.
  function contour(cands) {
    const back = [], n = cands.length, out = new Float32Array(n).fill(NaN);
    let prev = [{ m: null, cost: 0 }];
    for (let f = 0; f < n; f++) {
      const cur = [{ m: null, c: cands[f].length ? UNVOICED : 0 }, ...cands[f]], links = [], next = [];
      for (const s of cur) {
        let best = Infinity, from = 0;
        for (let j = 0; j < prev.length; j++) {
          const p = prev[j];
          const jump = p.m === null ? (s.m === null ? 0 : SWITCH) : s.m === null ? SWITCH : Math.min(1.2, Math.abs(s.m - p.m) * 0.12);
          if (p.cost + jump < best) { best = p.cost + jump; from = j; }
        }
        next.push({ m: s.m, cost: best + s.c }); links.push(from);
      }
      back.push({ links, ms: cur.map(s => s.m) });
      prev = next;
    }
    let k = 0;
    prev.forEach((p, j) => { if (p.cost < prev[k].cost) k = j; });
    for (let f = n - 1; f >= 0; f--) { const m = back[f].ms[k]; if (m !== null) out[f] = m; k = back[f].links[k]; }
    return out;
  }

  // Desvío general de la grabación respecto de La 440, en semitonos.
  function tuning(pitch) {
    let s = 0, c = 0;
    for (const m of pitch) if (m === m) { s += Math.sin(2 * Math.PI * m); c += Math.cos(2 * Math.PI * m); }
    return Math.atan2(s, c) / (2 * Math.PI);
  }

  // Escala mayor que mejor explica la melodía (su relativa menor usa las mismas notas).
  // Devuelve null si ninguna calza bien: mejor no suponer nada.
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  function findKey(notes) {
    const time = new Array(12).fill(0);
    let all = 0;
    for (const n of notes) { const d = n.b - n.a; time[((n.m % 12) + 12) % 12] += d; all += d; }
    let key = null, best = 0;
    for (let k = 0; k < 12; k++) { const t = MAJOR.reduce((sum, i) => sum + time[(i + k) % 12], 0); if (t > best) { best = t; key = k; } }
    return best / all > 0.8 ? new Set(MAJOR.map(i => (i + key) % 12)) : null;
  }
  const inKey = (key, m) => !key || key.has(((m % 12) + 12) % 12);

  // Los adornos y deslices muy cortos, pegados a otra nota, pasan a ser parte de ella.
  function absorb(notes, key) {
    const list = notes.map(n => ({ ...n }));
    // Un salto de octava brevísimo y pegado a su vecina casi siempre es un error de lectura: vuelve a ella.
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i], near = [list[i - 1], list[i + 1]].find(v => v && v.m === n.m - 12 && Math.max(v.a, n.a) - Math.min(v.b, n.b) <= 3);
      if (near && n.b - n.a < 25) { near.a = Math.min(near.a, n.a); near.b = Math.max(near.b, n.b); list.splice(i, 1); }
    }
    for (;;) {
      let pick = -1, into = null;
      for (let i = 0; i < list.length; i++) {
        const n = list[i], p = list[i - 1], q = list[i + 1], len = n.b - n.a;
        if (len >= (inKey(key, n.m) ? 11 : 17) || (pick >= 0 && len >= list[pick].b - list[pick].a)) continue;
        const L = p && n.a - p.b <= 3 && Math.abs(p.m - n.m) <= 2 ? p : null, R = q && q.a - n.b <= 3 && Math.abs(q.m - n.m) <= 2 ? q : null;
        if (L && R && inKey(key, n.m) && len >= 8 && (n.m - L.m) * (R.m - n.m) > 0) continue;   // nota de paso real
        const to = !L ? R : !R ? L : Math.abs(L.m - n.m) !== Math.abs(R.m - n.m) ? (Math.abs(L.m - n.m) < Math.abs(R.m - n.m) ? L : R) : L.b - L.a >= R.b - R.a ? L : R;
        if (to) { pick = i; into = to; }
      }
      if (pick < 0) return list;
      const n = list[pick];
      into.a = Math.min(into.a, n.a); into.b = Math.max(into.b, n.b);
      list.splice(pick, 1);
    }
  }

  // Redondea la melodía a semitonos. Cambiar de nota cuesta, así el vibrato y los adornos no la parten.
  function segment(pitch, offset, change, key) {
    let lo = Infinity, hi = -Infinity;
    for (const m of pitch) if (m === m) { lo = Math.min(lo, m); hi = Math.max(hi, m); }
    if (lo === Infinity) return [];
    lo = Math.floor(lo) - 1; hi = Math.ceil(hi) + 1;
    const S = hi - lo + 2, REST = S - 1, n = pitch.length, from = new Int16Array(n * S);
    let cost = new Float64Array(S), next = new Float64Array(S);
    const odd = Array.from({ length: S }, (_, i) => i < REST && !inKey(key, i + lo) ? 0.35 : 0);   // fuera de la tonalidad cuesta algo más
    for (let f = 0; f < n; f++) {
      let bi = 0;
      for (let s = 1; s < S; s++) if (cost[s] < cost[bi]) bi = s;
      const m = pitch[f] - offset, silent = m !== m;
      for (let s = 0; s < S; s++) {
        const emit = silent ? (s === REST ? 0 : 1) : s === REST ? 1.6 : Math.min(3, 1.6 * (m - lo - s) ** 2) + odd[s];
        const move = cost[bi] + change, stay = cost[s] <= move;
        from[f * S + s] = stay ? s : bi;
        next[s] = (stay ? cost[s] : move) + emit;
      }
      [cost, next] = [next, cost];
    }
    let s = 0;
    for (let k = 1; k < S; k++) if (cost[k] < cost[s]) s = k;
    const notes = [];
    for (let f = n - 1; f >= 0; f--) {
      if (s !== REST) {
        const last = notes[notes.length - 1];
        if (last && last.m === s + lo && last.a === f + 1) last.a = f;
        else notes.push({ m: s + lo, a: f, b: f + 1 });
      }
      s = from[f * S + s];
    }
    return notes.reverse();
  }

  // Parte una nota repetida cuando la energía cae en medio (otra sílaba en el mismo tono).
  function resplit(notes, rms) {
    const out = [];
    for (const n of notes) {
      let a = n.a;
      for (let f = n.a + 12; f < n.b - 12; f++) {
        const left = Math.max(...rms.subarray(Math.max(a, f - 14), f)), right = Math.max(...rms.subarray(f + 1, Math.min(n.b, f + 15)));
        if (rms[f] < 0.35 * Math.min(left, right) && rms[f] <= rms[f - 1] && rms[f] <= rms[f + 1]) { out.push({ ...n, a, b: f }); a = f; f += 12; }
      }
      out.push({ ...n, a });
    }
    return out;
  }

  function transcribe(x, progress) {
    let peak = 0;
    const total = x.length;
    for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(x[i]));
    if (peak < 1e-4) return { notes: [], phrases: [], offset: 0 };
    const { cands, rms } = candidates(x, peak * 0.012, progress);
    const pitch = contour(cands), offset = tuning(pitch);
    const voiced = [...rms].filter((_, f) => pitch[f] === pitch[f]).sort((a, b) => a - b);
    const loud = voiced[Math.floor(voiced.length * 0.9)] || 0;

    const key = findKey(segment(pitch, offset, 6, null));
    let notes = absorb(resplit(segment(pitch, offset, 6, key), rms), key);
    const level = n => { let s = 0; for (let f = n.a; f < n.b; f++) s += rms[f]; return s / (n.b - n.a); };
    notes = notes.filter(n => n.b - n.a >= 8 && level(n) > loud * 0.1);   // fuera roces y colas de eco
    // Une la misma nota cortada por un hueco mínimo sin caída de energía.
    const joined = [];
    for (const n of notes) {
      const p = joined[joined.length - 1];
      if (p && p.m === n.m && n.a - p.b > 0 && n.a - p.b <= 4) p.b = n.b; else joined.push({ ...n });
    }
    const t = f => (f * HOP + WIN / 2) / RATE;
    notes = joined.map(n => ({ m: n.m, a: t(n.a), b: t(n.b) }));
    return { notes, phrases: phrase(notes), offset, pitch, rms, step: STEP, shift: WIN / 2 / RATE };
  }

  // Frases: donde quien canta respira. Las muy largas se parten por su pausa más grande.
  function phrase(notes) {
    const groups = [];
    for (const n of notes) {
      const g = groups[groups.length - 1];
      if (g && n.a - g[g.length - 1].b < 0.32) g.push(n); else groups.push([n]);
    }
    // Una nota suelta se suma a la frase vecina si la pausa es corta.
    for (let i = 1; i < groups.length; i++) {
      const p = groups[i - 1], g = groups[i];
      if (Math.min(p.length, g.length) <= 2 && p.length + g.length <= 10 && g[0].a - p[p.length - 1].b < 0.9) { p.push(...g); groups.splice(i--, 1); }
    }
    const split = g => {
      if (g.length < 4 || (g.length <= 10 && g[g.length - 1].b - g[0].a <= 6)) return [g];
      let k = 2, best = -1;
      for (let i = 2; i <= g.length - 2; i++) {
        const s = g[i].a - g[i - 1].b + 0.25 * (g[i - 1].b - g[i - 1].a) - 0.02 * Math.abs(i - g.length / 2);
        if (s > best) { best = s; k = i; }
      }
      return [...split(g.slice(0, k)), ...split(g.slice(k))];
    };
    let i = 0;
    return groups.flatMap(split).map(g => { const p = { from: i, to: i + g.length }; i = p.to; return p; });
  }

  root.Transcribe = { transcribe, RATE };

  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = e => {
      const { notes, phrases, offset } = transcribe(e.data, p => root.postMessage({ progress: p }));
      root.postMessage({ done: { notes, phrases, offset } });
    };
  }
})(typeof self !== 'undefined' ? self : this);
