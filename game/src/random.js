// Deterministic, dependency-free randomness for TIDEBOUND.
// Everything the island is made of comes from one integer seed, so the same
// seed always builds the same shore, the same reef and the same pearl trail.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  // Small, fast, good-enough 32-bit generator (mulberry32).
  TB.makeRng = function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Stable integer hash of two lattice points plus a seed.
  TB.hash2 = function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // Smooth value noise on a square lattice.
  TB.valueNoise = function valueNoise(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = TB.hash2(xi, yi, seed);
    const b = TB.hash2(xi + 1, yi, seed);
    const c = TB.hash2(xi, yi + 1, seed);
    const d = TB.hash2(xi + 1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  // Layered noise, the island's silhouette and its little ridges.
  TB.fbm = function fbm(x, y, seed, octaves) {
    const n = octaves || 4;
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < n; i++) {
      sum += amp * TB.valueNoise(x * freq, y * freq, seed + i * 101);
      freq *= 2;
      amp *= 0.5;
    }
    return sum;
  };

  TB.clamp = function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  };

  TB.lerp = function lerp(a, b, t) {
    return a + (b - a) * t;
  };

  TB.smoothstep = function smoothstep(t) {
    const c = TB.clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };

  // Build a soft radial sprite once; used for pearl halos and particles.
  TB.softDiscTexture = function softDiscTexture() {
    if (TB._discTex) return TB._discTex;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    TB._discTex = tex;
    return tex;
  };
})();
