// core/sofa.js — параметрическая математика дивана (рёбра, огибающие, изгиб в плане, секции и стяжки)

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Находит реальный интервал [minZ, maxZ] пересечения контура ребра с горизонталью y = yLevel
 */
function ribSpanAtY(pts, yLevel) {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if ((a.y <= yLevel && b.y >= yLevel) || (b.y <= yLevel && a.y >= yLevel)) {
      const dy = b.y - a.y;
      const t = Math.abs(dy) < 1e-6 ? 0.5 : (yLevel - a.y) / dy;
      const z = a.z + (b.z - a.z) * t;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  return minZ <= maxZ ? { minZ, maxZ } : null;
}

/**
 * Огибающая высоты спинки (в мм, прибавляется/убавляется к базовой высоте спинки)
 * t ∈ [0, 1] — относительная позиция вдоль длины дивана
 */
export function evalBackEnvelope(t, preset, waveH = 160, waveShiftPct = 50) {
  const s = clamp(waveShiftPct / 100, 0, 1);
  const u = (t - 0.5) * 2; // [-1, 1]

  switch (preset) {
    case 'wings':
      // Подъём по краям (как крылья), плавный прогиб в центре
      return waveH * Math.pow(Math.abs(u), 1.65);

    case 'bowl':
      // Чаша: плавное углубление в середине и подъём к краям
      return waveH * (u * u);

    case 'crest':
      // Гребень: максимум в центре, спад к краям
      return waveH * (1 - u * u);

    case 'slope':
      // Скат: плавный переход с одной стороны на другую
      return waveH * (1 - t);

    case 'edges_up':
      // Резкий подъём только у самых краёв
      return waveH * Math.pow(Math.abs(u), 3.2);

    case 'wave':
      // Синусоидальная волна со сдвигом фазы
      return waveH * 0.5 * (1 + Math.sin((t * 2 + s) * Math.PI));

    default:
      return 0;
  }
}

/**
 * Изгиб в плане (смещение ребра по оси Z, в мм) и локальный коэффициент глубины
 */
export function evalPlanCurve(t, preset, planCurveMm = 0, taperPct = 0) {
  const u = (t - 0.5) * 2; // [-1, 1]
  let zOffset = 0;

  if (preset === 'arc') {
    zOffset = planCurveMm * (1 - u * u);
  } else if (preset === 's_curve') {
    zOffset = planCurveMm * Math.sin(u * Math.PI);
  } else if (preset === 'waist') {
    zOffset = 0;
  }

  // Сужение по глубине: для waist (талии) сужается в центре, для остальных — к краям
  const taper = clamp(taperPct / 100, 0, 0.35);
  let depthScale = 1;
  if (preset === 'waist') {
    depthScale = 1 - taper * (1 - u * u);
  } else if (taper > 0) {
    depthScale = 1 - taper * (u * u);
  }

  return { zOffset, depthScale };
}

/**
 * Генерация 2D-контура одного ребра дивана в локальных координатах (z — глубина, y — высота от пола)
 * Передняя кромка сиденья: z = seatDepth, спинка уходит к z = 0 и назад по углу наклона
 */
export function buildRibContour(cfg) {
  const {
    seatHeight,
    seatDepth,
    backHeight,
    backAngleDeg,
    baseType,
    doubleSided,
    t
  } = cfg;

  const angleRad = ((backAngleDeg - 90) * Math.PI) / 180;
  const dxBack = Math.sin(angleRad) * Math.max(120, backHeight - seatHeight);

  // Базовая точка пола (с учётом типа основания)
  let floorLift = 0;
  if (baseType === 'bridge') {
    const u = (t - 0.5) * 2;
    floorLift = 110 * Math.max(0, 1 - u * u * 1.4);
  } else if (baseType === 'wave') {
    floorLift = 45 + 40 * Math.sin(t * Math.PI * 3);
  } else if (baseType === 'straight_legs' || baseType === 'angled_legs') {
    floorLift = 140;
  } else if (baseType === 'brackets') {
    floorLift = 95;
  }

  const pts = [];

  if (doubleSided) {
    // Симметричная двусторонняя посадка (спинка в центре)
    const halfD = seatDepth;
    const backThick = 110;
    const totalD = halfD * 2 + backThick;

    pts.push({ z: 0, y: floorLift });
    pts.push({ z: totalD, y: floorLift });
    pts.push({ z: totalD, y: seatHeight - 35 });
    pts.push({ z: totalD - 25, y: seatHeight });
    pts.push({ z: halfD + backThick + 20, y: seatHeight - 15 });
    pts.push({ z: halfD + backThick - 10, y: backHeight });
    pts.push({ z: halfD + 10, y: backHeight });
    pts.push({ z: halfD - 20, y: seatHeight - 15 });
    pts.push({ z: 25, y: seatHeight });
    pts.push({ z: 0, y: seatHeight - 35 });
    return { pts, floorLift, minZ: 0, maxZ: totalD, maxY: backHeight };
  }

  // Классический односторонний диван
  const rearTopZ = -dxBack;
  const frontZ = seatDepth + 90;
  const backThick = 95;

  // Задняя нижняя точка -> передняя нижняя
  pts.push({ z: 0, y: floorLift });
  pts.push({ z: frontZ, y: floorLift });

  // Передний край и скругление под колени
  pts.push({ z: frontZ + 12, y: seatHeight * 0.45 });
  pts.push({ z: frontZ + 8, y: seatHeight - 38 });
  pts.push({ z: frontZ - 26, y: seatHeight });

  // Сиденье с лёгким эргономичным уклоном назад (3°)
  pts.push({ z: backThick + 24, y: seatHeight - 22 });

  // Поясничный изгиб -> верх спинки
  pts.push({ z: rearTopZ + backThick * 0.72, y: backHeight - 22 });
  pts.push({ z: rearTopZ + backThick * 0.35, y: backHeight });
  pts.push({ z: rearTopZ, y: backHeight - 28 });

  // Задняя стенка спинки до пола
  pts.push({ z: -12, y: seatHeight * 0.7 });
  pts.push({ z: 0, y: floorLift });

  let minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  return { pts, floorLift, minZ, maxZ, maxY: backHeight };
}

/**
 * Генерация прямоугольных окон облегчения внутри ребра
 * Автоматически оставляет безопасный пояс ниже нижней линии шпилек
 */
function buildCutouts({ pts, seatHeight, floorLift, cutoutType, hasRods, spacerD }) {
  if (cutoutType === 'none') return [];
  const holes = [];

  // Нижняя возможная линия шпилек находится на высоте seatHeight * 0.48
  const minRodY = Math.round(seatHeight * 0.48);
  const topLimit = hasRods
    ? Math.min(seatHeight - 115, minRodY - spacerD / 2 - 20)
    : seatHeight - 65;
  const botLimit = floorLift + 55;
  const h = topLimit - botLimit;
  if (h < 70) return [];

  // Находим реальную ширину тела фанеры на верхней и нижней границах окна
  const spanTop = ribSpanAtY(pts, topLimit);
  const spanBot = ribSpanAtY(pts, botLimit);
  if (!spanTop || !spanBot) return [];

  const leftZ = Math.max(spanTop.minZ, spanBot.minZ) + 65;
  const rightZ = Math.min(spanTop.maxZ, spanBot.maxZ) - 65;
  const w = rightZ - leftZ;
  if (w < 120) return [];

  if (cutoutType === 'window') {
    holes.push({ z0: leftZ, y0: botLimit, z1: rightZ, y1: topLimit });
  } else if (cutoutType === 'two_windows') {
    const gap = 55;
    const wEach = (w - gap) / 2;
    if (wEach >= 70) {
      holes.push({ z0: leftZ, y0: botLimit, z1: leftZ + wEach, y1: topLimit });
      holes.push({ z0: leftZ + wEach + gap, y0: botLimit, z1: rightZ, y1: topLimit });
    }
  } else if (cutoutType === 'slots') {
    const count = 3;
    const gap = 36;
    const wSlot = (w - gap * (count - 1)) / count;
    if (wSlot >= 35) {
      for (let i = 0; i < count; i++) {
        const z0 = leftZ + i * (wSlot + gap);
        holes.push({ z0, y0: botLimit + 10, z1: z0 + wSlot, y1: topLimit - 10 });
      }
    }
  }

  return holes;
}

/**
 * Автоматическое деление на секции по лимиту длины шпильки (до 2000 мм)
 * и генерация ведомости стяжек и проставок
 */
function buildSectionsAndRods(ribs, cfg) {
  const {
    thick,
    gap,
    rodsPerSec,
    holeD,
    spacerD,
    overhang = 15,
    maxRodLength = 2000,
    seatHeight
  } = cfg;

  const ribCount = ribs.length;
  const pitch = thick + gap;

  if (rodsPerSec <= 0 || ribCount < 2) {
    return { sections: 1, splitIndices: [], rods: [], spacersCount: 0, spacerLen: gap };
  }

  const totalSpan = (ribCount - 1) * pitch + thick;
  const maxSectionSpan = maxRodLength - overhang * 2;
  const sections = Math.max(1, Math.ceil(totalSpan / maxSectionSpan));

  const splitIndices = [];
  for (let s = 1; s < sections; s++) {
    splitIndices.push(Math.round(((ribCount - 1) * s) / sections));
  }

  const rods = [];
  let rodCounter = 1;
  let totalSpacers = 0;

  let startIdx = 0;
  for (let s = 0; s < sections; s++) {
    const endIdx = s < splitIndices.length ? splitIndices[s] : ribCount - 1;
    const secRibs = endIdx - startIdx + 1;
    const rodLen = Math.round((secRibs - 1) * pitch + thick + overhang * 2);

    // Смещение линии стяжек по высоте на нечётных/чётных секциях,
    // чтобы шпильки не упирались друг в друга в общем стыковочном ребре
    const yRod = s % 2 === 0 ? Math.round(seatHeight * 0.62) : Math.round(seatHeight * 0.48);

    // Ищем реальное тело фанеры на высоте yRod по ВСЕМ рёбрам секции
    let minDepthZ = -Infinity;
    let maxDepthZ = Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const span = ribSpanAtY(ribs[i].pts, yRod);
      if (span) {
        if (span.minZ > minDepthZ) minDepthZ = span.minZ;
        if (span.maxZ < maxDepthZ) maxDepthZ = span.maxZ;
      }
    }

    const edgePad = Math.max(55, spacerD / 2 + 25);
    if (!Number.isFinite(minDepthZ) || !Number.isFinite(maxDepthZ) || maxDepthZ - minDepthZ < edgePad * 2 + 20) {
      // Фоллбэк на случай экстремальной геометрии
      minDepthZ = Math.max(...ribs.slice(startIdx, endIdx + 1).map((r) => r.minZ)) + edgePad;
      maxDepthZ = Math.min(...ribs.slice(startIdx, endIdx + 1).map((r) => r.maxZ)) - edgePad;
    } else {
      minDepthZ += edgePad;
      maxDepthZ -= edgePad;
    }

    const spanZ = Math.max(40, maxDepthZ - minDepthZ);

    for (let r = 0; r < rodsPerSec; r++) {
      const frac = rodsPerSec > 1 ? r / (rodsPerSec - 1) : 0.5;
      const rodZ = Math.round((minDepthZ + spanZ * frac) * 100) / 100;

      rods.push({
        id: `T${String(rodCounter++).padStart(3, '0')}`,
        section: s + 1,
        ribStart: startIdx + 1,
        ribEnd: endIdx + 1,
        lengthMm: rodLen,
        holeDiameterMm: holeD,
        zMm: rodZ,
        yMm: yRod
      });

      totalSpacers += Math.max(0, secRibs - 1);
    }

    startIdx = endIdx;
  }

  return {
    sections,
    splitIndices,
    rods,
    spacersCount: totalSpacers,
    spacerDiameterMm: spacerD,
    spacerLengthMm: gap
  };
}

