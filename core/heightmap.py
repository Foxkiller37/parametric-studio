import math

def _hash2(x, y, seed=0.0):
    s = math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123
    return s - math.floor(s)

def _value_noise(x, y, seed=0.0):
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy

def _fbm(x, y, seed=0.0, octaves=3):
    val, amp, freq, norm = 0.0, 0.5, 1.0, 0.0
    for i in range(octaves):
        val += amp * _value_noise(x * freq, y * freq, seed + i * 17.0)
        norm += amp
        amp *= 0.5
        freq *= 2.02
    return val / norm

def _rotate_uv(u, v, angle_deg):
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    du, dv = u - 0.5, v - 0.5
    return du * ca - dv * sa + 0.5, du * sa + dv * ca + 0.5

def sample_height(u, v, params):
    r = params.get("relief", {})
    mode = r.get("mode", "waves")
    freq = max(0.2, float(r.get("frequency", 2.5)))
    amp = max(0.05, float(r.get("amplitude", 1.0)))
    angle = float(r.get("angle", 25.0))
    phase = float(r.get("phase", 0.0))
    warp = float(r.get("warp", 0.65))

    ru, rv = _rotate_uv(u, v, angle)
    val = 0.5

    if mode == "waves":
        bend = math.sin(rv * math.pi * 1.4 + phase) * warp * 0.85
        w1 = math.sin((ru + bend) * math.pi * freq + phase)
        w2 = math.sin((rv * 0.85 - ru * 0.35) * math.pi * (freq * 0.6) - phase * 0.5) * 0.35
        val = 0.5 + (w1 + w2) * 0.38
    elif mode == "dunes":
        n = _fbm(ru * freq * 0.9, rv * freq * 0.9, phase * 2.0, 3)
        ridge = math.sin((ru * freq + n * warp * 2.2) * math.pi + phase)
        val = 0.5 + ridge * 0.45
    elif mode == "voronoi":
        sx, sy = ru * freq * 1.4, rv * freq * 1.4
        ix, iy = math.floor(sx), math.floor(sy)
        min_d, second_d = 99.0, 99.0
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                cx = ix + dx + 0.15 + 0.7 * _hash2(ix + dx, iy + dy, phase)
                cy = iy + dy + 0.15 + 0.7 * _hash2(ix + dx + 31, iy + dy + 17, phase)
                d_man = abs(sx - cx) + abs(sy - cy)
                d_euc = math.hypot(sx - cx, sy - cy)
                d = d_man * warp + d_euc * (1.0 - warp * 0.5)
                if d < min_d:
                    second_d = min_d
                    min_d = d
                elif d < second_d:
                    second_d = d
        edge = min(1.0, (second_d - min_d) * 1.4)
        val = 1.0 - edge
    elif mode == "noise":
        wx = _fbm(ru * freq, rv * freq, phase, 3)
        wy = _fbm(ru * freq + 4.2, rv * freq + 1.7, phase + 5.0, 3)
        n = _fbm(ru * freq + (wx - 0.5) * warp * 2.5, rv * freq + (wy - 0.5) * warp * 2.5, phase + 11.0, 4)
        val = max(0.0, min(1.0, (n - 0.2) * 1.6))
    elif mode == "fluting":
        w = math.sin((ru * freq * 2.0 + math.sin(rv * math.pi) * warp * 0.5) * math.pi + phase)
        val = 0.5 + (abs(w) ** 0.75) * (1.0 if w >= 0 else -1.0) * 0.45

    return max(0.0, min(1.0, 0.5 + (val - 0.5) * amp))
