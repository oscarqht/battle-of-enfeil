"""Packs the game's material layers into three vertical atlases.

Photoscanned layers come from Poly Haven (CC0). Hull plating and the under-suit
weave are generated here. Output, one 1024px tile per layer, top to bottom:
  albedo.webp  RGB  base colour (sRGB)
  normal.webp  RG   tangent-space normal (GL), B height
  orm.webp     R AO, G roughness, B wear mask
Run: uv run --with numpy --with pillow --with scipy tools/textures/build_textures.py
"""
import io, os, sys, urllib.request, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '..', '.cache', 'textures')
OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'textures')
N = 1024
SCANS = {0: 'brown_mud_03', 1: 'brown_mud_rocks_01', 2: 'aerial_beach_01', 3: 'burned_ground_01',
         4: 'rock_face_03', 6: 'green_metal_rust'}
LAYERS = 8


def fetch(url):
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, url.rsplit('/', 1)[1])
    if not os.path.exists(fn):
        req = urllib.request.Request(url, headers={'User-Agent': 'stone-burner-landing asset build'})
        data = urllib.request.urlopen(req, timeout=60).read()
        with open(fn, 'wb') as f:
            f.write(data)
    return Image.open(fn)


def scan(slug):
    info_fn = os.path.join(CACHE, slug + '.json')
    os.makedirs(CACHE, exist_ok=True)
    if not os.path.exists(info_fn):
        req = urllib.request.Request('https://api.polyhaven.com/files/' + slug, headers={'User-Agent': 'stone-burner-landing asset build'})
        open(info_fn, 'wb').write(urllib.request.urlopen(req, timeout=60).read())
    info = json.load(open(info_fn))

    def get(*keys):
        for k in keys:
            if k in info and '1k' in info[k]:
                f = info[k]['1k']
                return fetch((f.get('png') or f.get('jpg'))['url'] if k == 'Displacement' else (f.get('jpg') or f.get('png'))['url'])
        return None
    rgb = np.asarray(get('Diffuse', 'diffuse').convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255
    nor = np.asarray(get('nor_gl').convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255
    arm = get('arm')
    if arm is not None:
        a = np.asarray(arm.convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255
        ao, rough = a[..., 0], a[..., 1]
    else:
        ao = np.ones((N, N), np.float32)
        rough = np.asarray(get('Rough').convert('L').resize((N, N), Image.LANCZOS), np.float32) / 255
    disp = get('Displacement')
    h = np.asarray(disp.convert('I'), np.float32) if disp.mode.startswith('I') else np.asarray(disp.convert('L'), np.float32)
    h = np.asarray(Image.fromarray(h).resize((N, N), Image.BILINEAR), np.float32)
    lo, hi = np.percentile(h, [0.5, 99.5])
    h = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
    return rgb, nor[..., :2], h, ao, rough


def tile_noise(rng, cells, octaves=5, gain=0.5):
    """Tileable value noise in 0..1."""
    out = np.zeros((N, N), np.float32); amp = 1.0; tot = 0.0
    for _ in range(octaves):
        g = rng.random((cells, cells), np.float32)
        z = ndi.zoom(np.pad(g, 3, mode='wrap'), N / cells, order=3, grid_mode=True, mode='nearest')
        o = int(round(3 * N / cells))
        out += amp * z[o:o + N, o:o + N]; tot += amp; amp *= gain; cells *= 2
        if cells > N // 2:
            break
    out /= tot
    return (out - out.min()) / (out.max() - out.min())


def height_to_normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * strength
    inv = 1 / np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([-dx * inv * 0.5 + 0.5, -dy * inv * 0.5 + 0.5], -1)


def hull(seed=7):
    """Layered hull plating: random plate subdivision, recessed seams, fasteners, vents, streaks."""
    rng = np.random.default_rng(seed)
    h = np.full((N, N), 0.62, np.float32); tint = np.zeros((N, N), np.float32); rough = np.full((N, N), 0.5, np.float32)
    seam = np.zeros((N, N), np.float32)
    rects = []

    def split(x, y, w, hh, d):
        if d == 0 or (min(w, hh) < 120 and rng.random() < 0.7) or min(w, hh) < 72:
            rects.append((x, y, w, hh)); return
        if (w > hh) ^ (rng.random() < 0.18):
            c = int(w * rng.choice([0.33, 0.5, 0.62])) // 8 * 8
            split(x, y, c, hh, d - 1); split(x + c, y, w - c, hh, d - 1)
        else:
            c = int(hh * rng.choice([0.33, 0.5, 0.62])) // 8 * 8
            split(x, y, w, c, d - 1); split(x, y + c, w, hh - c, d - 1)
    split(0, 0, N, N, 6)
    yy, xx = np.mgrid[0:N, 0:N]
    for (x, y, w, hh) in rects:
        X = xx[y:y + hh, x:x + w] - x; Y = yy[y:y + hh, x:x + w] - y
        e = np.minimum(np.minimum(X, w - 1 - X), np.minimum(Y, hh - 1 - Y)).astype(np.float32)
        ch = 10
        corner = np.minimum(np.minimum(X, w - 1 - X) + np.minimum(Y, hh - 1 - Y) - ch, e)
        e = np.minimum(e, corner * 0.7071 + 0)
        lvl = rng.choice([0.0, 0.0, 0.05, 0.1, -0.06])
        prof = np.clip((e - 2.0) / 3.5, 0, 1); prof = prof * prof * (3 - 2 * prof)
        ph = 0.34 + (0.28 + lvl) * prof
        s = 1 - np.clip((e - 1.0) / 3.0, 0, 1)
        t = rng.normal(0, 0.045); r = 0.46 + rng.normal(0, 0.05)
        kind = rng.random()
        if kind < 0.16 and w > 90 and hh > 60:      # louvred vent
            m = (e > 16); lou = ((Y % 14) / 14.0)
            ph = np.where(m, 0.36 + 0.22 * lou, ph); t -= 0.05
        elif kind < 0.30 and min(w, hh) > 90:       # raised inner plate
            p2 = np.clip((e - 18) / 5.0, 0, 1); ph = ph + 0.12 * p2
        elif kind < 0.40 and min(w, hh) > 90:       # recessed service hatch
            p2 = np.clip((e - 20) / 4.0, 0, 1); ph = ph - 0.14 * p2
        # fasteners along the border
        step = 26
        bx = ((X - 13) % step) - step / 2 + 0.5; by = ((Y - 13) % step) - step / 2 + 0.5
        band = (np.abs(np.minimum(np.minimum(X, w - 1 - X), np.minimum(Y, hh - 1 - Y)) - 9.5) < 5)
        onx = band & ((np.minimum(Y, hh - 1 - Y) < 14) | (np.minimum(X, w - 1 - X) < 14))
        cx = np.where(np.minimum(X, w - 1 - X) < 14, np.minimum(X, w - 1 - X) - 9.5, bx)
        cy = np.where(np.minimum(Y, hh - 1 - Y) < 14, np.minimum(Y, hh - 1 - Y) - 9.5, by)
        rr = np.sqrt(cx * cx + cy * cy)
        bolt = np.where(onx, np.clip((3.6 - rr) / 1.6, 0, 1), 0) * (1 if rng.random() < 0.6 else 0)
        ph = ph + 0.10 * bolt
        h[y:y + hh, x:x + w] = ph; seam[y:y + hh, x:x + w] = s; tint[y:y + hh, x:x + w] = t; rough[y:y + hh, x:x + w] = r
    grime = tile_noise(rng, 6, 6, 0.55); fine = tile_noise(rng, 48, 4, 0.6)
    streak = tile_noise(rng, 64, 3, 0.5); streak = ndi.uniform_filter1d(streak, 220, axis=0, mode='wrap'); streak = (streak - streak.min()) / np.ptp(streak)
    dent = tile_noise(rng, 10, 3, 0.5)
    h2 = h + 0.035 * (dent - 0.5) + 0.012 * (fine - 0.5)
    blur = ndi.gaussian_filter(h2, 7, mode='wrap'); cav = np.clip((blur - h2) * 5, 0, 1); edge = np.clip((h2 - blur) * 5, 0, 1)
    chips = np.clip((fine - 0.56) * 6, 0, 1) * np.clip(edge * 2.2, 0, 1)
    v = 0.33 + tint - 0.10 * (grime - 0.5) - 0.12 * (streak - 0.5) - 0.16 * cav + 0.10 * chips + 0.03 * (fine - 0.5)
    base = np.stack([v * 0.98, v * 1.0, v * 1.035], -1)
    rust = np.clip((grime - 0.62) * 4, 0, 1) * np.clip(cav * 2 + seam * 0.6, 0, 1)
    base = base * (1 - 0.55 * rust[..., None]) + np.array([0.30, 0.17, 0.10]) * 0.55 * rust[..., None]
    r = np.clip(rough + 0.22 * (grime - 0.5) + 0.12 * (streak - 0.5) + 0.25 * rust - 0.18 * chips + 0.10 * (fine - 0.5), 0.12, 0.95)
    ao = np.clip(1 - 0.85 * cav - 0.35 * seam, 0, 1)
    return np.clip(base, 0, 1), height_to_normal(h2, 16.0), np.clip(h2, 0, 1), ao, r, chips


def weave(seed=11):
    """Ribbed pressure-suit textile: diagonal cord with quilted channels."""
    rng = np.random.default_rng(seed); yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    f = 2 * np.pi * 64 / N
    a = 0.5 + 0.5 * np.sin((xx + yy) * f); b = 0.5 + 0.5 * np.sin((xx - yy) * f)
    cord = np.maximum(a ** 1.5 * (np.sin((xx - yy) * f * 0.5) > 0), b ** 1.5 * (np.sin((xx - yy) * f * 0.5) <= 0))
    ch = np.abs(((yy % 128) / 128) - 0.5) * 2; quilt = 1 - np.clip((ch - 0.88) / 0.12, 0, 1) ** 0.7
    n1 = tile_noise(rng, 8, 6, 0.55)
    h = 0.45 * cord + 0.45 * quilt + 0.15 * n1
    v = 0.115 + 0.05 * cord * quilt + 0.05 * (n1 - 0.5)
    rgb = np.stack([v, v * 1.0, v * 1.04], -1)
    r = np.clip(0.78 - 0.12 * cord + 0.12 * (n1 - 0.5), 0.3, 1)
    return rgb, height_to_normal(h, 6.0), np.clip(h, 0, 1), np.clip(0.55 + 0.45 * quilt * (0.6 + 0.4 * cord), 0, 1), r, np.zeros((N, N), np.float32)


def main():
    os.makedirs(OUT, exist_ok=True)
    A = np.zeros((N * LAYERS, N, 3), np.float32); B = np.zeros_like(A); C = np.zeros_like(A)
    for i in range(LAYERS):
        if i in SCANS:
            rgb, nor, h, ao, r = scan(SCANS[i]); wear = np.zeros_like(h)
        elif i == 5:
            rgb, nor, h, ao, r, wear = hull()
        else:
            rgb, nor, h, ao, r, wear = weave()
        s = slice(i * N, (i + 1) * N)
        A[s] = rgb; B[s, :, :2] = nor; B[s, :, 2] = h; C[s, :, 0] = ao; C[s, :, 1] = r; C[s, :, 2] = wear
        lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
        print(i, SCANS.get(i, 'generated'), 'rgb', rgb.reshape(-1, 3).mean(0).round(3).tolist(), 'lum p5/95', np.percentile(lum, [5, 95]).round(3).tolist(),
              'rough', round(float(r.mean()), 3), 'nrm std', nor.std().round(3), 'h std', h.std().round(3))
    for name, arr, q in (('albedo', A, 86), ('normal', B, 90), ('orm', C, 86)):
        fn = os.path.join(OUT, name + '.webp')
        Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(fn, quality=q, method=5)
        print(name, os.path.getsize(fn) // 1024, 'KB')


if __name__ == '__main__':
    main()