/**
 * Главная функция генерации параметрического дивана
 */
export function buildSofaGeometry(params = {}) {
  const s = params.sofa || params;

  const length = Number(s.length || 2826);
  const thick = Number(s.thick || 18);
  const gap = Number(s.gap != null ? s.gap : thick);
  const pitch = thick + gap;

  const seatHeight = Number(s.seatHeight || 420);
  const seatDepth = Number(s.seatDepth || 560);
  const baseBackHeight = Number(s.backHeight || 860);
  const backAngleDeg = Number(s.backAngleDeg || 106);

  const backPreset = s.backPreset || 'wings';
  const waveH = Number(s.waveH != null ? s.waveH : 160);
  const waveShift = Number(s.waveShift != null ? s.waveShift : 50);

  const planPreset = s.planPreset || 'straight';
  const planCurve = Number(s.planCurve || 0);
  const taper = Number(s.taper || 0);
  const doubleSided = Boolean(s.doubleSided);

  const baseType = s.baseType || 'solid';
  const cutoutType = s.cutoutType || 'window';
  const closeEnds = s.closeEnds !== false;
  const solidEdges = clamp(Number(s.solidEdges || 2), 0, 6);

  const rodsPerSec = clamp(Number(s.rodsPerSec != null ? s.rodsPerSec : 4), 0, 6);
  const holeD = Number(s.holeD || 14);
  const spacerD = Number(s.spacerD || 48);

  const ribCount = Math.max(3, Math.floor((length - thick) / pitch) + 1);
  const actualLength = (ribCount - 1) * pitch + thick;

  const ribs = [];
  let maxYGlobal = 0;
  let minZGlobal = Infinity;
  let maxZGlobal = -Infinity;

  for (let i = 0; i < ribCount; i++) {
    const t = ribCount > 1 ? i / (ribCount - 1) : 0.5;
    const x = -actualLength / 2 + thick / 2 + i * pitch;

    const backDelta = evalBackEnvelope(t, backPreset, waveH, waveShift);
    const { zOffset, depthScale } = evalPlanCurve(t, planPreset, planCurve, taper);

    const localBackH = Math.max(seatHeight + 180, baseBackHeight + backDelta);
    const localSeatD = Math.max(400, seatDepth * depthScale);

    const contour = buildRibContour({
      seatHeight,
      seatDepth: localSeatD,
      backHeight: localBackH,
      backAngleDeg,
      baseType,
      doubleSided,
      t
    });

    // Сдвигаем точки на zOffset (изгиб в плане)
    const shiftedPts = contour.pts.map((p) => ({ z: p.z + zOffset, y: p.y }));
    const isSolidEdge = closeEnds && (i < solidEdges || i >= ribCount - solidEdges);
    const cutouts = isSolidEdge
      ? []
      : buildCutouts({
          pts: contour.pts,
          seatHeight,
          floorLift: contour.floorLift,
          cutoutType,
          hasRods: rodsPerSec > 0,
          spacerD
        }).map((h) => ({
          z0: h.z0 + zOffset,
          y0: h.y0,
          z1: h.z1 + zOffset,
          y1: h.y1
        }));

    maxYGlobal = Math.max(maxYGlobal, contour.maxY);
    minZGlobal = Math.min(minZGlobal, contour.minZ + zOffset);
    maxZGlobal = Math.max(maxZGlobal, contour.maxZ + zOffset);

    ribs.push({
      index: i + 1,
      x,
      thick,
      t,
      zOffset,
      isSolidEdge,
      minZ: contour.minZ + zOffset,
      maxZ: contour.maxZ + zOffset,
      maxY: contour.maxY,
      pts: shiftedPts,
      cutouts
    });
  }

  const assembly = buildSectionsAndRods(ribs, {
    thick,
    gap,
    rodsPerSec,
    holeD,
    spacerD,
    overhang: 15,
    maxRodLength: 2000,
    seatHeight
  });

  return {
    length: Math.round(actualLength),
    depth: Math.round(maxZGlobal - minZGlobal),
    height: Math.round(maxYGlobal),
    ribCount,
    pitch,
    gap,
    thick,
    ribs,
    assembly
  };
}