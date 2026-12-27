import json
import math
import sys
from pathlib import Path
import ezdxf

# Добавляем корень проекта в sys.path для запуска как скрипта
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.heightmap import sample_depth_mm


def build_slats_dxf(params: dict, out_path: str) -> dict:
    W = float(params["wall"]["width"])
    H = float(params["wall"]["height"])
    margin = float(params["wall"].get("edgeMargin", 20.0))
    spacing = max(8.0, float(params["slats"].get("spacing", 35.0)))
    res = max(12, min(120, int(params["slats"].get("curveResolution", 48))))
    is_horizontal = params["slats"].get("orientation", "vertical") == "horizontal"

    kerf = float(params.get("sheet", {}).get("kerf", 6.0))
    gap = max(kerf + 4.0, 10.0)
    max_safe = float(params.get("sheet", {}).get("maxSafeSize", 2970.0))

    usable_w = max(20.0, W - margin * 2.0)
    usable_h = max(20.0, H - margin * 2.0)
    span = usable_h if is_horizontal else usable_w
    length = usable_w if is_horizontal else usable_h

    count = max(1, math.floor(span / spacing) + 1)
    total_span = (count - 1) * spacing
    start_offset = -total_span / 2.0

    doc = ezdxf.new("R2000")
    doc.units = ezdxf.units.MM
    msp = doc.modelspace()

    # Слои: CUT (белый/чёрный рез), ENGRAVE (синий - маркировка)
    doc.layers.add("CUT", color=7)
    doc.layers.add("ENGRAVE", color=5)

    cursor_y = 0.0
    max_x_used = 0.0

    for i in range(count):
        pos_along_span = start_offset + i * spacing
        pts = [(0.0, cursor_y)]

        max_slat_depth = 0.0
        for j in range(res + 1):
            t = j / res
            along = -length / 2.0 + t * length
            if is_horizontal:
                u = (along + W / 2.0) / W
                v = (pos_along_span + H / 2.0) / H
            else:
                u = (pos_along_span + W / 2.0) / W
                v = (along + H / 2.0) / H

            depth = sample_depth_mm(u, v, params)
            max_slat_depth = max(max_slat_depth, depth)
            x_pt = t * length
            pts.append((x_pt, cursor_y + depth))

        pts.append((length, cursor_y))
        pts.append((0.0, cursor_y))

        # Замкнутый контур рейки
        msp.add_lwpolyline(pts, close=True, dxfattribs={"layer": "CUT"})

        # Подпись детали для гравировки (Part Label)
        label = f"Slat #{i + 1}"
        msp.add_text(
            label,
            dxfattribs={
                "layer": "ENGRAVE",
                "height": 8.0,
                "insert": (12.0, cursor_y + 4.0),
            },
        )

        cursor_y += max_slat_depth + gap
        max_x_used = max(max_x_used, length)

    doc.saveas(out_path)
    return {
        "file": str(out_path),
        "slat_count": count,
        "slat_length_mm": round(length, 1),
        "bbox_w_mm": round(max_x_used, 1),
        "bbox_h_mm": round(cursor_y, 1),
        "fits_safe_field": (max_x_used <= max_safe and cursor_y <= max_safe),
    }


if __name__ == "__main__":
    schema_path = ROOT / "core" / "params_schema.json"
    out_file = ROOT / "exports" / "wall_slats.dxf"
    params = json.loads(schema_path.read_text(encoding="utf-8-sig"))
    info = build_slats_dxf(params, str(out_file))
    print("DXF created:", info)

