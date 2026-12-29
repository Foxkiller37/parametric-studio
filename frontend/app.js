import { buildShelvesGeometry } from '../core/shelves.js?v=3';
// frontend/app.js — состояние, UI, генераторы рельефа, система L-Hook, полки, диваны, 3D-вьюпорт и экспорт DXF
import { ParametricViewer } from './viewer.js?v=43';
import { sampleHeight, setCustomHeightmap } from '../core/heightmap.js?v=7';
import { createNestingController } from './nesting.js?v=55';

function readSofaParams() {
  const num = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? Number(el.value) : fallback;
  };
  const val = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };
  const chk = (id, fallback = false) => {
    const el = document.getElementById(id);
    return el ? Boolean(el.checked) : fallback;
  };

  const thick = num('sofaThick', 18);

  return {
    backPreset: val('sofaBackPreset', 'wings'),
    waveH: num('sofaWaveH', 160),
    waveShift: num('sofaWaveShift', 50),
    planPreset: val('sofaPlanPreset', 'straight'),
    planCurve: num('sofaPlanCurve', 0),
    doubleSided: chk('sofaDoubleSided', false),

    baseType: val('sofaBaseType', 'solid'),
    cutoutType: val('sofaCutoutType', 'window'),
    closeEnds: chk('sofaCloseEnds', true),
    solidEdges: num('sofaSolidEdges', 2),

    length: num('sofaLen', 2826),
    thick,
    gap: thick, // зазор равен толщине фанеры
    taper: num('sofaTaper', 0),
    seatDepth: num('sofaSeatD', 560),
    seatHeight: num('sofaSeatH', 420),
    backAngleDeg: num('sofaBackAngle', 106),

    rodsPerSec: num('sofaRodsPerSec', 4),
    rodThread: val('sofaRodThread', 'M12'),
    holeD: num('sofaHoleD', 14),
    spacerD: num('sofaSpacerD', 48),
    xray: chk('sofaXray', false)
  };
}

const params = {
  mode: 'wall',
  shelves: { preset: 'console_drop', width: 1200, height: 1800, depth: 300, rows: 5, cols: 4, thick: 18, waveAmp: 45 },
  sofa: readSofaParams(),
  sheet: { width: 3000, height: 2000, kerf: 6.0 },
  wall: { width: 2500, height: 900, baseDepth: 50, maxDepth: 85, backplateThickness: 15 },
  slats: { orientation: 'vertical', spacing: 25, thickness: 15, material: 'plywood', color: '#d9a773', bpColor: '#374151', bpMaterial: 'plywood' },
  relief: { mode: 'waves', frequency: 3.7, amplitude: 1.1, angle: -17, phase: 0, warp: 0.65, flipH: false, flipV: false, invert: false },
  lhook: {
    enabled: true,
    type: 'lhook',
    count: 2,
    width: 50,
    depth: 21,
    lip: 33,
    lipThick: 27,
    holeOffset: 9,
    endSetback: 80,
    dogbones: false,
    clearance: 0.5
  },
  layout: []
};

function applyReliefTransforms(u, v) {
  let uu = params.relief.flipH ? (1 - u) : u;
  let vv = params.relief.flipV ? (1 - v) : v;
  let h = sampleHeight(uu, vv, params);
  if (params.relief.invert) h = 1 - h;
  return Math.max(0, Math.min(1, h));
}

const viewerContainer = document.getElementById('viewport-3d');
const viewer = new ParametricViewer(viewerContainer);
const nesting = createNestingController(params, applyReliefTransforms);

const setTxt = (id, text) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};

function updateSofaLabels() {
  const map = [
    ['sofaWaveH', 'v-sofaWaveH', ' мм'],
    ['sofaWaveShift', 'v-sofaWaveShift', '%'],
    ['sofaPlanCurve', 'v-sofaPlanCurve', ' мм'],
    ['sofaLen', 'v-sofaLen', ' мм'],
    ['sofaTaper', 'v-sofaTaper', '%'],
    ['sofaSeatD', 'v-sofaSeatD', ' мм'],
    ['sofaSeatH', 'v-sofaSeatH', ' мм'],
    ['sofaBackAngle', 'v-sofaBackAngle', '°']
  ];
  for (const [inputId, labelId, suffix] of map) {
    const inp = document.getElementById(inputId);
    if (inp) setTxt(labelId, `${inp.value}${suffix}`);
  }
}

