import os
import json
import math
from pathlib import Path

try:
    import ezdxf
except ImportError:
    ezdxf = None

# Подключаем core/heightmap.py если есть
try:
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.heightmap import sample_height
except Exception:
    def sample_height(u, v, params):
        freq = float(params.get("relief", {}).get("frequency", 2.5))
        return 0.5 + 0.5 * math.sin(u * math.pi * freq) * math.cos(v * math.pi * 1.5)


def _apply_relief(u, v, params):
    r = params.get("relief", {})
    uu = (1.0 - u) if r.get("flipH") else u
    vv = (1.0 - v) if r.get("flipV") else v
    h = float(sample_height(uu, vv, params))
    if r.get("invert"):
        h = 1.0 - h
    return max(0.0, min(1.0, h))


def _add_dogbone_rect_slot(x, y, w, h, tool_d):
    """
    Возвращает вершины (x, y, bulge) замкнутого прямоугольного паза
    с истинными полукруглыми dogbone-выборками (ARC / bulge) во всех 4 углах.
    """
    r = max(1.0, float(tool_d) / 2.0)
    # Расстояние от угла до точки касания дуги со стороной паза
    d = min(r * 1.41421356, min(w, h) * 0.45)
    # Для полукруглой выборки наружу (против часовой стрелки) bulge = -1.0
    b = 1.0
    return [
        (x + d, y, 0.0),
        (x + w - d, y, b),        # нижний-правый dogbone
        (x + w, y + d, 0.0),
        (x + w, y + h - d, b),    # верхний-правый dogbone
        (x + w - d, y + h, 0.0),
        (x + d, y + h, b),        # верхний-левый dogbone
        (x, y + h - d, 0.0),
        (x, y + d, b),            # нижний-левый dogbone
    ]

def _circle_from_3_points(p1, p2, p3):
    x1, y1 = p1
    x2, y2 = p2
    x3, y3 = p3
    d = 2.0 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2))
    if abs(d) < 1e-9:
        return None
    cx = ((x1*x1 + y1*y1)*(y2 - y3) + (x2*x2 + y2*y2)*(y3 - y1) + (x3*x3 + y3*y3)*(y1 - y2)) / d
    cy = ((x1*x1 + y1*y1)*(x3 - x2) + (x2*x2 + y2*y2)*(x1 - x3) + (x3*x3 + y3*y3)*(x2 - x1)) / d
    return cx, cy, math.hypot(x1 - cx, y1 - cy)


def _calc_bulge(p1, p2, pm):
    c = _circle_from_3_points(p1, pm, p2)
    if c is None:
        return 0.0
    cx, cy, r = c
    if r > 1e6:
        return 0.0
    a1 = math.atan2(p1[1] - cy, p1[0] - cx)
    am = math.atan2(pm[1] - cy, pm[0] - cx)
    a2 = math.atan2(p2[1] - cy, p2[0] - cx)
    norm = lambda a: (a + 2.0 * math.pi) % (2.0 * math.pi)
    da = norm(a2 - a1)
    dm = norm(am - a1)
    sweep = da if dm <= da else -(2.0 * math.pi - da)
    return math.tan(sweep / 4.0)


