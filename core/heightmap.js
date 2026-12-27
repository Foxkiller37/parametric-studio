function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hash2Pair(ix, iy) {
  return [hash2(ix, iy), hash2(ix + 19.19, iy + 73.73)];
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 2) {
  let value = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0.0;
  const oct = Math.max(1, octaves);
  for (let i = 0; i < oct; i++) {
    value += amp * (valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    norm += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return value / norm;
}

// Вороной (Cellular): расстояние до ближайшего случайного центра ячейки
function voronoi(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  let minDist = 8.0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const [rx, ry] = hash2Pair(ix + ox, iy + oy);
      const dx = ox + rx - fx;
      const dy = oy + ry - fy;
      const d = Math.hypot(dx, dy);
      if (d < minDist) minDist = d;
    }
  }
  return Math.max(0.0, Math.min(1.0, 1.0 - minDist));
}

// Musgrave (Ridged / Terraces): резкие гребни и ступенчатые террасы
function musgrave(x, y, octaves = 3) {
  let sum = 0.0;
  let amp = 0.6;
  let freq = 1.0;
  let norm = 0.0;
  for (let i = 0; i < Math.max(1, octaves); i++) {
    let n = 1.0 - Math.abs(valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    n = n * n;
    sum += n * amp;
    norm += amp;
    freq *= 2.05;
    amp *= 0.5;
  }
  const h = sum / Math.max(0.0001, norm);
  // Лёгкое террасирование
  const levels = 6.0;
  const terraced = Math.floor(h * levels) / levels;
  return h * 0.55 + terraced * 0.45;
}

// Рифление (Fluting): округлые параллельные рёбра (полукруглый профиль)
function fluting(x, freq) {
  const p = (x * freq) % 1.0;
  const frac = p < 0 ? p + 1.0 : p;
  const centered = frac * 2.0 - 1.0;
  return Math.sqrt(Math.max(0.0, 1.0 - centered * centered));
}

function applyWaveProfile(phase, profile) {
  const s = Math.sin(phase);
  if (profile === 'triangle') {
    return (2.0 / Math.PI) * Math.asin(Math.max(-1.0, Math.min(1.0, s)));
  }
  return s;
}

export function applyMirror(u, v, mirrorMode) {
  let mu = u;
  let mv = v;
  if (mirrorMode === 'x' || mirrorMode === 'quad') {
    mu = mu <= 0.5 ? mu * 2.0 : (1.0 - mu) * 2.0;
  }
  if (mirrorMode === 'y' || mirrorMode === 'quad') {
    mv = mv <= 0.5 ? mv * 2.0 : (1.0 - mv) * 2.0;
  }
  return [mu, mv];
}

// Хранилище загруженной пользовательской карты высот (ImageData)
let customHeightmap = null;
export function setCustomHeightmap(imageData) {
  customHeightmap = imageData;
}

function sampleCustomHeightmap(u, v) {
  if (!customHeightmap) return 0.5;
  const w = customHeightmap.width;
  const h = customHeightmap.height;
  const x = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
  const y = Math.max(0, Math.min(h - 1, Math.round((1.0 - v) * (h - 1))));
  const idx = (y * w + x) * 4;
  const d = customHeightmap.data;
  return (0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2]) / 255.0;
}

export function sampleHeight(u, v, params) {
  const relief = params.relief;
  const mirrorMode = params.slats?.mirrorMode || 'none';
  const [mu, mv] = applyMirror(u, v, mirrorMode);

  const dx = mu - (relief.centerX ?? 0.5);
  const dy = mv - (relief.centerY ?? 0.5);

  const rad = ((relief.angle ?? 0.0) * Math.PI) / 180.0;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const rx = dx * cosA - dy * sinA;
  const ry = dx * sinA + dy * cosA;

  let distort = 0.0;
  const turb = relief.turbulence;
  if (turb && turb.amount > 0.0) {
    distort = fbm(
      rx * (turb.scale ?? 2.0),
      ry * (turb.scale ?? 2.0),
      Math.trunc(turb.octaves ?? 2)
    ) * turb.amount;
  }

  const freq = relief.frequency ?? 2.5;
  const type = relief.type || 'waves';
  let h = 0.5;

  if (type === 'noise') {
    const octaves = turb ? Math.trunc(turb.octaves ?? 3) : 3;
    h = fbm((rx + distort) * freq, (ry + distort) * freq, octaves) * 0.5 + 0.5;
  } else if (type === 'voronoi') {
    h = voronoi((rx + distort) * freq * 1.6, (ry + distort) * freq * 1.6);
  } else if (type === 'musgrave') {
    const octaves = turb ? Math.trunc(turb.octaves ?? 3) : 3;
    h = musgrave((rx + distort) * freq * 1.1, (ry + distort) * freq * 1.1, octaves);
  } else if (type === 'fluting') {
    h = fluting(rx + distort, freq * 2.0);
  } else if (type === 'heightmap') {
    h = sampleCustomHeightmap(mu, mv);
  } else {
    let phase;
    if ((relief.waveStyle || 'rings') === 'rings') {
      const dist = Math.hypot(rx, ry);
      phase = (dist + distort) * freq * Math.PI * 2.0;
    } else {
      phase = (rx + distort) * freq * Math.PI * 2.0;
    }
    h = applyWaveProfile(phase, relief.waveProfile || 'sine') * 0.5 + 0.5;
  }

  const amp = relief.amplitude ?? 1.0;
  h = 0.5 + (h - 0.5) * amp;
  return Math.max(0.0, Math.min(1.0, h));
}

export function sampleDepthMm(u, v, params) {
  const h = sampleHeight(u, v, params);
  const base = params.wall.baseDepth ?? 50.0;
  const maxD = params.wall.maxDepth ?? 85.0;
  return base + h * Math.max(0.0, maxD - base);
}