function drawReliefPreview() {
  const c = document.getElementById('relief-preview');
  if (!c) return;
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const val = applyReliefTransforms(u, v);
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.round(30 + val * 204);
      img.data[idx + 1] = Math.round(25 + val * 100);
      img.data[idx + 2] = Math.round(20 + val * 25);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function updateStats() {
  const isHoriz = params.slats.orientation === 'horizontal';
  const span = isHoriz ? (params.wall.height - 40) : (params.wall.width - 40);
  const count = Math.max(1, Math.floor(span / Math.max(10, params.slats.spacing)) + 1);
  const area = (params.wall.width * params.wall.height) / 1e6;

  setTxt('stat-slats', count + ' шт.');
  setTxt('stat-area', area.toFixed(2) + ' м²');
  setTxt('stat-depth', params.wall.backplateThickness + ' + ' + params.wall.baseDepth + '–' + params.wall.maxDepth + ' мм');
}

function syncUI() {
  params.sheet.width = Number(document.getElementById('sheetW')?.value || 3000);
  params.sheet.height = Number(document.getElementById('sheetH')?.value || 2000);
  params.sheet.kerf = Number(document.getElementById('sheetKerf')?.value || 6);
  params.wall.backplateThickness = Number(document.getElementById('bpThick')?.value || 21);

  params.wall.width = Number(document.getElementById('wallW')?.value || 1500);
  params.wall.height = Number(document.getElementById('wallH')?.value || 900);
  params.wall.baseDepth = Number(document.getElementById('baseDepth')?.value || 50);

  let rawMax = Number(document.getElementById('maxDepth')?.value || 85);
  if (rawMax < params.wall.baseDepth + 5) {
    rawMax = params.wall.baseDepth + 5;
    const md = document.getElementById('maxDepth');
    if (md) md.value = rawMax;
  }
  params.wall.maxDepth = rawMax;

  params.slats.orientation = document.getElementById('slatOrient')?.value || 'horizontal';
  params.slats.spacing = Number(document.getElementById('slatSpacing')?.value || 50);
  params.slats.thickness = Number(document.getElementById('slatThick')?.value || 21);
  params.slats.material = document.getElementById('slatMaterial')?.value || 'plywood';
  params.slats.color = document.getElementById('slatColor')?.value || '#d9a773';
  params.slats.bpColor = document.getElementById('bpColor')?.value || '#374151';
  params.slats.bpMaterial = document.getElementById('bpMaterial')?.value || 'plywood';

  params.relief.frequency = Number(document.getElementById('reliefFreq')?.value || 2.5);
  params.relief.amplitude = Number(document.getElementById('reliefAmp')?.value || 1.0);
  params.relief.angle = Number(document.getElementById('reliefAngle')?.value ?? 25);
  params.relief.phase = Number(document.getElementById('reliefPhase')?.value ?? 0);
  params.relief.warp = Number(document.getElementById('reliefWarp')?.value ?? 0.65);

  // Система L-Hook / T-Hook
  params.lhook.enabled = document.getElementById('lhookEnabled')?.checked ?? true;
  params.lhook.count = Number(document.getElementById('hookCount')?.value || 2);
  params.lhook.width = Number(document.getElementById('hookWidth')?.value || 50);
  params.lhook.clearance = Number(document.getElementById('hookClearance')?.value ?? 0.5);
  params.lhook.neck = params.wall.backplateThickness + params.lhook.clearance;
  params.lhook.depth = params.lhook.neck + params.lhook.lipThick;
  setTxt('v-hookClearance', params.lhook.clearance.toFixed(1) + ' мм');
  setTxt('v-hookDepthTotal', params.lhook.depth.toFixed(1) + ' мм');
  params.lhook.lip = Number(document.getElementById('hookLip')?.value || 33);
  params.lhook.lipThick = Number(document.getElementById('hookLipThick')?.value || 27);
  params.lhook.holeOffset = Number(document.getElementById('holeOffset')?.value || 9);
  params.lhook.endSetback = Number(document.getElementById('endSetback')?.value || 80);
  params.lhook.dogbones = document.getElementById('layerDogbone')?.checked ?? false;

  // Диван
  params.sofa = readSofaParams();
  updateSofaLabels();

  // Подписи значений
  setTxt('v-sheetArea', ((params.sheet.width * params.sheet.height) / 1e6).toFixed(2) + ' м²');
  setTxt('v-kerf', params.sheet.kerf.toFixed(1));
  setTxt('v-wallW', params.wall.width + ' мм');
  setTxt('v-wallH', params.wall.height + ' мм');
  setTxt('v-baseDepth', params.wall.baseDepth + ' мм');
  setTxt('v-maxDepth', params.wall.maxDepth + ' мм');
  setTxt('v-slatSpacing', params.slats.spacing + ' мм');
  setTxt('v-reliefFreq', params.relief.frequency.toFixed(1));
  setTxt('v-reliefAmp', params.relief.amplitude.toFixed(2));
  setTxt('v-reliefAngle', params.relief.angle + '°');
  setTxt('v-reliefPhase', params.relief.phase.toFixed(1));
  setTxt('v-reliefWarp', params.relief.warp.toFixed(2));
  setTxt('v-hookCount', params.lhook.count + ' шт.');
  setTxt('v-hookWidth', params.lhook.width + ' мм');
  setTxt('v-hookLip', params.lhook.lip + ' мм');
  setTxt('v-hookLipThick', params.lhook.lipThick + ' мм');
  setTxt('v-holeOffset', params.lhook.holeOffset + ' мм');
  setTxt('v-endSetback', params.lhook.endSetback + ' мм');

  // Проверка несовпадения толщины фанеры (задник vs рейки)
  const tmNotice = document.getElementById('thick-mismatch-notice');
  if (tmNotice) {
    const mismatch = params.wall.backplateThickness !== params.slats.thickness;
    tmNotice.style.display = mismatch ? 'block' : 'none';
    if (mismatch) {
      setTxt('tm-bp', params.wall.backplateThickness);
      setTxt('tm-slat', params.slats.thickness);
    }
  }
  updateStats();
  drawReliefPreview();
  viewer.update(params);
  nesting.compute();
}

// Кнопка синхронизации толщины
document.getElementById('btn-sync-thick')?.addEventListener('click', () => {
  const bpEl = document.getElementById('bpThick');
  const slatEl = document.getElementById('slatThick');
  if (bpEl && slatEl) {
    slatEl.value = bpEl.value;
    syncUI();
  }
});

// Переключение левых вкладок + автопереключение mode
document.querySelectorAll('.rail-left .rail-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.rail-left .rail-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.l-pane').forEach(p => {
      p.style.display = (p.dataset.panel === tab) ? 'flex' : 'none';
    });

    if (tab === 'sofa') {
      params.mode = 'sofa';
      params.sofa = readSofaParams();
      updateSofaLabels();
      viewer.controls.target.set(0, 420, 200);
      viewer.camera.position.set(2200, 1250, 2600);
      viewer.controls.update();
      viewer.update(params);
      nesting.compute(); // <-- добавить эту строку
    } else if (tab === 'shelves') {
      params.mode = 'shelves';
      viewer.update(params);
      nesting.compute();
    } else if (tab === 'wall' || tab === 'slats' || tab === 'relief') {
      params.mode = 'wall';
      viewer.update(params);
      nesting.compute();
    }
  });
});

