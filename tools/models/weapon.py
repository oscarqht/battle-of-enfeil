"""Okimora, the original hovering siege weapon: one colossal upright megalith, long and olive-shaped, floating point-down.

Heights are world heights above the ground directly below. The emitters are a few small ports, one above another on
the side facing the landing; `extras.ports` lists them lowest first as [x, y, z, outward x, y, z] relative to the axis.
"""
import sys
import numpy as np
from sdf import *

ROCK, CORE, EMBER = 1, 2, 3
YC, A, C = 100.0, 28.5, 82.0
#: bearing from the landing side (+Z) towards +X in degrees, and height; the lowest port is the main gun
PORTS = [(4, 40), (23, 59), (-21, 79), (15, 100), (-16, 122), (9, 145)]


def olive():
    """Prolate body with softly pointed ends and broad worn facets, like a river stone stood on end."""
    base = ellipsoid(A, C, A); r = np.random.default_rng(41); r.random(48)  # same facets on every call and in every worker

    def body(p):
        u = np.clip((p[..., 1] - YC) / C, -.995, .995); t = np.clip(1 - u * u, .02, 1) ** .075
        x = p[..., 0] - 1.5 * np.sin(p[..., 1] * .021 + .6); z = p[..., 2] - 1.1 * np.sin(p[..., 1] * .017 + 2.0)
        return (base(np.stack([x / t, p[..., 1] - YC, z / t], -1).astype(F)) * t).astype(F)
    s = Sdf(body)
    for i in range(26):  # facets are planes tangent to a slightly smaller body
        y = 1 - 2 * (i + .5) / 26; a = i * 2.399963 + r.uniform(-.5, .5); q = np.sqrt(1 - y * y)
        m = np.array([q * np.cos(a) / A, y / C, q * np.sin(a) / A]); l = np.linalg.norm(m); h = r.uniform(.925, .99)
        s = s.meet(plane(m / l, h / l).move(0, YC, 0), 5.0)
    long = np.array([.115, .016, .115], F)

    def relief(p):
        broad = fbm(p * .028 + 3.1, 3) * 2.1; run = fbm(p * long + 7.7, 3, ridged=True) * -.85  # weathering runs down the length
        crag = fbm(p * np.array([.17, .10, .17], F) + 1.3, 3, ridged=True) * -.34; grit = fbm(p * .62, 2) * .11
        return (broad + run + crag + grit).astype(F)
    return s.displace(relief)


def mouths(body):
    """Where each port meets the surface, and which way is out."""
    out = []
    for deg, y in PORTS:
        a = np.deg2rad(deg); r = np.arange(4, 34, .02); p = np.stack([r * np.sin(a), np.full_like(r, y), r * np.cos(a)], -1).astype(F)
        i = int(np.argmax(body(p) > 0)); out.append([round(float(v), 3) for v in (*p[i], *gradient(body, p[i:i + 1], 2.0)[0])])
    return out


def megalith():
    """The stone with a shallow dish worn around every port, and the untouched body."""
    body = olive(); stone = body
    for x, y, z, *n in mouths(body):
        s = np.array([x, y, z]); n = np.array(n); stone = stone.carve(capsule(s + n * 1.4, s - n * 1.3, 1.75, .8), .6)
    return stone, body


def port():
    """One emitter: a thick stone collar around a bore no wider than a man is tall. +Z points outwards, z = 0 is the surface."""
    worn = lambda p: (fbm(p * 1.7 + 4.2, 3) * .11 + fbm(p * 5.1, 2, ridged=True) * -.035).astype(F)
    collar = (cyl(1.2, .72, .24, 'z').move(0, 0, -.42) - cyl(.34, .8, 0, 'z', r2=.66).move(0, 0, -.1)).displace(worn)
    return [(ROCK, collar), (EMBER, cyl(.5, .1, .02, 'z').move(0, 0, -.86))]


SEEDS = [(0, 27, 0), (-9, 47, 3), (9, 52, -4), (1, 70, 14), (-13, 78, -7), (13, 82, -5), (-9, 104, 12), (12, 108, 10), (0, 112, -15), (-9, 138, -3), (9, 143, 4), (0, 168, 0)]


def shard(i):
    """One cell of a jagged fracture through the whole body, for the collapse."""
    s = np.array(SEEDS, F)

    def cell(p):
        q = p + np.stack([fbm(p * .09 + k * 9.1, 3) * 4.2 for k in range(3)], -1).astype(F); d = np.full(p.shape[:-1], -1e9, F); mine = ((q - s[i]) ** 2).sum(-1)
        for j in range(len(s)):
            if j != i: d = np.maximum(d, (mine - ((q - s[j]) ** 2).sum(-1)) / (2 * np.linalg.norm(s[i] - s[j])))
        return (d * .8).astype(F)
    return Sdf(cell)


def task(n):
    if n == -2:
        mats = port(); f = union([s for _, s in mats]); v, t = grid_mesh(f, (-1.5, -1.5, -1.3), (1.5, 1.5, .5), .04)
        return {'port': finish(f, v, t, 2400, .04, ao_radius=.5, wear_h=.06, mats=mats)}, None, None
    stone, body = megalith()
    if n < 0:
        v, t = grid_mesh(stone, (-34, 12, -34), (34, 188, 34), .42, lip=2.4); out = {}
        for l, k in ((0, 64000), (1, 13000), (2, 2600)):
            out[f'stone{l}'] = finish(stone, v, t, k, .42, ao_radius=6, wear_h=.8, mats=[(ROCK, stone)], split_deg=26)
        print('stone', [len(m['tri']) for m in out.values()], flush=True); return out, mouths(body), None
    c = shard(n); f = stone & c; s = np.array(SEEDS[n], F); v, t = grid_mesh(f, s - np.array([34, 34, 34], F), s + np.array([34, 34, 34], F), .6, lip=2.6)
    keep = lambda p: np.where(np.abs(c(p)) < .5, -1.0, 1.0).astype(F)  # vertices on the break take the raw core material
    m = finish(f, v, t, 5200, .6, ao_radius=5, wear_h=.8, split_deg=26); onbreak = chunked(keep, m['pos']) < 0
    m['mat'] = np.where(onbreak, CORE, ROCK).astype(np.uint8); o = m['pos'].mean(0); m['pos'] = m['pos'] - o; r = float(np.percentile(np.linalg.norm(m['pos'], axis=1), 60))
    print('shard', n, len(m['tri']), flush=True); return {f'shard{n}': m}, None, [round(float(x), 2) for x in o] + [round(r, 2)]


def main(out):
    from multiprocessing import get_context
    meshes = {}; ports = None; at = []
    with get_context('spawn').Pool(6) as pool:
        for ms, pt, o in pool.imap(task, range(-2, len(SEEDS))):
            meshes.update(ms); ports = pt or ports
            if o: at.append(o)
    write_glb(out, meshes, dict(ports=ports, shards=at, centre=YC, halfHeight=C, radius=A)); print('done')


if __name__ == '__main__':
    if sys.argv[1] == 'preview':
        part = sys.argv[2] == 'port'; f = union([s for _, s in port()]) if part else megalith()[0]
        for a in sys.argv[3:]:
            y, p = map(float, a.split(',')); preview(f, (0, 0, 0) if part else (0, YC, 0), (3.4, 3) if part else (110, 178), yaw=y, pitch=p, w=74)
    else:
        main(sys.argv[1])
