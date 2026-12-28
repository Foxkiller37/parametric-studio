import { buildShelvesGeometry } from '../core/shelves.js?v=2';
// frontend/nesting.js — раскрой, реальные профили ламелей, L/T-Hook крюки и задняя панель (BP)

export function createNestingController(params, sampleFn) {
  const state = {
    mode: 'seq',
    currentSheet: 0,
    sheets: [],
    align: 'center',
    open: false,
    zoom: 1,
    panX: 0,
    panY: 0,
    selectedId: null,
    draggingPart: null,
    panning: false,
    lastX: 0,
    lastY: 0,
    manualOffsets: {},
    lastSlatLen: 0,
    lastSlatW: 0
  };

  function getHookCfg() {
    const lh = params.lhook || {};
    return {
      enabled: Boolean(lh.enabled),
      type: lh.type || 'lhook', // lhook | tenon (папа–мама)
      count: Math.max(2, Number(lh.count) || 2),
      width: Math.max(15, Number(lh.width) || 50),
      neck: (Number(params.wall.backplateThickness) || 21) + Number(lh.clearance ?? 0.5),
      lip: Math.max(6, Number(lh.lip) || 33),
      lipThick: Math.max(6, Number(lh.lipThick) || 27),
      depth: (Number(params.wall.backplateThickness) || 21) + Number(lh.clearance ?? 0.5) + Math.max(6, Number(lh.lipThick) || 27),
      holeOffset: Math.max(0, Number(lh.holeOffset) || 9),
      endSetback: Math.max(10, Number(lh.endSetback) || 80),
      clearance: Number(lh.clearance ?? 0.3)
    };
  }

  function applyManualOffset(it) {
    const ov = state.manualOffsets[it.id];
    if (!ov) return it;
    const rot = ov.rot ? 90 : 0;
    return {
      ...it,
      x: ov.x,
      y: ov.y,
      rot,
      w: rot ? it.h : it.w,
      h: rot ? it.w : it.h
    };
  }

    function computeShelves() {
    const data = buildShelvesGeometry(params);
    const bpThick = Number(params.slats?.bpThick || 18);
    const bpEnabled = params.slats?.backplate !== false;
    const sheetW = Number(params.sheet?.width || 2440);
    const sheetH = Number(params.sheet?.height || 1220);
    const margin = Number(document.getElementById('nestMargin')?.value ?? params.nesting?.margin ?? 25);
    const gap = Number(document.getElementById('nestGap')?.value ?? params.nesting?.gap ?? 15);
    const usableW = Math.max(200, sheetW - margin * 2);
    const usableH = Math.max(200, sheetH - margin * 2);

    const lh = params.lhook || {};
    const hookOn = Boolean(lh.enabled);
    const isHook = (lh.type || 'lhook') === 'lhook';
    const hkCount = Math.max(1, Number(lh.count || 2));
    const hw = Math.max(15, Number(lh.width || 50));
    const clr = Number(lh.clearance ?? 0.5);
    const lip = Math.max(6, Number(lh.lip || 33));
    const lipThick = Math.max(6, Number(lh.lipThick || 27));
    const neck = bpThick + clr;
    const slatThick = Number(params.shelves?.thick || 18);
    const slotLen = hw + clr + (isHook ? lip * 1.15 : 0);
    const slotThick = slatThick + clr;

    const edgeMarginY = 10;
    const minGapY = 18;
    const minSpanY = data.slices.length
      ? Math.min(...data.slices.map((s) => s.yTop - s.yBot))
      : 0;
    const globalAvailY = Math.max(0, minSpanY - edgeMarginY * 2);
    const useHook = isHook && globalAvailY >= 52;
    const globalSlotLen = Math.min(slotLen, Math.max(24, globalAvailY));
    const globalLip = useHook ? Math.min(lip, globalSlotLen * 0.35) : 0;
    const globalHw = Math.max(16, Math.min(hw, globalSlotLen - clr - (useHook ? globalLip * 1.1 : 0)));
    const maxGlobalFit = Math.floor((globalAvailY + minGapY) / (globalSlotLen + minGapY));
    const globalCount = globalAvailY >= 24 ? Math.max(1, Math.min(hkCount, maxGlobalFit)) : 0;

    // Собираем детали: сначала все ламели, потом фигурный задник
    const parts = [];
    const bpHolesLocal = [];
    const padX = 10;
    const totalLen = data.length;
    const firstS = data.slices[0];
    const lastS = data.slices[data.slices.length - 1];
    const bpMinX = firstS ? (firstS.x - totalLen / 2) - firstS.thick - padX : -totalLen / 2 - padX;
    const bpMaxX = lastS ? (lastS.x - totalLen / 2) + padX : totalLen / 2 + padX;
    const bpW = bpMaxX - bpMinX;
    const yMinAll = data.slices.length ? Math.min(...data.slices.map((s) => s.yBot)) : -100;
    const yMaxAll = data.slices.length ? Math.max(...data.slices.map((s) => s.yTop)) : 100;
    const bpH = Math.max(60, yMaxAll - yMinAll);

    data.slices.forEach((sl, idx) => {
      const h = Math.max(40, sl.yTop - sl.yBot);
      const w = Math.max(40, sl.depth + (hookOn && globalCount > 0 ? neck + (useHook ? lipThick : 0) : 0));
      const sliceX = sl.x - totalLen / 2;
      const slotCenterX = sliceX - sl.thick / 2;

      if (hookOn && globalCount > 0) {
        const minCenter = sl.yBot + edgeMarginY + globalSlotLen / 2;
        const maxCenter = sl.yTop - edgeMarginY - globalSlotLen / 2;
        for (let k = 0; k < globalCount; k++) {
          const frac = globalCount > 1 ? k / (globalCount - 1) : 0.5;
          const hy = minCenter + (maxCenter - minCenter) * frac;
          bpHolesLocal.push({
            x: slotCenterX - bpMinX,
            y: hy - yMinAll,
            w: slotThick,
            h: globalSlotLen
          });
        }
      }

      // Строим простой профиль глубины (спинка -> полка -> нижний киль) для наглядной отрисовки
      const prof = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        // плавное сужение от полки к нижнему краю киля
        const k = f < 0.25 ? 1.0 : Math.max(0.18, 1.0 - Math.pow((f - 0.25) / 0.75, 1.3));
        prof.push(sl.depth * k);
      }

      parts.push({
        id: `Shelf #${idx + 1}`,
        label: `S${idx + 1}`,
        w: h,
        h: w,
        bodyH: sl.depth,
        rot: false,
        profile: prof,
        isBackplate: false,
        slice: sl,
        hookMeta: { hookOn, useHook, globalCount, globalSlotLen, globalLip, globalHw, neck, lipThick, clr }
      });
    });

    if (bpEnabled && data.slices.length > 2) {
      parts.push({
        id: 'Backplate',
        label: 'BP',
        w: bpW,
        h: bpH,
        isBackplate: true,
        slots: bpHolesLocal.map((h) => ({ x: h.x - h.w / 2, y: h.y - h.h / 2, w: h.w, h: h.h })),
        contour: [
          { x: 0, y: firstS.yTop - yMinAll },
          ...data.slices.map((s) => ({ x: (s.x - totalLen / 2) - bpMinX, y: s.yTop - yMinAll })),
          { x: bpW, y: lastS.yTop - yMinAll },
          { x: bpW, y: lastS.yBot - yMinAll },
          ...[...data.slices].reverse().map((s) => ({ x: (s.x - totalLen / 2) - bpMinX, y: s.yBot - yMinAll })),
          { x: 0, y: firstS.yBot - yMinAll }
        ],
        bpMinX,
        yMinAll,
        slices: data.slices,
        totalLen,
        padX
      });
    }

    // Простая строчная раскладка по листам с учётом margin и gap
    const sheets = [[]];
    let curX = margin;
    let curY = margin;
    let rowH = 0;
    let totalPath = 0;
    let usedArea = 0;

    for (const p of parts) {
      if (curX + p.w > margin + usableW && curX > margin) {
        curX = margin;
        curY += rowH + gap;
        rowH = 0;
      }
      if (curY + p.h > margin + usableH && sheets[sheets.length - 1].length > 0) {
        sheets.push([]);
        curX = margin;
        curY = margin;
        rowH = 0;
      }
      sheets[sheets.length - 1].push({
        ...p,
        x: curX,
        y: curY
      });
      curX += p.w + gap;
      rowH = Math.max(rowH, p.h);
      totalPath += 2 * (p.w + p.h);
      usedArea += p.w * p.h;
    }

    const totalSheetArea = sheets.length * sheetW * sheetH;
    const yieldPct = totalSheetArea > 0 ? Math.round((usedArea / totalSheetArea) * 100) : 0;

    if (typeof state !== 'undefined') {
      state.sheets = sheets;
      state.sheetIdx = Math.min(state.sheetIdx || 0, Math.max(0, sheets.length - 1));
      state.stats = {
        yieldPct,
        pathM: (totalPath / 1000).toFixed(1),
        timeMin: Math.max(1, Math.round(totalPath / 3500))
      };
    }

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('nest-yield', `${yieldPct}%`);
    setTxt('nest-path', `${(totalPath / 1000).toFixed(1)} м`);
    setTxt('nest-time', `${Math.max(1, Math.round(totalPath / 3500))} м`);
    setTxt('sheet-pager', `Лист #${(typeof state !== 'undefined' ? state.sheetIdx : 0) + 1} / ${sheets.length}`);

    if (typeof syncLayoutExport === 'function') syncLayoutExport();
    if (typeof renderMini === 'function') renderMini();
    if (typeof renderBig === 'function') renderBig();
  }

  function compute() {
    if (params?.mode === 'shelves') { return computeShelves(); }
    const sheetW = Math.max(300, params.sheet.width);
    const sheetH = Math.max(300, params.sheet.height);
    const gap = Number(document.getElementById('nestGap')?.value || 15);
    const margin = Number(document.getElementById('nestMargin')?.value || 25);
    const feedRate = Number(document.getElementById('feedRate')?.value || 4500);

    const isHoriz = params.slats.orientation === 'horizontal';
    const slatLen = isHoriz ? (params.wall.width - 40) : (params.wall.height - 40);
    const span = isHoriz ? (params.wall.height - 40) : (params.wall.width - 40);
    const count = Math.max(1, Math.floor(span / Math.max(10, params.slats.spacing)) + 1);

    const baseD = params.wall.baseDepth ?? 50;
    const maxD = Math.max(baseD + 5, params.wall.maxDepth ?? 85);
    const usableW = Math.max(50, sheetW - margin * 2);

    const hk = getHookCfg();
    const hookExtraH = hk.enabled ? hk.depth : 0;

    const parts = [];
    const steps = 40;
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      const profile = [];
      let maxH = baseD;
      for (let s = 0; s <= steps; s++) {
        const p = s / steps;
        const u = isHoriz ? p : t;
        const v = isHoriz ? t : p;
        const hNorm = sampleFn(u, v);
        const depthMm = baseD + hNorm * (maxD - baseD);
        profile.push(depthMm);
        if (depthMm > maxH) maxH = depthMm;
      }
      // Высота детали включает вылет крюка (hookExtraH), чтобы детали не наезжали друг на друга
      parts.push({
        id: i + 1,
        w: Math.min(slatLen, usableW),
        h: maxH + hookExtraH,
        bodyH: maxH,
        profile
      });
    }

    if (state.mode === 'dense') {
      parts.sort((a, b) => b.h - a.h);
    }

    const sheets = [[]];
    let x = margin, y = margin, rowH = 0;
    let totalArea = 0, totalPerimeter = 0;

    for (const p of parts) {
      if (x + p.w > sheetW - margin) {
        x = margin;
        y += rowH + gap;
        rowH = 0;
      }
      if (y + p.h > sheetH - margin) {
        sheets.push([]);
        x = margin;
        y = margin;
        rowH = 0;
      }
      sheets[sheets.length - 1].push({
        id: p.id, x, y, w: p.w, h: p.h, bodyH: p.bodyH, profile: p.profile
      });
      x += p.w + gap;
      rowH = Math.max(rowH, p.h);
      totalArea += p.w * p.h;
      totalPerimeter += 2 * (p.w + p.h);
    }

    // === Отдельный лист «Задняя панель (BP)» с точными пазами под крюки ===
    const bpSlots = [];
    if (hk.enabled) {
      const slotThick = params.slats.thickness + hk.clearance;
      const isHook = hk.type === 'lhook';
      const slotLen = hk.width + hk.clearance + (isHook ? hk.lip : 0);
      const marginSide = 20;
      const usableSpan = Math.max(20, slatLen - hk.endSetback * 2);

      for (let i = 0; i < count; i++) {
        for (let k = 0; k < hk.count; k++) {
          const offsetAlong = hk.endSetback + (usableSpan * k) / Math.max(1, hk.count - 1);
          const cx = isHoriz ? (marginSide + offsetAlong) : (marginSide + i * params.slats.spacing + hk.holeOffset);
          const cy = isHoriz ? (marginSide + i * params.slats.spacing + hk.holeOffset) : (marginSide + offsetAlong);
          const w = isHoriz ? slotLen : slotThick;
          const h = isHoriz ? slotThick : slotLen;
          bpSlots.push({ x: cx - w / 2, y: cy - h / 2, w, h });
        }
      }
    }

    sheets.push([{
      id: 'BP',
      isBackplate: true,
      x: margin,
      y: margin,
      w: params.wall.width,
      h: params.wall.height,
      slots: bpSlots
    }]);

    state.sheets = sheets;
    state.lastSlatLen = slatLen;
    state.lastSlatW = maxD;
    if (state.currentSheet >= sheets.length) state.currentSheet = sheets.length - 1;
    if (state.currentSheet < 0) state.currentSheet = 0;

    const slatSheetCount = Math.max(1, sheets.length - 1);
    const yieldPct = Math.min(99, (totalArea / (slatSheetCount * sheetW * sheetH)) * 100);
    const pathM = totalPerimeter / 1000;
    const timeMin = (totalPerimeter / Math.max(500, feedRate)) * 1.25;

    const elYield = document.getElementById('ns-yield');
    const elPath = document.getElementById('ns-path');
    const elTime = document.getElementById('ns-time');
    if (elYield) elYield.textContent = yieldPct.toFixed(0) + '%';
    if (elPath) elPath.textContent = pathM.toFixed(1) + ' м';
    if (elTime) elTime.textContent = Math.max(1, Math.round(timeMin)) + ' м';

    const curLabel = state.currentSheet === sheets.length - 1
      ? 'Задняя панель (BP)'
      : 'Лист #' + (state.currentSheet + 1) + ' / ' + slatSheetCount;
    const lbl = document.getElementById('sheet-pager-label');
    if (lbl) lbl.textContent = curLabel;

    syncLayoutExport();
    renderMini();
    renderLabelPreview();
    if (state.open) renderBig();
  }

  function syncLayoutExport() {
    params.layout = state.sheets.flatMap((sh, sIdx) =>
      sh.map(raw => {
        const it = applyManualOffset(raw);
        return {
          id: it.id,
          sheet: sIdx,
          isBackplate: Boolean(it.isBackplate),
          x: Math.round(it.x * 10) / 10,
          y: Math.round(it.y * 10) / 10,
          w: Math.round(it.w * 10) / 10,
          h: Math.round(it.h * 10) / 10,
          rot: it.rot || 0,
          slots: it.slots || undefined,
          bodyH: it.bodyH || undefined,
          label: it.label || undefined,
          profile: it.profile || undefined,
          hookMeta: it.hookMeta || undefined,
          contour: it.contour || undefined
        };
      })
    );
  }

  function drawHooksOnHorizontalEdge(ctx, px, baseY, lenMm, scale, hk) {
    const usableSpan = Math.max(20, lenMm - hk.endSetback * 2);
    const hw = hk.width * scale;
    const neck = hk.neck * scale;        // Прорезь строго под толщину задней стенки + зазор ЛКП
    const lip = hk.lip * scale;          // Вылет носика
    const lipH = hk.lipThick * scale;    // Толщина самого носика
    const isHook = hk.type === 'lhook';
    const hd = isHook ? (neck + lipH) : neck; // Для прямого шипа вылет = толщина задней панели + зазор

    for (let k = hk.count - 1; k >= 0; k--) {
      const offsetAlong = hk.endSetback + (usableSpan * k) / Math.max(1, hk.count - 1);
      const cx = px + offsetAlong * scale;
      const rx = cx + hw / 2;
      const lx = cx - hw / 2;

      ctx.lineTo(rx, baseY);
      if (isHook) {
        // L-Hook (крюк с носиком)
        ctx.lineTo(rx, baseY + neck);
        ctx.lineTo(rx + lip, baseY + neck);
        ctx.lineTo(rx + lip, baseY + hd);
        ctx.lineTo(lx, baseY + hd);
      } else {
        // Прямой шип «папа–мама» (папа на ламели, мама-паз в панели)
        ctx.lineTo(rx, baseY + hd);
        ctx.lineTo(lx, baseY + hd);
      }
      ctx.lineTo(lx, baseY);
    }
  }

  function drawPart(ctx, it, ox, oy, scale, fill, stroke, lineW) {
    const px = ox + it.x * scale;
    const py = oy + it.y * scale;

    if (it.isBackplate) {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.08)';
      ctx.strokeStyle = '#c2410c';
      ctx.lineWidth = lineW;
      if (it.contour && it.contour.length > 2) {
        ctx.beginPath();
        ctx.moveTo(px + it.contour[0].x * scale, py + it.contour[0].y * scale);
        for (let i = 1; i < it.contour.length; i++) {
          ctx.lineTo(px + it.contour[i].x * scale, py + it.contour[i].y * scale);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(px, py, it.w * scale, it.h * scale);
        ctx.strokeRect(px, py, it.w * scale, it.h * scale);
      }
      if (it.slots?.length) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 1.2;
        for (const sl of it.slots) {
          ctx.fillRect(px + sl.x * scale, py + sl.y * scale, sl.w * scale, sl.h * scale);
          ctx.strokeRect(px + sl.x * scale, py + sl.y * scale, sl.w * scale, sl.h * scale);
        }
      }
      return;
    }

    const prof = it.profile;
    const hk = getHookCfg();
    const hm = it.hookMeta;
    const isShelf = Boolean(hm);
    const bodyH = it.bodyH || (it.rot ? it.w : it.h);

    ctx.save();
    // При повороте на 90° рисуем ту же самую геометрию через трансформацию canvas,
    // чтобы деталь не растягивалась и не теряла крюки (и для реек, и для полок)
    const len = it.rot ? it.h : it.w;
    if (it.rot) {
      ctx.translate(px + it.w * scale, py);
      ctx.rotate(Math.PI / 2);
    } else {
      ctx.translate(px, py);
    }

    ctx.beginPath();
    if (!prof || prof.length < 2) {
      ctx.rect(0, 0, len * scale, (it.rot ? it.w : it.h) * scale);
    } else if (isShelf) {
      // Полка-нервюра: ровная тыльная кромка с L-Hook снизу, профиль волны сверху
      const hookOff = (hm.hookOn && hm.globalCount > 0)
        ? (hm.neck + (hm.useHook ? hm.lipThick : 0))
        : 0;
      const shelfH = it.bodyH || ((it.rot ? it.w : it.h) - hookOff);
      const baseY = shelfH * scale;

      ctx.moveTo(0, baseY);
      for (let s = 0; s < prof.length; s++) {
        const sx = (s / (prof.length - 1)) * len * scale;
        ctx.lineTo(sx, baseY - prof[s] * scale);
      }
      ctx.lineTo(len * scale, baseY);

      if (hm.hookOn && hm.globalCount > 0) {
        const edgeMarginY = 10;
        const minC = edgeMarginY + hm.globalSlotLen / 2;
        const maxC = len - edgeMarginY - hm.globalSlotLen / 2;
        const centers = [];
        for (let k = 0; k < hm.globalCount; k++) {
          const frac = hm.globalCount > 1 ? k / (hm.globalCount - 1) : 0.5;
          centers.push(minC + (maxC - minC) * frac);
        }
        centers.sort((a, b) => b - a);
        for (const cy of centers) {
          const x1 = cy - hm.globalSlotLen / 2 + hm.clr;
          const x0 = x1 + hm.globalHw;
          if (hm.useHook) {
            // Классический L-Hook: шейка вниз (neck) + зацеп в сторону (globalLip)
            ctx.lineTo(x0 * scale, baseY);
            ctx.lineTo(x0 * scale, baseY + hm.neck * scale);
            ctx.lineTo((x0 + hm.globalLip) * scale, baseY + hm.neck * scale);
            ctx.lineTo((x0 + hm.globalLip) * scale, baseY + (hm.neck + hm.lipThick) * scale);
            ctx.lineTo(x1 * scale, baseY + (hm.neck + hm.lipThick) * scale);
            ctx.lineTo(x1 * scale, baseY);
          } else {
            ctx.lineTo(x0 * scale, baseY);
            ctx.lineTo(x0 * scale, baseY + hm.neck * scale);
            ctx.lineTo(x1 * scale, baseY + hm.neck * scale);
            ctx.lineTo(x1 * scale, baseY);
          }
        }
      }
      ctx.closePath();
    } else {
      // Обычная рейка стены
      const baseY = bodyH * scale;
      ctx.moveTo(0, baseY);
      for (let s = 0; s < prof.length; s++) {
        const sx = (s / (prof.length - 1)) * len * scale;
        ctx.lineTo(sx, baseY - prof[s] * scale);
      }
      ctx.lineTo(len * scale, baseY);
      if (hk.enabled) {
        drawHooksOnHorizontalEdge(ctx, 0, baseY, len, scale, hk);
      }
      ctx.closePath();
    }

    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineW;
    ctx.stroke();
    ctx.restore();
  }

  function renderMini() {
    const c = document.getElementById('nest-canvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);

    const sheetW = params.sheet.width;
    const sheetH = params.sheet.height;
    const margin = Number(document.getElementById('nestMargin')?.value || 25);
    const pad = 10;
    const scale = Math.min((c.width - pad * 2) / sheetW, (c.height - pad * 2) / sheetH);
    const ox = (c.width - sheetW * scale) / 2;
    const oy = (c.height - sheetH * scale) / 2;

    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 1;
    ctx.fillRect(ox, oy, sheetW * scale, sheetH * scale);
    ctx.strokeRect(ox, oy, sheetW * scale, sheetH * scale);

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#f59e0b';
    ctx.strokeRect(ox + margin * scale, oy + margin * scale, (sheetW - margin * 2) * scale, (sheetH - margin * 2) * scale);
    ctx.restore();

    const items = state.sheets[state.currentSheet] || [];
    for (const raw of items) {
      drawPart(ctx, applyManualOffset(raw), ox, oy, scale, 'rgba(234,88,12,0.22)', '#ea580c', 1);
    }
  }

  function renderLabelPreview() {
    const c = document.getElementById('label-canvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);

    ctx.beginPath();
    ctx.moveTo(16, c.height - 18);
    for (let x = 16; x <= c.width - 16; x += 6) {
      const u = (x - 16) / (c.width - 32);
      ctx.lineTo(x, 26 + Math.sin(u * Math.PI * 3) * 8);
    }
    ctx.lineTo(c.width - 16, c.height - 18);
    ctx.closePath();
    ctx.fillStyle = '#fff7ed';
    ctx.fill();
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const showNum = document.getElementById('lblShowNum')?.checked;
    const showDim = document.getElementById('lblShowDim')?.checked;
    const scale = Number(document.getElementById('labelScale')?.value || 1.0);
    const parts = [];
    if (showNum) parts.push('Slat #1');
    if (showDim) parts.push(Math.round(state.lastSlatLen) + '×' + Math.round(state.lastSlatW));
    const text = parts.join('  ');

    if (text) {
      ctx.fillStyle = '#1f2937';
      ctx.font = 'bold ' + Math.round(12 * scale) + 'px sans-serif';
      ctx.textBaseline = 'middle';
      let tx = c.width / 2;
      if (state.align === 'left') { ctx.textAlign = 'left'; tx = 26; }
      else if (state.align === 'right') { ctx.textAlign = 'right'; tx = c.width - 26; }
      else { ctx.textAlign = 'center'; }
      ctx.fillText(text, tx, c.height / 2 + 6);
    }
  }

  function getBigTransform(canvas) {
    const sheetW = params.sheet.width;
    const sheetH = params.sheet.height;
    const baseScale = Math.min((canvas.width - 80) / sheetW, (canvas.height - 80) / sheetH);
    const scale = Math.max(0.05, baseScale * state.zoom);
    return {
      scale,
      ox: (canvas.width - sheetW * scale) / 2 + state.panX,
      oy: (canvas.height - sheetH * scale) / 2 + state.panY
    };
  }

  function updateInfoCard(part) {
    const card = document.getElementById('part-info-card');
    if (!card) return;
    if (!part) { card.classList.remove('show'); return; }
    card.classList.add('show');
    document.getElementById('pic-title').textContent = part.isBackplate ? 'Задняя панель (BP)' : ('Планка #' + part.id);
    document.getElementById('pic-sheet').textContent = part.isBackplate ? 'Отдельный лист' : ('Лист #' + (state.currentSheet + 1));
    document.getElementById('pic-len').textContent = Math.round(Math.max(part.w, part.h)) + ' мм';
    document.getElementById('pic-w').textContent = Math.round(Math.min(part.w, part.h)) + ' мм';
    document.getElementById('pic-xy').textContent = Math.round(part.x) + ' / ' + Math.round(part.y);
    document.getElementById('pic-rot').textContent = (part.rot || 0) + '°';
    document.getElementById('pic-path').textContent = ((2 * (part.w + part.h)) / 1000).toFixed(2) + ' м';
    document.getElementById('pic-thick').textContent = params.slats.thickness + ' мм';
  }

  function renderBig() {
    const canvas = document.getElementById('big-nest-canvas');
    const wrap = document.getElementById('big-nest-wrap');
    if (!state.open || !canvas || !wrap) return;

    const rect = wrap.getBoundingClientRect();
    canvas.width = Math.max(200, Math.floor(rect.width));
    canvas.height = Math.max(200, Math.floor(rect.height));

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const { scale, ox, oy } = getBigTransform(canvas);
    const sheetW = params.sheet.width;
    const sheetH = params.sheet.height;
    const margin = Number(document.getElementById('nestMargin')?.value || 25);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 1.5;
    ctx.fillRect(ox, oy, sheetW * scale, sheetH * scale);
    ctx.strokeRect(ox, oy, sheetW * scale, sheetH * scale);

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#f59e0b';
    ctx.strokeRect(ox + margin * scale, oy + margin * scale, (sheetW - margin * 2) * scale, (sheetH - margin * 2) * scale);
    ctx.restore();

    const rawItems = state.sheets[state.currentSheet] || [];
    let selectedPart = null;

    for (const raw of rawItems) {
      const it = applyManualOffset(raw);
      const isSel = it.id === state.selectedId;
      if (isSel) selectedPart = it;

      drawPart(
        ctx, it, ox, oy, scale,
        isSel ? 'rgba(234,88,12,0.34)' : 'rgba(234,88,12,0.16)',
        isSel ? '#c2410c' : '#ea580c',
        isSel ? 2.2 : 1
      );

      const px = ox + it.x * scale;
      const py = oy + it.y * scale;
      const pw = it.w * scale;
      const ph = (it.bodyH || it.h) * scale;
      ctx.fillStyle = '#1f2937';
      const fs = Math.max(8, Math.min(13, Math.round(Math.min(pw, ph) * 0.42)));
      ctx.font = 'bold ' + fs + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        it.isBackplate ? ('Задняя панель ' + Math.round(it.w) + '×' + Math.round(it.h) + ' (' + (it.slots?.length || 0) + ' пазов)') : ('#' + it.id),
        px + pw / 2,
        py + ph / 2
      );
    }

    const slatSheets = Math.max(1, state.sheets.length - 1);
    document.getElementById('big-sheet-label').textContent = state.currentSheet === state.sheets.length - 1
      ? 'Задняя панель (BP)'
      : ('Лист #' + (state.currentSheet + 1) + ' / ' + slatSheets);
    document.getElementById('big-zoom-lbl').textContent = Math.round(state.zoom * 100) + '%';
    updateInfoCard(selectedPart);
  }

  function bindEvents() {
    document.querySelectorAll('.nest-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.nmode;
        document.querySelectorAll('.nest-mode-btn').forEach(b => b.classList.toggle('active', b === btn));
        compute();
      });
    });

    document.getElementById('btn-sheet-prev')?.addEventListener('click', () => { state.currentSheet--; state.selectedId = null; compute(); });
    document.getElementById('btn-sheet-next')?.addEventListener('click', () => { state.currentSheet++; state.selectedId = null; compute(); });
    document.getElementById('big-sheet-prev')?.addEventListener('click', () => { state.currentSheet--; state.selectedId = null; compute(); });
    document.getElementById('big-sheet-next')?.addEventListener('click', () => { state.currentSheet++; state.selectedId = null; compute(); });

    // Быстрый переход к листу «Задняя панель (BP)»
    document.getElementById('big-sheet-bp')?.addEventListener('click', () => {
      state.currentSheet = Math.max(0, state.sheets.length - 1);
      state.selectedId = null;
      compute();
    });

    document.querySelectorAll('.align-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.align = btn.dataset.align;
        document.querySelectorAll('.align-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderLabelPreview();
      });
    });

    ['nestGap', 'nestMargin', 'labelScale', 'feedRate', 'lblShowNum', 'lblShowDim'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        if (id === 'nestGap') document.getElementById('v-nestGap').textContent = document.getElementById(id).value + ' мм';
        if (id === 'nestMargin') document.getElementById('v-nestMargin').textContent = document.getElementById(id).value + ' мм';
        if (id === 'labelScale') document.getElementById('v-labelScale').textContent = Number(document.getElementById(id).value).toFixed(1) + '×';
        if (id === 'feedRate') document.getElementById('v-feedRate').textContent = document.getElementById(id).value;
        compute();
      });
    });

    const overlay = document.getElementById('sheet-overlay');
    const btn3d = document.getElementById('btn-mode-3d');
    const btnSheet = document.getElementById('btn-mode-sheet');

    btn3d?.addEventListener('click', () => {
      state.open = false;
      overlay.classList.remove('open');
      btn3d.classList.add('active');
      btnSheet.classList.remove('active');
    });
    btnSheet?.addEventListener('click', () => {
      state.open = true;
      overlay.classList.add('open');
      btnSheet.classList.add('active');
      btn3d.classList.remove('active');
      compute();
    });

    document.getElementById('big-zoom-in')?.addEventListener('click', () => { state.zoom = Math.min(4, state.zoom * 1.2); renderBig(); });
    document.getElementById('big-zoom-out')?.addEventListener('click', () => { state.zoom = Math.max(0.3, state.zoom / 1.2); renderBig(); });
    document.getElementById('big-zoom-fit')?.addEventListener('click', () => { state.zoom = 1; state.panX = 0; state.panY = 0; renderBig(); });

    document.getElementById('big-part-rot')?.addEventListener('click', () => {
      if (state.selectedId == null) return;
      const raw = (state.sheets[state.currentSheet] || []).find(p => p.id === state.selectedId);
      if (!raw || raw.isBackplate) return;
      const cur = state.manualOffsets[raw.id] || { x: raw.x, y: raw.y, rot: false };
      state.manualOffsets[raw.id] = { x: cur.x, y: cur.y, rot: !cur.rot };
      syncLayoutExport();
      renderBig();
    });

    document.getElementById('big-reset-layout')?.addEventListener('click', () => {
      state.manualOffsets = {};
      state.selectedId = null;
      syncLayoutExport();
      renderBig();
    });

    const bigCanvas = document.getElementById('big-nest-canvas');
    bigCanvas?.addEventListener('pointerdown', (e) => {
      const rect = bigCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const { scale, ox, oy } = getBigTransform(bigCanvas);
      const wx = (mx - ox) / scale;
      const wy = (my - oy) / scale;

      const rawItems = state.sheets[state.currentSheet] || [];
      let hit = null;
      for (let i = rawItems.length - 1; i >= 0; i--) {
        const it = applyManualOffset(rawItems[i]);
        if (wx >= it.x && wx <= it.x + it.w && wy >= it.y && wy <= it.y + it.h) {
          hit = it;
          break;
        }
      }

      state.lastX = e.clientX;
      state.lastY = e.clientY;
      if (hit) {
        state.selectedId = hit.id;
        state.draggingPart = { id: hit.id };
        state.panning = false;
      } else {
        state.selectedId = null;
        state.draggingPart = null;
        state.panning = true;
      }
      bigCanvas.setPointerCapture(e.pointerId);
      renderBig();
    });

    bigCanvas?.addEventListener('pointermove', (e) => {
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;

      if (state.draggingPart) {
        const { scale } = getBigTransform(bigCanvas);
        const raw = (state.sheets[state.currentSheet] || []).find(p => p.id === state.draggingPart.id);
        if (!raw) return;
        const cur = state.manualOffsets[state.draggingPart.id] || { x: raw.x, y: raw.y, rot: false };
        state.manualOffsets[state.draggingPart.id] = {
          x: cur.x + dx / scale,
          y: cur.y + dy / scale,
          rot: cur.rot
        };
        syncLayoutExport();
        renderBig();
      } else if (state.panning) {
        state.panX += dx;
        state.panY += dy;
        renderBig();
      }
    });

    bigCanvas?.addEventListener('pointerup', () => {
      state.draggingPart = null;
      state.panning = false;
    });

    bigCanvas?.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.zoom = Math.max(0.3, Math.min(4, state.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      renderBig();
    }, { passive: false });
  }

  bindEvents();
  return { compute, renderMini, renderBig };
}