// Переключение правых вкладок
document.querySelectorAll('.rail-right .rail-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.rail-right .rail-btn').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.r-pane').forEach(p => {
      p.style.display = (p.dataset.rpanel === btn.dataset.rtab) ? 'flex' : 'none';
    });
    nesting.compute();
  });
});

// Кнопки генераторов рельефа
document.querySelectorAll('.gen-btn[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    params.relief.mode = btn.dataset.mode;
    document.querySelectorAll('.gen-btn[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
    syncUI();
  });
});

// Кнопки выбора типа крюка
document.querySelectorAll('.hook-type-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    params.lhook.type = btn.dataset.htype;
    document.querySelectorAll('.hook-type-btn').forEach(b => b.classList.toggle('active', b === btn));
    syncUI();
  });
});

// Flip H / V / Invert
document.getElementById('btn-flipH')?.addEventListener('click', (e) => {
  params.relief.flipH = !params.relief.flipH;
  e.currentTarget.classList.toggle('active', params.relief.flipH);
  syncUI();
});
document.getElementById('btn-flipV')?.addEventListener('click', (e) => {
  params.relief.flipV = !params.relief.flipV;
  e.currentTarget.classList.toggle('active', params.relief.flipV);
  syncUI();
});
document.getElementById('btn-invert')?.addEventListener('click', (e) => {
  params.relief.invert = !params.relief.invert;
  e.currentTarget.classList.toggle('active', params.relief.invert);
  syncUI();
});

// Загрузка пользовательской карты высот
document.getElementById('heightmapFile')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    const tmp = document.createElement('canvas');
    tmp.width = 256;
    tmp.height = 256;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(img, 0, 0, 256, 256);
    setCustomHeightmap(tctx.getImageData(0, 0, 256, 256));
    params.relief.mode = 'heightmap';
    document.querySelectorAll('.gen-btn[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === 'heightmap'));
    syncUI();
  };
  img.src = URL.createObjectURL(file);
});

