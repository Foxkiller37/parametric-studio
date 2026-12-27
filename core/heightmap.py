import math

def _hash2(ix: int, iy: int) -> float:
    n = math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
    return n - math.floor(n)

def _hash2_pair(ix: int, iy: int):
    return _hash2(ix, iy), _hash2(ix + 19, iy + 73)

def _value_noise_2d(x: float, y: float) -> float:
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy

    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)

    a = _hash2(ix, iy)
    b = _hash2(ix + 1, iy)
    c = _hash2(ix, iy + 1)
    d = _hash2(ix + 1, iy + 1)

    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy

def _fbm(x: float, y: float, octaves: int = 2) -> float:
    value = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(max(1, octaves)):
        value += amp * (_value_noise_2d(x * freq, y * freq) * 2.0 - 1.0)
        norm += amp
        amp *= 0.5
        freq *= 2.0
    return value / norm

def _voronoi(x: float, y: float) -> float:
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    min_dist = 8.0
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            rx, ry = _hash2_pair(ix + ox, iy + oy)
            d = math.hypot(ox + rx - fx, oy + ry - fy)
            if d < min_dist:
                min_dist = d
    return max(0.0, min(1.0, 1.0 - min_dist))

def _musgrave(x: float, y: float, octaves: int = 3) -> float:
    total = 0.0
    amp = 0.6
    freq = 1.0
    norm = 0.0
    for _ in range(max(1, octaves)):
        n = 1.0 - abs(_value_noise_2d(x * freq, y * freq) * 2.0 - 1.0)
        total += (n * n) * amp
        norm += amp
        freq *= 2.05
        amp *= 0.5
    h = total / max(0.0001, norm)
    levels = 6.0
    terraced = math.floor(h * levels) / levels
    return h * 0.55 + terraced * 0.45

def _fluting(x: float, freq: float) -> float:
    frac = (x * freq) % 1.0
    centered = frac * 2.0 - 1.0
    return math.sqrt(max(0.0, 1.0 - centered * centered))

def _apply_wave_profile(phase: float, profile: str) -> float:
    s = math.sin(phase)
    if profile == "triangle":
        return (2.0 / math.pi) * math.asin(max(-1.0, min(1.0, s)))
    return s

def apply_mirror(u: float, v: float, mirror_mode: str):
    if mirror_mode in ("x", "quad"):
        u = u * 2.0 if u <= 0.5 else (1.0 - u) * 2.0
    if mirror_mode in ("y", "quad"):
        v = v * 2.0 if v <= 0.5 else (1.0 - v) * 2.0
    return u, v

def sample_height(u: float, v: float, params: dict) -> float:
    relief = params["relief"]
    mirror_mode = params.get("slats", {}).get("mirrorMode", "none")
    mu, mv = apply_mirror(u, v, mirror_mode)

    dx = mu - relief.get("centerX", 0.5)
    dy = mv - relief.get("centerY", 0.5)

    rad = math.radians(relief.get("angle", 0.0))
    cos_a = math.cos(rad)
    sin_a = math.sin(rad)
    rx = dx * cos_a - dy * sin_a
    ry = dx * sin_a + dy * cos_a

    distort = 0.0
    turb = relief.get("turbulence", {})
    if turb and turb.get("amount", 0.0) > 0.0:
        distort = _fbm(
            rx * turb.get("scale", 2.0),
            ry * turb.get("scale", 2.0),
            int(turb.get("octaves", 2)),
        ) * turb["amount"]

    freq = relief.get("frequency", 2.5)
    r_type = relief.get("type", "waves")

    if r_type == "noise":
        octaves = int(turb.get("octaves", 3)) if turb else 3
        h = _fbm((rx + distort) * freq, (ry + distort) * freq, octaves) * 0.5 + 0.5
    elif r_type == "voronoi":
        h = _voronoi((rx + distort) * freq * 1.6, (ry + distort) * freq * 1.6)
    elif r_type == "musgrave":
        octaves = int(turb.get("octaves", 3)) if turb else 3
        h = _musgrave((rx + distort) * freq * 1.1, (ry + distort) * freq * 1.1, octaves)
    elif r_type == "fluting":
        h = _fluting(rx + distort, freq * 2.0)
    else:
        if relief.get("waveStyle", "rings") == "rings":
            dist = math.hypot(rx, ry)
            phase = (dist + distort) * freq * math.pi * 2.0
        else:
            phase = (rx + distort) * freq * math.pi * 2.0
        h = _apply_wave_profile(phase, relief.get("waveProfile", "sine")) * 0.5 + 0.5

    amp = relief.get("amplitude", 1.0)
    h = 0.5 + (h - 0.5) * amp
    return max(0.0, min(1.0, h))

def sample_depth_mm(u: float, v: float, params: dict) -> float:
    h = sample_height(u, v, params)
    base = params["wall"].get("baseDepth", 50.0)
    max_d = params["wall"].get("maxDepth", 85.0)
    return base + h * max(0.0, max_d - base)

