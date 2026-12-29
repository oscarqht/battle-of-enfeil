"""Small signed-distance modelling kit: primitives, booleans, sparse meshing, baked shading data, GLB export.

Units are metres, Y is up and models face -Z. Every solid is a function of an (N, 3) float32 array.
"""
import json
import warnings
import struct
import numpy as np

F = np.float32
warnings.filterwarnings("ignore", category=RuntimeWarning)
EPS = 1e-6


def _len(p):
    return np.sqrt(np.einsum('...i,...i->...', p, p))


def _rotm(axis, deg):
    a = np.deg2rad(deg); c, s = np.cos(a), np.sin(a)
    return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]),
            'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis].astype(F)


class Sdf:
    __slots__ = ('f',)

    def __init__(self, f):
        self.f = f

    def __call__(self, p):
        return self.f(p)

    def __or__(self, o):
        return Sdf(lambda p, a=self.f, b=o.f: np.minimum(a(p), b(p)))

    def __and__(self, o):
        return Sdf(lambda p, a=self.f, b=o.f: np.maximum(a(p), b(p)))

    def __sub__(self, o):
        return Sdf(lambda p, a=self.f, b=o.f: np.maximum(a(p), -b(p)))

    def blend(self, o, k):
        def f(p, a=self.f, b=o.f):
            x, y = a(p), b(p); h = np.maximum(k - np.abs(x - y), 0) / k
            return np.minimum(x, y) - h * h * k * 0.25
        return Sdf(f)

    def carve(self, o, k):
        def f(p, a=self.f, b=o.f):
            x, y = a(p), -b(p); h = np.maximum(k - np.abs(x - y), 0) / k
            return np.maximum(x, y) + h * h * k * 0.25
        return Sdf(f)

    def meet(self, o, k):
        def f(p, a=self.f, b=o.f):
            x, y = a(p), b(p); h = np.maximum(k - np.abs(x - y), 0) / k
            return np.maximum(x, y) + h * h * k * 0.25
        return Sdf(f)

    def groove(self, o, w, d):
        """Cut a panel line of width w and depth d where surface `o` crosses this solid."""
        return Sdf(lambda p, a=self.f, b=o.f: np.maximum(a(p), np.minimum(a(p) + d, w - np.abs(b(p)))))

    def move(self, x=0, y=0, z=0):
        t = np.array([x, y, z], F)
        return Sdf(lambda p, a=self.f: a(p - t))

    def rot(self, axis, deg):
        m = _rotm(axis, deg)
        return Sdf(lambda p, a=self.f: a(p @ m))

    def rx(self, d): return self.rot('x', d)
    def ry(self, d): return self.rot('y', d)
    def rz(self, d): return self.rot('z', d)

    def scale(self, s):
        return Sdf(lambda p, a=self.f: a(p / F(s)) * F(s))

    def grow(self, r):
        return Sdf(lambda p, a=self.f: a(p) - F(r))

    def shell(self, t):
        return Sdf(lambda p, a=self.f: np.abs(a(p)) - F(t))

    def mirror(self, axis=0):
        def f(p, a=self.f):
            q = p.copy(); q[..., axis] = np.abs(q[..., axis]); return a(q)
        return Sdf(f)

    def radial(self, n, axis='y'):
        """Repeat n times around an axis; the source copy sits on -Z."""
        def f(p, a=self.f):
            s = 2 * np.pi / n; ang = np.arctan2(p[..., 0], -p[..., 2]); r = np.hypot(p[..., 0], p[..., 2])
            ang = (ang + s / 2) % s - s / 2
            return a(np.stack([r * np.sin(ang), p[..., 1], -r * np.cos(ang)], -1).astype(F))
        return Sdf(f)

    def repeat(self, axis, step, lo, hi):
        """Copies at axis = i * step for integer i in lo..hi."""
        def f(p, a=self.f):
            q = p.copy(); i = np.clip(np.round(q[..., axis] / step), lo, hi); q[..., axis] -= (i * step).astype(F); return a(q)
        return Sdf(f)

    def displace(self, g):
        return Sdf(lambda p, a=self.f: a(p) + g(p))


def union(items, k=0.0):
    items = [i for i in items if i is not None]
    out = items[0]
    for i in items[1:]:
        out = out.blend(i, k) if k else out | i
    return out


# ---------------------------------------------------------------- primitives
def sphere(r):
    return Sdf(lambda p: _len(p) - F(r))