// Пресет формата листа
document.getElementById('sheetPreset')?.addEventListener('change', (e) => {
  const [w, h] = e.target.value.split('x').map(Number);
  if (w && h) {
    document.getElementById('sheetW').value = w;
    document.getElementById('sheetH').value = h;
    syncUI();
  }
});

// Сброс 3D-камеры
document.getElementById('btn-reset-view')?.addEventListener('click', () => viewer.resetCamera?.());

// Экспорт DXF
async function exportDxf() {
  try {
    const res = await fetch('/api/export-dxf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' — убедись, что запущен py backend/dev_server.py');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (params.mode === 'shelves' ? 'shelves.dxf' : (params.mode === 'sofa' ? 'sofa.dxf' : 'wall_slats.dxf'));
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('Ошибка экспорта DXF: ' + err.message);
  }
}
document.getElementById('btn-export-dxf')?.addEventListener('click', exportDxf);
document.getElementById('btn-export-dxf-side')?.addEventListener('click', exportDxf);

// Подписка на все инпуты (стена, лист, рельеф, крюки)
[
  'sheetW', 'sheetH', 'sheetKerf', 'bpThick',
  'wallW', 'wallH', 'baseDepth', 'maxDepth',
  'slatOrient', 'slatSpacing', 'slatThick', 'slatMaterial', 'bpMaterial', 'slatColor', 'bpColor',
  'reliefFreq', 'reliefAmp', 'reliefAngle', 'reliefPhase', 'reliefWarp',
  'lhookEnabled', 'hookCount', 'hookWidth', 'hookLip', 'hookLipThick', 'holeOffset', 'endSetback', 'hookClearance', 'layerDogbone'
].forEach(id => {
  const el = document.getElementById(id);
  el?.addEventListener('input', syncUI);
  el?.addEventListener('change', syncUI);
});

// Подписка на все контролы вкладки «Диван»
[
  'sofaBackPreset', 'sofaWaveH', 'sofaWaveShift',
  'sofaPlanPreset', 'sofaPlanCurve', 'sofaDoubleSided',
  'sofaBaseType', 'sofaCutoutType', 'sofaCloseEnds', 'sofaSolidEdges',
  'sofaLen', 'sofaThick', 'sofaTaper',
  'sofaSeatD', 'sofaSeatH', 'sofaBackAngle',
  'sofaRodsPerSec', 'sofaRodThread', 'sofaHoleD', 'sofaSpacerD', 'sofaXray'
].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  const onSofaChange = () => {
    params.mode = 'sofa';
    params.sofa = readSofaParams();
    updateSofaLabels();
    viewer.update(params);
	nesting.compute();
  };
  el.addEventListener('input', onSofaChange);
  el.addEventListener('change', onSofaChange);
});

// Первичная синхронизация
syncUI();

// --- Рисование пользовательских кривых / рельефа на лету ---
(function initLiveReliefDrawing() {
  const drawCanvas = document.getElementById('reliefDrawCanvas');
  if (!drawCanvas) return;

  const ctx = drawCanvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);

  const brushSizeEl = document.getElementById('brushSize');
  const brushValEl = document.getElementById('brushVal');
  const vBrushSize = document.getElementById('v-brushSize');
  const vBrushVal = document.getElementById('v-brushVal');

  brushSizeEl?.addEventListener('input', () => {
    if (vBrushSize) vBrushSize.textContent = brushSizeEl.value;
  });
  brushValEl?.addEventListener('input', () => {
    if (vBrushVal) vBrushVal.textContent = `${brushValEl.value}%`;
  });

  let drawing = false;
  let lastPt = null;
  let rafPending = false;

  const pushToViewport = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      try {
        setCustomHeightmap(ctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height));
        if (typeof params !== 'undefined' && params.relief) {
          params.relief.type = 'custom';
        }
        if (typeof viewer !== 'undefined' && viewer.update) {
          viewer.update(params);
        }
      } catch (err) {
        console.error('Ошибка обновления карты высот:', err);
      }
    });
  };

  const paintDot = (x, y) => {
    const r = Number(brushSizeEl?.value || 22);
    const val = Number(brushValEl?.value || 100) / 100;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = Math.max(0.08, val * 0.45);
    const shade = Math.round(val * 255);
    g.addColorStop(0, `rgba(${shade},${shade},${shade},${alpha})`);
    g.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  const getPos = (e) => {
    const rect = drawCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * drawCanvas.width,
      y: ((e.clientY - rect.top) / rect.height) * drawCanvas.height
    };
  };

  drawCanvas.addEventListener('pointerdown', (e) => {
    drawing = true;
    lastPt = getPos(e);
    paintDot(lastPt.x, lastPt.y);
    pushToViewport();
    drawCanvas.setPointerCapture(e.pointerId);
  });

  drawCanvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const pt = getPos(e);
    const dx = pt.x - lastPt.x;
    const dy = pt.y - lastPt.y;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.floor(dist / 3));
    for (let i = 1; i <= steps; i++) {
      paintDot(lastPt.x + (dx * i) / steps, lastPt.y + (dy * i) / steps);
    }
    lastPt = pt;
    pushToViewport();
  });

  const stopDraw = () => {
    drawing = false;
    lastPt = null;
  };
  drawCanvas.addEventListener('pointerup', stopDraw);
  drawCanvas.addEventListener('pointercancel', stopDraw);

  document.getElementById('btnClearDraw')?.addEventListener('click', () => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);
    pushToViewport();
  });

  document.getElementById('btnBlurDraw')?.addEventListener('click', () => {
    ctx.filter = 'blur(4px)';
    ctx.drawImage(drawCanvas, 0, 0);
    ctx.filter = 'none';
    pushToViewport();
  });
})();

