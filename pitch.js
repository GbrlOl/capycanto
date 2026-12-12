// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md

// CapyCanto — detección de tono y utilidades de notas.
// Algoritmo YIN (de Cheveigné y Kawahara, 2002): busca el período que mejor repite la onda.
(function (root) {
  'use strict';

  const F_MIN = 60, F_MAX = 1200;   // de Si1 a Re6: cubre cualquier voz cantada
  const THRESHOLD = 0.15;           // cuánto "error" de repetición se acepta
  let diff = new Float32Array(0);

  // Devuelve { freq, clarity, rms } o { freq: 0, ... } si no hay una nota clara.
  function detect(buf, rate, gate = 0.003) {
    const tauMax = Math.ceil(rate / F_MIN), tauMin = Math.floor(rate / F_MAX);
    const W = buf.length - tauMax;
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const none = { freq: 0, clarity: 0, rms };
    if (rms < gate || W < tauMax) return none;

    if (diff.length !== tauMax + 1) diff = new Float32Array(tauMax + 1);
    diff[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; d += x * x; }
      running += d;
      diff[tau] = running > 0 ? d * tau / running : 1;
    }

    // Primer valle por debajo del umbral: evita elegir el doble del período (octava abajo).
    let best = -1;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (diff[tau] < THRESHOLD) {
        while (tau + 1 < tauMax && diff[tau + 1] < diff[tau]) tau++;
        best = tau;
        break;
      }
    }
    if (best < 1) return none;

    const a = diff[best - 1], b = diff[best], c = diff[best + 1], den = a - 2 * b + c;
    const shift = den > 0 ? 0.5 * (a - c) / den : 0;
    return { freq: rate / (best + shift), clarity: 1 - b, rms };
  }

  const freqToMidi = f => 69 + 12 * Math.log2(f / 440);
  const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);
  const median = list => { const s = [...list].sort((x, y) => x - y); return s[s.length >> 1]; };

  root.Pitch = { detect, freqToMidi, midiToFreq, median };
})(typeof window !== 'undefined' ? window : this);
