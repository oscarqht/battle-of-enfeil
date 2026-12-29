"""Original landing craft: a flat, square, plain grey slab with a troop bay sunk into its leading edge, plus the wreck pieces cut from it.

Nose and ramp face -Z, y = 0 is ground level.
"""
import sys
import numpy as np
from sdf import *
from sdf import _poly

HULL, INNER, TILE, GLASS, METAL, LAMP, HOT = 1, 2, 3, 4, 5, 6, 7
HALF, MID = 10.0, 1.95  # half side of the square and its centre along Z
RIM = [(0, 1.25), (0, 2.95), (-.22, 3.25), (-3.3, 4.30), (-40, 4.46), (-40, .62), (-.65, .62)]  # (distance in from the edge, height)
JETS = [(x, z) for x in (-7.0, 7.0) for z in (-4.9, 8.8)]


def bx(x0, x1, y0, y1, z0, z1, r=0.0):
    return box(abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2, r).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)


def plate(r=.10):
    """The whole outer shape: a rounded square in plan, bevelled gently on top and tightly below."""
    rim = [(x - r if x > -39 else x, y + (r if y < 2 else -r)) for x, y in RIM]

    def f(p):
        qx = np.abs(p[..., 0]) - (HALF - 1.2); qz = np.abs(p[..., 2] - MID) - (HALF - 1.2)
        d = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - 1.2
        return (_poly(rim, d, p[..., 1]) - r).astype(F)
    return Sdf(f)


def bay_cut(hull):
    bay = prism([(-1.95, 1.02), (1.95, 1.02), (1.95, 3.15), (1.45, 3.88), (-1.45, 3.88), (-1.95, 3.15)], 5.75, .03, 'z').move(0, 0, -1.60) & hull.grow(-.2)
    mouth = bx(-1.72, 1.72, 1.02, 3.02, -9.6, -6.9, .05)
    slit = bx(-1.42, 1.42, 3.16, 3.56, -9.6, -6.0, .04) - bx(-.07, .07, 3, 4, -9.6, -6)
    return bay | mouth | slit


def ship():
    hull = plate(); cut = bay_cut(hull); under = hull.grow(-.2)
    # troop bay: frames, ceiling rail, lockers, grab bars, cable runs
    frames = union([(prism([(-2.1, .9), (2.1, .9), (2.1, 3.25), (1.5, 4.0), (-1.5, 4.0), (-2.1, 3.25)], .07, .01, 'z') - prism([(-1.80, 1.0), (1.80, 1.0), (1.80, 3.10), (1.36, 3.74), (-1.36, 3.74), (-1.80, 3.10)], .5, .02, 'z')).move(0, 0, z) for z in np.arange(-6.6, 4.1, 1.52)]) & hull.grow(-.12)
    rail = (capsule((.62, 3.66, -6.8), (.62, 3.66, 3.9), .028).mirror() | (box(.012, .10, .05, .006).move(.62, 3.76, 0).repeat(2, .76, -8, 5)).mirror() & bx(-3, 3, 0, 5, -6.9, 4)) & under
    straps = (box(.008, .14, .022, .003).move(.62, 3.52, 0) | torus(.055, .012, 'z').move(.62, 3.34, 0)).repeat(2, .76, -8, 4).mirror() & bx(-3, 3, 0, 5, -5.9, 3.6)
    bars = (capsule((1.62, 1.05, 0), (1.62, 3.3, 0), .026) | capsule((1.62, 2.15, 0), (1.95, 2.15, 0), .022)).repeat(2, 1.52, -4, 2).move(0, 0, -.52).mirror()
    cable = union([capsule((x, 3.80, -6.9), (x, 3.80, 4.0), r) for x, r in ((-.24, .035), (-.14, .022), (.18, .03), (.28, .018))]) & under
    lockers = (box(.13, .42, .62, .02).move(1.86, 1.52, 0)).repeat(2, 1.52, -4, 2).move(0, 0, .24).mirror().groove(plane((0, 1, 0), 1.60), .008, .02)
    grate = (bx(-1.7, 1.7, .98, 1.045, -7.4, 4.1)) - (box(.12, .1, .022).move(0, 1.05, 0).repeat(0, .30, -5, 5).repeat(2, .085, -90, 50))
    bulk = bx(-1.95, 1.95, 1.0, 3.9, 4.05, 4.2) - bx(-.55, .55, 1.0, 3.0, 4.0, 4.12, .08) | bx(-.48, .48, 1.1, 2.92, 4.06, 4.14, .06).groove(box(.3, .7, 1).move(0, 2.0, 0), .01, .03)
    lamps = (box(.05, .02, .30, .01).move(1.30, 3.80, 0)).repeat(2, 1.52, -3, 2).move(0, 0, .24).mirror()
    # the only outside features: four flush lift jets, one slot drive in the trailing edge, four feet
    wells = union([cyl(.95, .5, .04).move(x, .62, z) for x, z in JETS]); slot = bx(-5.2, 5.2, 1.72, 2.12, 11.4, 12.6, .06)
    rings = union([torus(.95, .05).move(x, .63, z) for x, z in JETS]); hot = union([cyl(.84, .02).move(x, 1.08, z) for x, z in JETS]) | bx(-5.1, 5.1, 1.80, 2.04, 11.44, 11.48)
    feet = union([cyl(.42, .36, .05).move(x, .34, z) | cyl(.72, .08, .03).move(x, .08, z) for x in (-5.6, 5.6) for z in (-5.7, 9.6)])
    return {HULL: hull - cut - wells - slot, INNER: frames | bars | lockers | grate | bulk, METAL: rail | straps | cable | feet | rings, LAMP: lamps, HOT: hot}