// --- Синхронизация панели «Полки» ---
(function initShelvesUI() {
  const bindRange = (id, key, suffix = '') => {
    const el = document.getElementById(id);
    const valEl = document.getElementById(`v-${id}`);
    if (!el) return;
    el.addEventListener('input', () => {
      params.mode = 'shelves';
      params.shelves[key] = Number(el.value);
      if (valEl) valEl.textContent = `${el.value}${suffix}`;
      if (typeof viewer !== 'undefined' && viewer.update) viewer.update(params);
      if (typeof nesting !== 'undefined' && nesting.compute) nesting.compute();
    });
  };
  bindRange('shelfWidth', 'width', ' мм');
  bindRange('shelfHeight', 'height', ' мм');
  bindRange('shelfDepth', 'depth', ' мм');
  bindRange('shelfRows', 'rows', '');
  bindRange('shelfCols', 'cols', '');
  bindRange('shelfWaveAmp', 'waveAmp', ' мм');
  bindRange('shelfPitch', 'pitch', ' мм');
  bindRange('shelfDrop', 'bottomDrop', ' мм');
  bindRange('shelfBackH', 'backHeight', ' мм');
  bindRange('shelfFreq', 'waveFreq', '');
  bindRange('shelfArches', 'archCount', '');
  bindRange('shelfLevelDrop', 'levelDrop', ' мм');

  document.getElementById('shelfPreset')?.addEventListener('change', (e) => {
    params.mode = 'shelves';
    params.shelves.preset = e.target.value;
    if (typeof viewer !== 'undefined' && viewer.update) viewer.update(params);
    if (typeof nesting !== 'undefined' && nesting.compute) nesting.compute();
  });
  document.getElementById('shelfThick')?.addEventListener('change', (e) => {
    params.mode = 'shelves';
    params.shelves.thick = Number(e.target.value);
    if (typeof viewer !== 'undefined' && viewer.update) viewer.update(params);
    if (typeof nesting !== 'undefined' && nesting.compute) nesting.compute();
  });
})();

document.getElementById('btn-explode')?.addEventListener('click', (e) => {
  const on = viewer.toggleExplode?.();
  if (e?.currentTarget) e.currentTarget.classList.toggle('active', Boolean(on));
  viewer.update(params);
});
// === Автозагрузка пресетов карт высот из frontend/assets/reliefs/ ===
function loadReliefPreset(filename) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const off = document.createElement('canvas');
    off.width = img.width;
    off.height = img.height;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0);
    const data = octx.getImageData(0, 0, off.width, off.height);
    setCustomHeightmap(data);

    // Обновляем превью карты высот
    const prev = document.getElementById('relief-preview');
    if (prev) {
      const pctx = prev.getContext('2d');
      pctx.clearRect(0, 0, prev.width, prev.height);
      pctx.drawImage(img, 0, 0, prev.width, prev.height);
    }

    // Переключаем режим и пересчитываем сцену + раскрой
    if (typeof params !== 'undefined' && params.relief) {
      params.relief.mode = 'heightmap';
    }
    if (typeof viewer !== 'undefined' && viewer?.update) {
      viewer.update(params);
    }
    if (typeof nesting !== 'undefined' && nesting?.compute) {
      nesting.compute();
    }
  };
  img.src = `./assets/reliefs/${filename}?v=1`;
}

document.querySelectorAll('.gen-btn[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.gen-btn').forEach((b) => b.classList.toggle('active', b === btn));
    loadReliefPreset(btn.dataset.preset);
  });
});

// Подгружаем первый пресет сразу при старте страницы
loadReliefPreset('wave1.jpg');
