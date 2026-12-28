// core/shelves.js — параметрическая математика 6 пресетов полок (нервюр)

export const SHELF_PRESETS = {
  console_drop: {
    label: 'Консоль с килем (плоский верх)',
    desc: 'Ровная столешница сверху, асимметричная волна-капля снизу.'
  },
  horizon_wave: {
    label: 'Парящая волна',
    desc: 'Длинная текучая синусоида с перепадами высот и бортиком у стены.'
  },
  scallop_back: {
    label: 'Двойная волна (купола)',
    desc: 'Почти ровная полка с арочными гребнями у стены и каплями снизу.'
  },
  cascade_step: {
    label: 'Двухуровневый каскад',
    desc: 'Два горизонтальных уровня с плавным S-образным спуском.'
  },
  tv_wings: {
    label: 'ТВ-консоль «Крылья»',
    desc: 'Низкий ровный центр под ТВ и высокие скульптурные края.'
  },
  arch_bridge: {
    label: 'Сводчатые кронштейны',
    desc: 'Ровный верх и серия выраженных арок-вырезов снизу.'
  }
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Рассчитывает профиль одной вертикальной ламели в точке t ∈ [0..1].
 * Возвращает { yTop, yShelf, yBot, depth, frontWave } в мм.
 */
export function evaluateShelfSlice(t, params) {
  const s = params.shelves || {};
  const preset = s.preset || 'console_drop';
  const depth = Number(s.depth || 280);
  const waveAmp = Number(s.waveAmp ?? 45);
  const drop = Number(s.bottomDrop ?? 160);
  const backH = Number(s.backHeight ?? 90);
  const freq = Number(s.waveFreq ?? 2.2);
  const phase = Number(s.phase ?? 0);

  let yShelf = 0;
  let yTop = 0;
  let yBot = -drop;
  let d = depth;
  let frontWave = 0;

  if (preset === 'console_drop') {
    // Ровный верх + два асимметричных «киля» снизу
    yShelf = 0;
    yTop = backH * 0.25;
    const dropL = Math.exp(-Math.pow((t - 0.18) / 0.16, 2)) * (drop * 0.72);
    const dropR = Math.exp(-Math.pow((t - 0.74) / 0.20, 2)) * drop;
    const baseThick = 38;
    yBot = -(baseThick + dropL + dropR);
    d = depth * (0.92 + 0.08 * Math.sin(Math.PI * t));
  } else if (preset === 'horizon_wave') {
    // Текучая многоуровневая синусоида
    // Волна со сглаженными горизонтальными плато, чтобы можно было ставить предметы
    const rawW = Math.sin(t * Math.PI * freq + phase);
    const plateauW = Math.tanh(rawW * 2.6);
    const lift = smoothstep(0.18, 0.82, t) * waveAmp * 1.4;
    yShelf = plateauW * waveAmp + lift;
    yTop = yShelf + backH * (0.65 + 0.35 * Math.cos(t * Math.PI * freq));
    yBot = yShelf - (45 + drop * (0.5 + 0.5 * Math.abs(Math.cos(t * Math.PI * freq * 0.8 + 0.5))));
    d = depth * (0.8 + 0.2 * Math.abs(Math.cos(t * Math.PI * freq)));
  } else if (preset === 'scallop_back') {
    // Почти ровная полка + ритм куполов на спинке и внизу
    const arches = Math.max(2, Math.round(Number(s.archCount ?? 3)));
    // Ровная горизонтальная полка; вся волна и купола только на спинке и снизу
    yShelf = 0;
    const archWave = Math.abs(Math.sin(t * Math.PI * arches));
    yTop = yShelf + 25 + backH * archWave;
    yBot = yShelf - (40 + drop * Math.abs(Math.cos(t * Math.PI * arches * 0.9)));
    d = depth;
  } else if (preset === 'cascade_step') {
    // Двухуровневый каскад с S-переходом
    const split = Number(s.splitPos ?? 0.52);
    const steep = Number(s.transitionSteepness ?? 0.16);
    const step = smoothstep(split - steep, split + steep, t);
    const levelDrop = Number(s.levelDrop ?? 220);
    yShelf = (1 - step) * levelDrop;
    yTop = yShelf + backH * (0.6 + 0.4 * Math.sin(t * Math.PI * 2));
    const bracketL = Math.exp(-Math.pow((t - 0.18) / 0.14, 2)) * (drop * 0.95);
    const bracketM = Math.exp(-Math.pow((t - 0.48) / 0.12, 2)) * drop;
    const bracketR = Math.exp(-Math.pow((t - 0.82) / 0.16, 2)) * (drop * 0.55);
    yBot = yShelf - (38 + bracketL + bracketM + bracketR);
    d = depth * (0.88 + 0.12 * (1 - step));
  } else if (preset === 'tv_wings') {
    // Низкий центр под ТВ + взмывающие крылья по бокам
    const distFromCenter = Math.abs(t - 0.5) * 2; // 0 в центре, 1 по краям
    const wingLift = Math.pow(clamp((distFromCenter - 0.28) / 0.72, 0, 1), 2.1);
    const leftExtra = t < 0.5 ? 1.0 : 0.65;
    yShelf = 0;
    yTop = backH * 0.4 + wingLift * (drop * 3.0) * leftExtra;
    yBot = -(55 + 20 * Math.cos(t * Math.PI * 4));
    frontWave = Math.sin(t * Math.PI * freq * 2.2) * (waveAmp * 0.55) * (0.4 + 0.6 * wingLift);
    d = depth * (0.78 + 0.28 * wingLift) + frontWave;
  } else if (preset === 'arch_bridge') {
    // Плоский верх + выраженные арочные вырезы снизу
    const arches = Math.max(2, Math.round(Number(s.archCount ?? 3)));
    const a = Math.abs(Math.sin(t * Math.PI * arches)); // 0 в пилонах, 1 в центре арки
    yShelf = 0;
    yTop = backH * 0.35;
    const pylonDepth = drop + 40;
    yBot = -(38 + pylonDepth * Math.pow(1 - a, 1.35));
    d = depth * (0.9 + 0.1 * (1 - a));
  }

  return { t, yTop, yShelf, yBot, depth: Math.max(80, d), frontWave };
}

/**
 * Генерирует полный набор ламелей для 3D-рендера, раскладки и DXF.
 */
export function buildShelvesGeometry(params) {
  const s = params.shelves || {};
  const length = Number(s.width || 1600);
  const thick = Number(s.thick || 18);
  const pitch = Math.max(thick + 6, Number(s.pitch || 36));
  const count = Math.max(3, Math.floor((length - thick) / pitch) + 1);
  const realPitch = count > 1 ? (length - thick) / (count - 1) : 0;

  const slices = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const x = i * realPitch;
    const profile = evaluateShelfSlice(t, params);
    slices.push({
      id: `Shelf_Slat_${i + 1}`,
      index: i,
      x,
      thick,
      ...profile
    });
  }

  return {
    preset: s.preset || 'console_drop',
    length,
    thick,
    pitch: realPitch,
    count,
    slices
  };
}