def ellipsoid(x, y, z):
    r = np.array([x, y, z], F)

    def f(p):
        k0 = _len(p / r); k1 = _len(p / (r * r))
        return np.where(k1 > EPS, k0 * (k0 - 1) / np.maximum(k1, EPS), -min(x, y, z)).astype(F)
    return Sdf(f)


def box(x, y, z, r=0.0):
    """Half extents, optional edge radius (included in the extents)."""
    h = np.array([x - r, y - r, z - r], F)

    def f(p):
        q = np.abs(p) - h
        return _len(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - F(r)
    return Sdf(f)


def capsule(a, b, ra, rb=None):
    a = np.array(a, F); b = np.array(b, F); rb = ra if rb is None else rb
    ba = b - a; l2 = float(ba @ ba)

    def f(p):
        t = np.clip(((p - a) @ ba) / l2, 0, 1)
        return _len(p - a - t[..., None] * ba) - (ra + (rb - ra) * t).astype(F)
    return Sdf(f)


def cyl(r, h, rr=0.0, axis='y', r2=None):
    """Cylinder or frustum along an axis: radius r at the low end, r2 at the high end, half height h."""
    ax = 'xyz'.index(axis); o = [i for i in range(3) if i != ax]
    r2 = r if r2 is None else r2; cs = 1 / np.sqrt(1 + ((r2 - r) / (2 * h)) ** 2)

    def f(p):
        q = np.hypot(p[..., o[0]], p[..., o[1]]); y = p[..., ax]
        rad = r + (r2 - r) * np.clip((y + h) / (2 * h), 0, 1)
        dx = (q - rad) * cs + rr; dy = np.abs(y) - h + rr
        return (np.minimum(np.maximum(dx, dy), 0) + np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - rr).astype(F)
    return Sdf(f)


def torus(R, r, axis='y'):
    ax = 'xyz'.index(axis); o = [i for i in range(3) if i != ax]
    return Sdf(lambda p: (np.hypot(np.hypot(p[..., o[0]], p[..., o[1]]) - R, p[..., ax]) - r).astype(F))


def _poly(pts, x, y):
    v = np.array(pts, F); n = len(v)
    d = np.full(x.shape, np.inf, F); inside = np.zeros(x.shape, bool)
    for i in range(n):
        a = v[i]; b = v[i - 1]; e = b - a
        wx, wy = x - a[0], y - a[1]
        t = np.clip((wx * e[0] + wy * e[1]) / max(float(e @ e), EPS), 0, 1)
        d = np.minimum(d, (wx - e[0] * t) ** 2 + (wy - e[1] * t) ** 2)
        c1 = y >= a[1]; c2 = y < b[1]; c3 = e[0] * wy > e[1] * wx
        inside ^= (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
    d = np.sqrt(d)
    return np.where(inside, -d, d).astype(F)


def prism(pts, h, r=0.0, axis='x'):
    """Extrude a 2D outline by half depth h. axis x: (z, y) outline; y: (x, z); z: (x, y)."""
    ax = 'xyz'.index(axis); o = {0: (2, 1), 1: (0, 2), 2: (0, 1)}[ax]

    def f(p):
        d = _poly(pts, p[..., o[0]], p[..., o[1]]) + r; w = np.abs(p[..., ax]) - h + r
        return (np.minimum(np.maximum(d, w), 0) + np.hypot(np.maximum(d, 0), np.maximum(w, 0)) - r).astype(F)
    return Sdf(f)


def lathe(pts, r=0.0):
    """Revolve a (radius, y) outline around Y."""
    return Sdf(lambda p: (_poly(pts, np.hypot(p[..., 0], p[..., 2]), p[..., 1]) - r + r).astype(F))


def arc_prism(pts, R, half_deg, r=0.0):
    """Sweep a (radial offset, y) outline along an arc of radius R centred on -Z."""
    ha = np.deg2rad(half_deg)

    def f(p):
        rad = np.hypot(p[..., 0], p[..., 2]); ang = np.arctan2(p[..., 0], -p[..., 2])
        d = _poly(pts, rad - R, p[..., 1]) + r; w = (np.abs(ang) - ha) * np.maximum(rad, R * 0.5) + r
        return (np.minimum(np.maximum(d, w), 0) + np.hypot(np.maximum(d, 0), np.maximum(w, 0)) - r).astype(F)
    return Sdf(f)


def plane(n, d=0.0):
    n = np.array(n, F); n = n / np.linalg.norm(n)
    return Sdf(lambda p: p @ n - F(d))


# ---------------------------------------------------------------- noise
_rng = np.random.default_rng(5)
_perm = np.concatenate([_rng.permutation(256)] * 3).astype(np.int32)
_val = _rng.random(256).astype(F) * 2 - 1


def noise(p):
    i = np.floor(p).astype(np.int32); f = (p - i).astype(F); u = f * f * (3 - 2 * f); i &= 255

    def h(dx, dy, dz):
        return _val[_perm[_perm[_perm[(i[..., 0] + dx) & 255] + ((i[..., 1] + dy) & 255)] + ((i[..., 2] + dz) & 255)]]
    x00 = h(0, 0, 0) * (1 - u[..., 0]) + h(1, 0, 0) * u[..., 0]; x10 = h(0, 1, 0) * (1 - u[..., 0]) + h(1, 1, 0) * u[..., 0]
    x01 = h(0, 0, 1) * (1 - u[..., 0]) + h(1, 0, 1) * u[..., 0]; x11 = h(0, 1, 1) * (1 - u[..., 0]) + h(1, 1, 1) * u[..., 0]
    y0 = x00 * (1 - u[..., 1]) + x10 * u[..., 1]; y1 = x01 * (1 - u[..., 1]) + x11 * u[..., 1]
    return y0 * (1 - u[..., 2]) + y1 * u[..., 2]


def fbm(p, octaves=4, gain=0.5, ridged=False):
    s = 0.0; a = 1.0; t = 0.0
    for _ in range(octaves):
        n = noise(p); s = s + a * ((1 - 2 * np.abs(n)) if ridged else n); t += a; a *= gain; p = p * 2.03 + 17.1
    return s / t


# ---------------------------------------------------------------- meshing
def grid_mesh(f, lo, hi, res, lip=1.6, block=16):
    from skimage.measure import marching_cubes
    lo = np.array(lo, F); hi = np.array(hi, F)
    nb = np.ceil((hi - lo) / (res * block)).astype(int); n = nb * block + 1
    bi = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing='ij'), -1).reshape(-1, 3)
    c = lo + (bi + 0.5).astype(F) * res * block
    dc = np.concatenate([f(c[i:i + 200000]) for i in range(0, len(c), 200000)])
    vol = np.repeat(np.repeat(np.repeat(dc.reshape(nb), block, 0), block, 1), block, 2)
    vol = np.pad(vol, ((0, 1),) * 3, mode='edge').astype(F)
    act = bi[np.abs(dc) < res * block * 0.8661 * lip + res]
    g = np.stack(np.meshgrid(*[np.arange(block + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for i in range(0, len(act), 48):
        b = act[i:i + 48]; idx = b[:, None, :] * block + g[None]
        d = f((lo + idx.reshape(-1, 3).astype(F) * res)).astype(F)
        ix = idx.reshape(-1, 3); vol[ix[:, 0], ix[:, 1], ix[:, 2]] = d
    v, t, _, _ = marching_cubes(vol, 0.0, spacing=(res,) * 3, allow_degenerate=False)
    return (v + lo).astype(F), t[:, ::-1].astype(np.int32)


def gradient(f, p, e):
    k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F); g = 0
    for s in k:
        g = g + s * f((p + s * F(e)).astype(F))[..., None]
    return (g / np.maximum(_len(g)[..., None], EPS)).astype(F)


def chunked(fn, *arrs, n=150000):
    m = len(arrs[0]); return np.concatenate([fn(*[a[i:i + n] for a in arrs]) for i in range(0, m, n)]) if m else np.zeros((0,), F)


def _dirs(n):
    i = np.arange(n) + 0.5; r = np.sqrt(i / n); th = np.pi * (1 + 5 ** 0.5) * i
    return np.stack([r * np.cos(th), r * np.sin(th), np.sqrt(np.maximum(0, 1 - i / n))], -1).astype(F)


def bake_ao(f, p, n, radius, rays=20):
    t = np.where(np.abs(n[:, 1:2]) < 0.9, np.array([[0, 1, 0]], F), np.array([[1, 0, 0]], F))
    u = np.cross(n, t); u /= np.maximum(_len(u)[:, None], EPS); w = np.cross(n, u); occ = np.zeros(len(p), F)
    for d in _dirs(rays):
        v = d[0] * u + d[1] * w + d[2] * n; o = np.zeros(len(p), F)
        for s in (0.12, 0.3, 0.6, 1.0):
            h = radius * s; q = p + n * radius * 0.02 + v * h
            o = np.maximum(o, np.clip(1 - f(q.astype(F)) / (0.42 * h), 0, 1) * (1 - 0.45 * s))
        occ += o
    return np.clip(1 - occ / rays * 1.15, 0, 1)


def finish(f, v, t, target, res, scene=None, ao_radius=0.3, wear_h=None, mats=None, split_deg=16.0):
    """Decimate, then rebuild crisp normals, occlusion, edge wear and material ids from the field."""
    import fast_simplification as fs
    if target and len(t) > target:
        for agg in (4, 6, 8, 10, 10, 10, 10):
            if len(t) <= target:  # welding can already have reduced it below the requested count
                break
            v, t = fs.simplify(v.astype(F), t.astype(np.int32), target_count=int(target), agg=agg)
            v = v.astype(F); t = t.astype(np.int32)
            if len(t) <= target * 1.1:
                break
            if agg == 10 and len(t) > target * 1.1:  # stuck on fine detail: weld a coarser grid and retry
                cell = float(np.ptp(v, 0).max()) / 420; _, ix, inv = np.unique(np.round(v / cell), axis=0, return_index=True, return_inverse=True); t = inv.reshape(-1)[t]; v = v[ix]
                t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].astype(np.int32)
    area = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); t = t[_len(area) > 1e-12]
    e = res * 0.6; scene = scene or f; wear_h = wear_h or res * 3
    vn = chunked(lambda q: gradient(f, q, e), v)
    cen = v[t].mean(1); corner = v[t].reshape(-1, 3); ci = t.reshape(-1); cc = np.repeat(cen, 3, 0)
    q = (corner + 0.14 * (cc - corner)).astype(F)
    qn = chunked(lambda a: gradient(f, a, e), q); q = (q - qn * chunked(f, q)[:, None]).astype(F)
    qn = chunked(lambda a: gradient(f, a, e), q)
    sharp = np.einsum('ij,ij->i', qn, vn[ci]) < np.cos(np.deg2rad(split_deg))
    key = np.where(sharp[:, None], np.round(qn * 7), 99).astype(np.int32)
    keys = np.concatenate([ci[:, None], key], 1)
    _, first, inv = np.unique(keys, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    pos = corner[first]; nor = np.where(sharp[first][:, None], qn[first], vn[ci[first]]).astype(F); smp = np.where(sharp[first][:, None], q[first], pos).astype(F)
    tri = inv.reshape(-1, 3).astype(np.uint32)
    # keep winding consistent with the outward normal
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    flip = np.einsum('ij,ij->i', fn, nor[tri].mean(1)) < 0; tri[flip] = tri[flip][:, ::-1]
    ao = chunked(lambda a, b: bake_ao(scene, a, b, ao_radius), smp, nor)
    wear = np.clip(1 - np.abs(chunked(lambda a, b: f((a - b * F(wear_h)).astype(F)), smp, nor)) / wear_h, 0, 1)
    cav = np.clip(1 - chunked(lambda a, b: f((a + b * F(wear_h)).astype(F)), smp, nor) / wear_h, 0, 1)
    mat = np.zeros(len(pos), np.uint8)
    if mats:
        mat = np.argmin(np.stack([chunked(m, smp) for _, m in mats]), 0); mat = np.array([i for i, _ in mats], np.uint8)[mat]
    return dict(pos=pos.astype(F), nor=nor, tri=tri, ao=ao.astype(F), wear=wear.astype(F), cav=cav.astype(F), mat=mat)


def build(f, lo, hi, res, target, **kw):
    v, t = grid_mesh(f, lo, hi, res, lip=kw.pop('lip', 1.6))
    return finish(f, v, t, target, res, **kw)


def merge(ms):
    out = {}; off = 0; tris = []
    for m in ms:
        tris.append(m['tri'] + off); off += len(m['pos'])
    for k in ms[0]:
        if k != 'tri':
            out[k] = np.concatenate([m[k] for m in ms])
    out['tri'] = np.concatenate(tris).astype(np.uint32)
    return out


# ---------------------------------------------------------------- export
def write_glb(path, meshes, extras=None):
    """meshes: {name: mesh}. COLOR_0 = (occlusion, wear, cavity, material / 16)."""
    buf = bytearray(); views = []; acc = []; gm = []; nodes = []

    def add(a, target, comp, typ, norm=False, mm=False):
        while len(buf) % 4:
            buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target)); buf.extend(a.tobytes())
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    for name, m in meshes.items():
        n4 = np.zeros((len(m['nor']), 4), np.int8); n4[:, :3] = np.round(m['nor'] * 127)
        col = np.stack([m['ao'] * 255, m['wear'] * 255, m['cav'] * 255, m['mat'].astype(F) * 16], -1)
        at = dict(POSITION=add(m['pos'], 34962, 5126, 'VEC3', mm=True), NORMAL=None, COLOR_0=add(np.clip(np.round(col), 0, 255).astype(np.uint8), 34962, 5121, 'VEC4', True))
        views_n = np.zeros((len(m['nor']), 4), np.int8); views_n[:] = n4
        while len(buf) % 4:
            buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=views_n.nbytes, byteStride=4, target=34962)); buf.extend(views_n.tobytes())
        acc.append(dict(bufferView=len(views) - 1, componentType=5120, normalized=True, count=len(views_n), type='VEC3')); at['NORMAL'] = len(acc) - 1
        if 'joints' in m:
            at['JOINTS_0'] = add(m['joints'].astype(np.uint8), 34962, 5121, 'VEC4'); at['WEIGHTS_0'] = add(np.round(m['weights'] * 255).astype(np.uint8), 34962, 5121, 'VEC4', True)
        idx = m['tri'].reshape(-1); small = len(m['pos']) < 65536
        ii = add(idx.astype(np.uint16 if small else np.uint32), 34963, 5123 if small else 5125, 'SCALAR')
        gm.append(dict(name=name, primitives=[dict(attributes=at, indices=ii)])); nodes.append(dict(name=name, mesh=len(gm) - 1))
    while len(buf) % 4:
        buf.append(0)
    g = dict(asset=dict(version='2.0', generator='stone-burner-landing tools/models'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=gm,
             buffers=[dict(byteLength=len(buf))], bufferViews=views, accessors=acc)
    if extras: g['scenes'][0]['extras'] = extras
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))


