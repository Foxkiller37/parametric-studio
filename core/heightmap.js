/**
 * Чистая математика рельефа для Parametric Studio.
 * Принимает нормализованные координаты (u, v) в диапазоне [0..1]
 * и объект параметров из params_schema.json.
 * Возвращает нормализованную высоту [0..1].
 */

// Детерминированный 2D value-noise (без внешних библиотек)
function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  // Плавная интерполяция (smoothstep)
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 2) {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;

  for (let i = 0; i < Math.max(1, octaves); i++) {
    value += amp * (valueNoise2D(x * freq, y * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return value / norm; // [-1..1]
}

function applyWaveProfile(phase, profile) {
  const s = Math.sin(phase);
  if (profile === 'triangle') {
    return (2 / Math.PI) * Math.asin(Math.max(-1, Math.min(1, s)));
  }
  return s; // 'sine' по умолчанию
}

export function applyMirror(u, v, mirrorMode) {
  if (mirrorMode === 'x' || mirrorMode === 'quad') {
    u = u <= 0.5 ? u * 2 : (1 - u) * 2;
  }
  if (mirrorMode === 'y' || mirrorMode === 'quad') {
    v = v <= 0.5 ? v * 2 : (1 - v) * 2;
  }
  return [u, v];
}

export function sampleHeight(u, v, params) {
  const relief = params.relief;
  const mirrorMode = params.slats?.mirrorMode || 'none';

  // Симметрия
  let [mu, mv] = applyMirror(u, v, mirrorMode);

  // Сдвиг относительно центра узора
  let dx = mu - relief.centerX;
  let dy = mv - relief.centerY;

  // Поворот узора
  const rad = (relief.angle || 0) * Math.PI / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const rx = dx * cosA - dy * sinA;
  const ry = dx * sinA + dy * cosA;

  // Turbulence (искажение координат шумом)
  let distort = 0;
  const turb = relief.turbulence;
  if (turb && turb.amount > 0) {
    distort = fbm(rx * turb.scale, ry * turb.scale, turb.octaves) * turb.amount;
  }

  let h = 0.5; // базовый уровень [0..1]

  if (relief.type === 'noise') {
    const n = fbm((rx + distort) * relief.frequency, (ry + distort) * relief.frequency, turb?.octaves || 3);
    h = n * 0.5 + 0.5;
  } else {
    // 'waves'
    let phase = 0;
    if (relief.waveStyle === 'rings') {
      const dist = Math.hypot(rx, ry);
      phase = (dist + distort) * relief.frequency * Math.PI * 2;
    } else {
      // linear wave
      phase = (rx + distort) * relief.frequency * Math.PI * 2;
    }
    const wave = applyWaveProfile(phase, relief.waveProfile);
    h = wave * 0.5 + 0.5;
  }

  // Применяем амплитуду вокруг центра 0.5 и ограничиваем [0..1]
  const amp = relief.amplitude ?? 1.0;
  h = 0.5 + (h - 0.5) * amp;
  return Math.max(0, Math.min(1, h));
}

/**
 * Переводит нормализованную высоту [0..1] в реальную глубину вылета (мм).
 */
export function sampleDepthMM(u, v, params) {
  const h = sampleHeight(u, v, params);
  const base = params.wall.baseDepth ?? 15;
  const maxD = params.wall.maxDepth ?? 85;
  return base + h * Math.max(0, maxD - base);
}
