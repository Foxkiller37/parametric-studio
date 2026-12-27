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
    """Возвращает замкнутый контур прямоугольного паза с dogbones во всех 4 внутренних углах."""
    r = max(1.0, float(tool_d) / 2.0)
    d = r * 0.70710678  # r / sqrt(2)
    return [
        (x + d, y),
        (x + w - d, y),
        (x + w + d * 0.35, y - d * 0.35),
        (x + w, y + d),
        (x + w, y + h - d),
        (x + w + d * 0.35, y + h + d * 0.35),
        (x + w - d, y + h),
        (x + d, y + h),
        (x - d * 0.35, y + h + d * 0.35),
        (x, y + h - d),
        (x, y + d),
        (x - d * 0.35, y - d * 0.35),
    ]

def _build_slat_polygon(x0, y0, length, base_d, max_d, t_norm, is_horiz, lhook, bp_thick, steps=80):
    """
    Возвращает замкнутый контур ламели (список (x, y)) в мм
    с волнистым профилем сверху и крюками L-Hook / прямыми шипами снизу.
    """
    pts = []
    # Верхний волнистый профиль (слева направо)
    for s in range(steps + 1):
        p = s / steps
        u = p if is_horiz else t_norm
        v = t_norm if is_horiz else p
        depth = base_d + _apply_relief(u, v, _current_params) * (max_d - base_d)
        pts.append((x0 + p * length, y0 + depth))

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
                if use_db:
                    r_db = max(1.0, float(_current_params.get("cnc", {}).get("toolDiameter", _current_params.get("sheet", {}).get("kerf", 6.0))) / 2.0)
                    pts.append((rx, y0 - neck + r_db * 0.5))
                    pts.append((rx - r_db * 0.35, y0 - neck - r_db * 0.35))
                    pts.append((rx + r_db * 0.5, y0 - neck))
                else:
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
    return pts


_current_params = {}


def export_wall_dxf(params: dict, out_path: str | None = None) -> str:
    global _current_params
    _current_params = params

    if ezdxf is None:
        raise RuntimeError("Не установлен ezdxf. Установи через: py -m pip install ezdxf")

    doc = ezdxf.new("R2010")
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
                            else [(sx, sy), (sx + sw, sy), (sx + sw, sy + sh), (sx, sy + sh)]
                        )
                        msp.add_lwpolyline(
                            slot_pts,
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
                    msp.add_lwpolyline(poly, close=True, dxfattribs={"layer": "CUT"})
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