def _fit_points_to_arcs_xyseb(points, tol=0.15):
    """Превращает ломаную в вершины (x, y, 0, 0, bulge) для ezdxf LWPOLYLINE."""
    n = len(points)
    if n < 3:
        return [(p[0], p[1], 0.0, 0.0, 0.0) for p in points]
    res = []
    i = 0
    while i < n - 1:
        best_j = i + 1
        best_bulge = 0.0
        j = i + 2
        while j < n:
            p1, p2, pm = points[i], points[j], points[(i + j) // 2]
            c = _circle_from_3_points(p1, pm, p2)
            if c is None:
                dx, dy = p2[0] - p1[0], p2[1] - p1[1]
                L = math.hypot(dx, dy)
                if L < 1e-9:
                    j += 1
                    continue
                err = max(abs(dy*p[0] - dx*p[1] + p2[0]*p1[1] - p2[1]*p1[0]) / L for p in points[i+1:j])
                if err <= tol:
                    best_j, best_bulge = j, 0.0
                    j += 1
                    continue
                break
            cx, cy, r = c
            err = max(abs(math.hypot(p[0] - cx, p[1] - cy) - r) for p in points[i+1:j])
            if err <= tol:
                best_j, best_bulge = j, _calc_bulge(p1, p2, pm)
                j += 1
            else:
                break
        res.append((points[i][0], points[i][1], 0.0, 0.0, best_bulge))
        i = best_j
    res.append((points[-1][0], points[-1][1], 0.0, 0.0, 0.0))
    return res

def _build_slat_polygon(x0, y0, length, base_d, max_d, t_norm, is_horiz, lhook, bp_thick, steps=160):
    """
    Возвращает замкнутый контур ламели (список (x, y)) в мм
    с волнистым профилем сверху и крюками L-Hook / прямыми шипами снизу.
    """
    top_pts = []
    # Верхний волнистый профиль (слева направо)
    for s in range(steps + 1):
        p = s / steps
        u = p if is_horiz else t_norm
        v = t_norm if is_horiz else p
        depth = base_d + _apply_relief(u, v, _current_params) * (max_d - base_d)
        top_pts.append((x0 + p * length, y0 + depth))

    pts = []
    # Правая сторона вниз до тыльной кромки (y = y0)
    pts.append((x0 + length, y0))

    # Тыльная кромка (справа налево) с крюками L-Hook или прямыми шипами «папа–мама»
    if lhook and lhook.get("enabled"):
        h_type = lhook.get("type", "lhook")
        h_count = max(2, int(lhook.get("count", 2)))
        hw = float(lhook.get("width", 50))
        lip = float(lhook.get("lip", 33))
        lip_h = float(lhook.get("lipThick", 27))
        clr = float(lhook.get("clearance", 0.5))
        end_setback = float(lhook.get("endSetback", 80))

        # Шейка строго равна толщине задней панели + зазор ЛКП
        neck = float(bp_thick) + clr
        is_hook = (h_type == "lhook")
        hd = (neck + lip_h) if is_hook else neck

        usable_span = max(20.0, length - end_setback * 2.0)
        for k in range(h_count - 1, -1, -1):
            offset = end_setback + (usable_span * k) / max(1, h_count - 1)
            cx = x0 + offset
            rx = cx + hw / 2.0
            lx = cx - hw / 2.0
            pts.append((rx, y0))
            if is_hook:
                # L-Hook (крюк с носиком вправо + dogbone в углу шейки)
                use_db = bool(lhook.get("dogbones", False))
                # Чистый внутренний угол 90° (без треугольного зубца)
                pts.append((rx, y0 - neck))
                pts.append((rx + lip, y0 - neck))
                pts.append((rx + lip, y0 - hd))
                pts.append((lx, y0 - hd))
            else:
                # Прямой шип «папа–мама»
                pts.append((rx, y0 - hd))
                pts.append((lx, y0 - hd))
            pts.append((lx, y0))

    pts.append((x0, y0))
    top_arc_verts = _fit_points_to_arcs_xyseb(top_pts, tol=0.15)
    back_verts = [(p[0], p[1], 0.0, 0.0, 0.0) for p in pts]
    return top_arc_verts + back_verts


_current_params = {}


def export_wall_dxf(params: dict, out_path: str | None = None) -> str:
    if params.get("mode") == "shelves":
        return export_shelves_dxf(params, out_path)
    global _current_params
    _current_params = params

    if ezdxf is None:
        raise RuntimeError("Не установлен ezdxf. Установи через: py -m pip install ezdxf")

    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 4      # 4 = Millimeters (мм)
    doc.header["$MEASUREMENT"] = 1   # 1 = Metric
    doc.header["$INSUNITS"] = 4     # 4 = миллиметры (чтобы Aspire / ArtCAM не умножали на 1000)
    doc.header["$MEASUREMENT"] = 1  # 1 = метрическая система
    msp = doc.modelspace()

    # Создаём стандартные слои для ArtCAM / Vectric Aspire
    doc.layers.add("CUT", color=1)        # Красный — контуры ламелей с крюками
    doc.layers.add("ENGRAVE", color=5)    # Синий — номера деталей
    doc.layers.add("BACKPLATE", color=3)  # Зелёный — задняя панель и пазы
    doc.layers.add("SHEET", color=8)      # Серый — границы листа

    sheet_w = float(params.get("sheet", {}).get("width", 3000))
    sheet_h = float(params.get("sheet", {}).get("height", 2000))
    wall = params.get("wall", {})
    wall_w = float(wall.get("width", 1500))
    wall_h = float(wall.get("height", 900))
    base_d = float(wall.get("baseDepth", 50))
    max_d = float(wall.get("maxDepth", 85))
    bp_thick = float(wall.get("backplateThickness", 21))

    slats = params.get("slats", {})
    is_horiz = slats.get("orientation", "horizontal") == "horizontal"
    spacing = max(10.0, float(slats.get("spacing", 50)))
    slat_len = (wall_w - 40.0) if is_horiz else (wall_h - 40.0)
    span = (wall_h - 40.0) if is_horiz else (wall_w - 40.0)
    count = max(1, int(span // spacing) + 1)

    lhook = params.get("lhook", {})
    layout = params.get("layout", [])

    # 1. Группируем элементы из params.layout по листам
    sheets_map = {}
    for item in layout:
        s_idx = int(item.get("sheet", 0))
        sheets_map.setdefault(s_idx, []).append(item)

    sheet_gap_x = sheet_w + 150.0

    # Если layout пришёл из фронтенда — строим строго по ручным/расчётным координатам
    if sheets_map:
        for s_idx, items in sorted(sheets_map.items()):
            ox = s_idx * sheet_gap_x
            # Рамка листа
            msp.add_lwpolyline(
                [(ox, 0), (ox + sheet_w, 0), (ox + sheet_w, sheet_h), (ox, sheet_h)],
                close=True,
                dxfattribs={"layer": "SHEET"}
            )
            for it in items:
                if it.get("isBackplate"):
                    bx = ox + float(it.get("x", 25))
                    by = float(it.get("y", 25))
                    bw = float(it.get("w", wall_w))
                    bh = float(it.get("h", wall_h))
                    # Внешний контур задней панели
                    msp.add_lwpolyline(
                        [(bx, by), (bx + bw, by), (bx + bw, by + bh), (bx, by + bh)],
                        close=True,
                        dxfattribs={"layer": "BACKPLATE"}
                    )
                    # Все пазы под крюки / шипы
                    for sl in it.get("slots", []):
                        sx = bx + float(sl["x"])
                        sy = by + float(sl["y"])
                        sw = float(sl["w"])
                        sh = float(sl["h"])
                        use_dogbones = bool(lhook.get("dogbones", False))
                        tool_d = float(params.get("cnc", {}).get("toolDiameter", params.get("sheet", {}).get("kerf", 6.0)))
                        slot_pts = (
                            _add_dogbone_rect_slot(sx, sy, sw, sh, tool_d)
                            if use_dogbones
                            else [
                                (sx, sy, 0.0),
                                (sx + sw, sy, 0.0),
                                (sx + sw, sy + sh, 0.0),
                                (sx, sy + sh, 0.0),
                            ]
                        )
                        msp.add_lwpolyline(
                            slot_pts,
                            format="xyb",
                            close=True,
                            dxfattribs={"layer": "BACKPLATE"}
                        )
                    msp.add_text(
                        f"BP {int(bw)}x{int(bh)}",
                        height=20,
                        dxfattribs={"layer": "ENGRAVE"}
                    ).set_placement((bx + bw / 2.0, by + bh / 2.0))
                else:
                    part_id = int(it.get("id", 1))
                    t_norm = (part_id - 1) / max(1, count - 1) if count > 1 else 0.5
                    px = ox + float(it.get("x", 25))
                    py = float(it.get("y", 25))
                    hook_offset = (bp_thick + float(lhook.get("clearance", 0.5)) + (float(lhook.get("lipThick", 27)) if lhook.get("type") == "lhook" else 0.0)) if lhook.get("enabled") else 0.0
                    poly = _build_slat_polygon(
                        px, py + hook_offset, slat_len, base_d, max_d, t_norm, is_horiz, lhook, bp_thick
                    )
                    msp.add_lwpolyline(poly, format='xyseb', close=True, dxfattribs={"layer": "CUT"})
                    msp.add_text(
                        f"#{part_id}",
                        height=14,
                        dxfattribs={"layer": "ENGRAVE"}
                    ).set_placement((px + slat_len / 2.0, py + hook_offset + base_d / 2.0))

    if out_path is None:
        out_path = str(Path(__file__).resolve().parent / "wall_slats.dxf")
    doc.saveas(out_path)
    return out_path


if __name__ == "__main__":
    default_out = str(Path(__file__).resolve().parent / "wall_slats.dxf")
    print("DXF module ready ->", default_out)

def build_slats_dxf(params: dict, out_path: str | None = None) -> str:
    return export_wall_dxf(params, out_path)









def export_shelves_dxf(params: dict, out_path: str | None = None) -> str:
    """Экспорт параметрических полок и фигурного задника с dogbone-пазами в DXF."""
    import math
    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 4      # 4 = Millimeters (мм)
    doc.header["$MEASUREMENT"] = 1   # 1 = Metric
    msp = doc.modelspace()
    doc.layers.add("SLATS", color=1)      # Красный — ламели полок
    doc.layers.add("BACKPLATE", color=3)  # Зелёный — задняя панель и пазы
    doc.layers.add("LABELS", color=2)     # Жёлтый — подписи деталей

    shelves = params.get("shelves", {})
    slats_cfg = params.get("slats", {})
    lhook = params.get("lhook", {})
    cnc = params.get("cnc", {})
    sheet = params.get("sheet", {})

    tool_d = float(cnc.get("toolDiameter", sheet.get("kerf", 6.0)))
    use_dogbones = bool(lhook.get("dogbones", False))
    hook_on = bool(lhook.get("enabled", False))

    # Берём уже разложенные детали с холста раскроя (если переданы)
    layout = params.get("layout")
    if isinstance(layout, dict):
        sheets = layout.get("sheets") or []
    elif isinstance(layout, list):
        # Поддерживаем и список листов [[it, ...]], и плоский список деталей [it, ...]
        sheets = layout if (layout and isinstance(layout[0], list)) else [layout]
    else:
        sheets = []

    items = []
    for sh_idx, sh_items in enumerate(sheets):
        if isinstance(sh_items, list):
            for it in sh_items:
                if isinstance(it, dict):
                    items.append((sh_idx, it))
    if items:
        print("DXF shelves sample item keys:", list(items[0][1].keys()))
        bp = [it for _, it in items if it.get("isBackplate")]
        if bp:
            print("DXF shelves BP keys:", list(bp[0].keys()))

    sheet_w = float(sheet.get("width", 2440))
    gap_sheet = 200.0

    for sh_idx, it in items:
        ox = int(it.get("sheet", sh_idx)) * (sheet_w + gap_sheet)
        px = ox + float(it.get("x", 0))
        py = float(it.get("y", 0))
        iw = float(it.get("w", 0))
        ih = float(it.get("h", 0))

        # 1. Фигурная задняя панель + сквозные пазы
        if it.get("isBackplate"):
            contour = it.get("contour") or []
            if len(contour) > 2:
                bp_pts = [(px + float(p["x"]), py + float(p["y"]), 0.0) for p in contour]
            else:
                bp_pts = [
                    (px, py, 0.0),
                    (px + iw, py, 0.0),
                    (px + iw, py + ih, 0.0),
                    (px, py + ih, 0.0),
                ]
            msp.add_lwpolyline(
                bp_pts,
                format="xyb",
                close=True,
                dxfattribs={"layer": "BACKPLATE"},
            )
            for sl in it.get("slots", []):
                sx = px + float(sl["x"])
                sy = py + float(sl["y"])
                sw = float(sl["w"])
                sh = float(sl["h"])
                slot_pts = (
                    _add_dogbone_rect_slot(sx, sy, sw, sh, tool_d)
                    if use_dogbones
                    else [
                        (sx, sy, 0.0),
                        (sx + sw, sy, 0.0),
                        (sx + sw, sy + sh, 0.0),
                        (sx, sy + sh, 0.0),
                    ]
                )
                msp.add_lwpolyline(
                    slot_pts,
                    format="xyb",
                    close=True,
                    dxfattribs={"layer": "BACKPLATE"},
                )
            msp.add_text(
                f"BP {int(iw)}x{int(ih)}",
                height=18,
                dxfattribs={"layer": "LABELS"},
            ).set_placement((px + 15, py + ih / 2))
            continue

        # 2. Ламель полки с профилем волны и L-Hook
        prof = it.get("profile") or []
        hm = it.get("hookMeta") or {}
        is_rot = bool(it.get("rot", False))
        length = ih if is_rot else iw
        depth_body = float(it.get("bodyH") or (it.get("slice", {}).get("depth", 200)))

        # Собираем локальные точки (x вдоль длины полки, y от тыльной кромки вверх)
        local_pts = [(0.0, 0.0)]
        if len(prof) >= 2:
            for s_idx, pv in enumerate(prof):
                lx = (s_idx / (len(prof) - 1)) * length
                local_pts.append((lx, float(pv)))
        else:
            local_pts.append((0.0, depth_body))
            local_pts.append((length, depth_body))
        local_pts.append((length, 0.0))

        # Крюки L-Hook вдоль тыльной кромки (y = 0 -> вниз в -neck / -neck - lipThick)
        if hm.get("hookOn") and hm.get("globalCount", 0) > 0:
            edge_margin = 10.0
            g_slot = float(hm.get("globalSlotLen", 50.0))
            g_hw = float(hm.get("globalHw", 30.0))
            g_lip = float(hm.get("globalLip", 15.0))
            g_cnt = int(hm.get("globalCount", 1))
            neck = float(hm.get("neck", 18.5))
            lip_thick = float(hm.get("lipThick", 27.0))
            clr = float(hm.get("clr", 0.5))
            use_hook = bool(hm.get("useHook", True))

            min_c = edge_margin + g_slot / 2.0
            max_c = length - edge_margin - g_slot / 2.0
            centers = []
            for k in range(g_cnt):
                frac = k / (g_cnt - 1) if g_cnt > 1 else 0.5
                centers.append(min_c + (max_c - min_c) * frac)
            centers.sort(reverse=True)

            for cy in centers:
                x1 = cy - g_slot / 2.0 + clr
                x0 = x1 + g_hw
                if use_hook:
                    local_pts.append((x0, 0.0))
                    local_pts.append((x0, -neck))
                    local_pts.append((x0 + g_lip, -neck))
                    local_pts.append((x0 + g_lip, -(neck + lip_thick)))
                    local_pts.append((x1, -(neck + lip_thick)))
                    local_pts.append((x1, 0.0))
                else:
                    local_pts.append((x0, 0.0))
                    local_pts.append((x0, -neck))
                    local_pts.append((x1, -neck))
                    local_pts.append((x1, 0.0))

        # Перевод в мировые координаты листа с учётом возможного поворота на 90°
        hook_off = (
            float(hm.get("neck", 0)) + (float(hm.get("lipThick", 0)) if hm.get("useHook") else 0)
            if hm.get("hookOn") and hm.get("globalCount", 0) > 0
            else 0.0
        )
        world_pts = []
        for lx, ly in local_pts:
            if is_rot:
                wx = px + hook_off + ly
                wy = py + lx
            else:
                wx = px + lx
                wy = py + hook_off + ly
            world_pts.append((wx, wy, 0.0))

        msp.add_lwpolyline(
            world_pts,
            format="xyb",
            close=True,
            dxfattribs={"layer": "SLATS"},
        )
        msp.add_text(
            str(it.get("label") or it.get("id") or "S"),
            height=12,
            dxfattribs={"layer": "LABELS"},
        ).set_placement((px + 10, py + (ih / 2 if is_rot else hook_off + 20)))

    if not out_path:
        out_path = str(Path(__file__).resolve().parent / "shelves.dxf")
    doc.saveas(out_path)
    return out_path