def ramp():
    """Closed position fills the bay mouth; the hinge line is the local origin along X. Plate extends up +Y."""
    pl = box(1.66, 1.02, .085, .03).move(0, 1.02, 0)
    pl = pl - (box(1.45, .022, .05).move(0, 0, .09).repeat(1, .17, 1, 11)) | box(.05, 1.0, .12, .02).move(1.60, 1.02, .02).mirror()
    out = box(1.64, 1.0, .05, .03).move(0, 1.02, -.10)
    hinge = capsule((-1.6, 0, 0), (1.6, 0, 0), .07)
    return [(HULL, out), (INNER, pl), (METAL, hinge)]


def jag(p, s=1.0):
    return (fbm(p * .55 * s, 3) * .95 / s + fbm(p * 2.3 * s + 9, 3, ridged=True) * .16 / s).astype(F)


def region(x=(-99, 99), y=(-99, 99), z=(-99, 99), s=1.0):
    """Box in craft space with torn faces; the hull's own faces stay clean where a limit is left open."""
    def f(p):
        d = np.full(p.shape[:-1], -99, F)
        for i, (lo, hi) in enumerate((x, y, z)):
            q = p[..., [(i + 1) % 3, (i + 2) % 3, i]]
            if lo > -98: d = np.maximum(d, lo + jag(q + 3, s) - p[..., i])
            if hi < 98: d = np.maximum(d, p[..., i] - hi - jag(q + 17, s))
        return d.astype(F)
    return Sdf(f)


#: name: (region of the hull, its centre, turns, height of the centre above ground, half bounds)
PIECES = {
    'wreckRear': (dict(x=(3.3, 99), z=(4.3, 99)), (6.6, 2.5, 8.1), (('x', 11), ('z', -13)), 2.05, (5.2, 5.9, 5.4)),
    'wreckNose': (dict(x=(-3.9, 5.0), z=(-99, -2.7)), (.6, 2.5, -5.3), (('x', -8), ('z', 19)), 1.95, (5.8, 5.6, 4.2)),
    'wreckWall': (dict(x=(3.1, 99), y=(2.75, 99), z=(-5.7, -.1), s=1.4), (6.6, 3.5, -2.9), (('x', 77), ('z', -7)), 1.75, (4.8, 5.1, 2.6)),
    'wreckChunk': (dict(x=(7.5, 99), z=(2.0, 4.8), s=2.0), (8.8, 2.4, 3.4), (('z', 24), ('x', 13)), .85, (2.6, 3.0, 2.4)),
    'wreckRoof': (dict(x=(-6.9, -.2), y=(3.75, 99), z=(3.0, 8.4), s=1.6), (-3.55, 4.1, 5.7), (('x', -29), ('z', 6)), 1.15, (4.2, 3.4, 3.4)),
}