# ---------------------------------------------------------------- terminal preview
def preview(f, centre, size, yaw=0, pitch=0, w=110, light=(-0.5, 0.8, -0.6), steps=60):
    """Orthographic sphere trace printed as characters. yaw 0 looks at the model's front (from -Z)."""
    h = int(w * 0.5 * size[1] / size[0]); u, v = np.meshgrid(np.linspace(-0.5, 0.5, w), np.linspace(0.5, -0.5, h))
    m = (_rotm('y', yaw) @ _rotm('x', pitch)).astype(F); far = max(size) * 1.6
    o = np.stack([-u * size[0], v * size[1], np.full_like(u, -far)], -1).reshape(-1, 3) @ m.T + np.array(centre, F)
    d = (np.array([0, 0, 1], F) @ m.T).astype(F); t = np.zeros(len(o), F); hit = np.zeros(len(o), bool)
    for _ in range(steps):
        q = f((o + t[:, None] * d).astype(F)); hit |= q < size[1] * 0.0015; t = np.where(hit, t, t + np.maximum(q, size[1] * 0.0008) * 0.85)
    p = (o + t[:, None] * d).astype(F); n = gradient(f, p, size[1] * 0.002); hit &= t < 2 * far
    l = np.array(light, F) @ m.T; l /= np.linalg.norm(l); s = 0.25 + 0.75 * np.clip(n @ l, 0, 1); s = np.where(hit, s, 0).reshape(h, w)
    R = " .,:;-=+*oxOX#%@"
    print('\n'.join(''.join(R[int(np.clip(c, 0, 1) * 15 + 0.5)] for c in r) for r in s))


def bake_volume(f, lo, hi, cell):
    """Coarse signed-distance block used at runtime for collision and line of sight."""
    import base64
    lo = np.array(lo, F); n = np.ceil((np.array(hi, F) - lo) / cell).astype(int) + 1
    g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3).astype(F) * cell + lo
    d = np.clip(np.round(chunked(f, g) / (cell * 4) * 127), -127, 127).astype(np.int8)
    return dict(dims=n.tolist(), origin=lo.tolist(), cell=cell, scale=cell * 4 / 127, data=base64.b64encode(d.tobytes()).decode())
