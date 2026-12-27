// core/heightmap.js — генераторы карт высот для Parametric Studio

let customImageData = null;

export function setCustomHeightmap(imageData) {
  customImageData = imageData;
}

function hash2(x, y, seed = 0) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, seed = 0, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

function rotateUV(u, v, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const du = u - 0.5;
  const dv = v - 0.5;
  return [du * ca - dv * sa + 0.5, du * sa + dv * ca + 0.5];
}

export function sampleHeight(u, v, params) {
  const r = params?.relief || {};
  const mode = r.mode || 'waves';
  const freq = Math.max(0.2, Number(r.frequency ?? 2.5));
  const amp = Math.max(0.05, Number(r.amplitude ?? 1.0));
  const angle = Number(r.angle ?? 25);
  const phase = Number(r.phase ?? 0);
  const warp = Number(r.warp ?? 0.65);

  // Пользовательская карта высот (PNG/JPG)
  if (mode === 'heightmap' && customImageData) {
    const w = customImageData.width;
    const h = customImageData.height;
    const px = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
    const py = Math.max(0, Math.min(h - 1, Math.round((1 - v) * (h - 1))));
    const idx = (py * w + px) * 4;
    const lum = (0.299 * customImageData.data[idx] + 0.587 * customImageData.data[idx + 1] + 0.114 * customImageData.data[idx + 2]) / 255;
    return Math.max(0, Math.min(1, 0.5 + (lum - 0.5) * amp));
  }

  const [ru, rv] = rotateUV(u, v, angle);
  let val = 0.5;

  if (mode === 'waves') {
    // Плавный поток / диагональная волна (render-cycles-1, Волна.jpeg)
    const bend = Math.sin(rv * Math.PI * 1.4 + phase) * warp * 0.85;
    const w1 = Math.sin((ru + bend) * Math.PI * freq + phase);
    const w2 = Math.sin((rv * 0.85 - ru * 0.35) * Math.PI * (freq * 0.6) - phase * 0.5) * 0.35;
    val = 0.5 + (w1 + w2) * 0.38;
  } else if (mode === 'dunes') {
    // Дюны / мягкие S-складки (4e4979d2.jpg)
    const n = fbm(ru * freq * 0.9, rv * freq * 0.9, phase * 2, 3);
    const ridge = Math.sin((ru * freq + n * warp * 2.2) * Math.PI + phase);
    val = 0.5 + ridge * 0.45;
  } else if (mode === 'voronoi') {
    // Гранёная кристаллическая «Аура» / ромбы (аура.jpeg)
    const sx = ru * freq * 1.4;
    const sy = rv * freq * 1.4;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    let minD = 99;
    let secondD = 99;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx + 0.15 + 0.7 * hash2(ix + dx, iy + dy, phase);
        const cy = iy + dy + 0.15 + 0.7 * hash2(ix + dx + 31, iy + dy + 17, phase);
        // Манхэттенская метрика + евклидова (даёт острые грани как на аура.jpeg)
        const dMan = Math.abs(sx - cx) + Math.abs(sy - cy);
        const dEuc = Math.hypot(sx - cx, sy - cy);
        const d = dMan * warp + dEuc * (1 - warp * 0.5);
        if (d < minD) {
          secondD = minD;
          minD = d;
        } else if (d < secondD) {
          secondD = d;
        }
      }
    }
    const edge = Math.min(1, (secondD - minD) * 1.4);
    val = 1 - edge;
  } else if (mode === 'noise') {
    // Органические завихрения (il_fullxfull.jpg)
    const wx = fbm(ru * freq, rv * freq, phase, 3);
    const wy = fbm(ru * freq + 4.2, rv * freq + 1.7, phase + 5, 3);
    const n = fbm(ru * freq + (wx - 0.5) * warp * 2.5, rv * freq + (wy - 0.5) * warp * 2.5, phase + 11, 4);
    val = Math.max(0, Math.min(1, (n - 0.2) * 1.6));
  } else if (mode === 'fluting') {
    // Ритмичные параллельные гребни
    const w = Math.sin((ru * freq * 2.0 + Math.sin(rv * Math.PI) * warp * 0.5) * Math.PI + phase);
    val = 0.5 + Math.pow(Math.abs(w), 0.75) * Math.sign(w) * 0.45;
  }

  return Math.max(0, Math.min(1, 0.5 + (val - 0.5) * amp));
}