def piece(name):
    """Torn section of the hull. Drawn hollow with ribs, solid for collision."""
    lim, c, turns, h, _ = PIECES[name]; cut = region(**lim); mats = ship(); hull = plate(); bay = bay_cut(hull)
    core = hull.grow(-.24); cells = box(.76, 9, .76, .05).repeat(0, 1.7, -6, 6).repeat(2, 1.7, -6, 8) & core & Sdf(lambda p, b=bay: .22 - b(p)); deck = plane((0, 1, 0), 2.55).shell(.05)
    vis = {**mats, HULL: mats[HULL] - core, INNER: mats[INNER] | ((mats[HULL] & core) - (cells - deck))}

    def place(s):
        s = (s & cut).move(-c[0], -c[1], -c[2])
        for ax, d in turns: s = s.rot(ax, d)
        return s.move(0, h, 0)
    return [(m, place(s)) for m, s in vis.items()], union([place(s) for s in mats.values()])


def task(name):
    """One independent mesh job; the field is rebuilt here because closures do not cross processes."""
    meshes = {}; vol = None
    if name == 'ship':
        mats = list(ship().items()); f = union([s for _, s in mats]); v, t = grid_mesh(f, (-10.2, -.05, -8.25), (10.2, 4.7, 12.2), .05, lip=2.0)
        for l, n in ((0, 60000), (1, 13000), (2, 2600)):
            meshes[f'ship{l}'] = finish(f, v, t, n, .05, ao_radius=1.2, wear_h=.07, mats=mats)
    elif name == 'ramp':
        rm = ramp(); rf = union([s for _, s in rm]); v, t = grid_mesh(rf, (-1.8, -.12, -.24), (1.8, 2.15, .22), .024)
        meshes['ramp'] = finish(rf, v, t, 3600, .024, ao_radius=.3, wear_h=.03, mats=rm)
    else:
        pm, solid = piece(name); hx, top, hz = PIECES[name][4]; lo, hi = (-hx, -.7, -hz), (hx, top, hz); g = union([s for _, s in pm]); v, t = grid_mesh(g, lo, hi, .05, lip=2.4)
        for l, n in ((0, 17000), (1, 3600)):
            meshes[f'{name}{l}'] = finish(g, v, t, n, .05, ao_radius=1.0, wear_h=.08, mats=pm)
        b = meshes[f'{name}0']['pos']; vol = bake_volume(solid, b.min(0) - .3, b.max(0) + .5, .3)
    print(name, {k: (len(m['tri']), m['pos'].min(0).round(1).tolist(), m['pos'].max(0).round(1).tolist()) for k, m in list(meshes.items())[:1]}, flush=True); return name, meshes, vol


def main(out):
    from multiprocessing import get_context
    meshes = {}; vols = {}
    with get_context('spawn').Pool(5) as pool:
        for name, ms, vol in pool.imap(task, ('ship', 'ramp') + tuple(PIECES)):
            meshes.update(ms)
            if vol: vols[name] = vol
    write_glb(out, meshes, dict(volumes=vols)); print('done')


if __name__ == '__main__':
    if sys.argv[1] == 'preview':
        f = union(list(ship().values())) if sys.argv[2] == 'ship' else union([s for _, s in piece(sys.argv[2])[0]])
        for a in sys.argv[3:]:
            y, p = map(float, a.split(',')); preview(f, (0, 2.4, 2), (27, 15), yaw=y, pitch=p, w=130) if sys.argv[2] == 'ship' else preview(f, (0, 2.2, 0), (12, 7), yaw=y, pitch=p, w=96)
    else:
        main(sys.argv[1])
