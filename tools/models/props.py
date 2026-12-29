"""Battlefield props: handheld Shield Breaker, Stone Burner sled, deployable barricade, cargo pod and shore rocks."""
import sys
import numpy as np
from sdf import *

PLATE, INNER, RUBBER, GLASS, METAL, LAMP, HOT, ROCK = 1, 2, 3, 4, 5, 6, 7, 8


def bx(x0, x1, y0, y1, z0, z1, r=0.0):
    return box(abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2, r).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)


def breaker():
    """Short bullpup induction gun. Origin in the trigger fist, bore 125 mm above it, firing down -Z."""
    # The sloped forward cheeks stop short of the barrel. A slit through each cheek exposes the rails.
    shell = prism([(-.865, .088), (-.865, .152), (-.706, .218), (-.279, .224), (-.182, .202),
                   (.067, .202), (.078, .078), (-.145, .054), (-.237, .005), (-.620, .005)], .085, .012)
    shell = shell.meet(plane((1, .60, 0), .155).mirror(), .005).meet(plane((1, -.7, 0), .047).mirror(), .006)
    slot = prism([(-.88, .118), (-.88, .142), (-.383, .142), (-.35, .119)], .14, .004)
    shell = shell - slot
    shell = shell.groove(plane((0, .4, 1)).move(0, .12, -.312), .003, .011)
    shell = shell.groove(plane((0, -.5, 1)).move(0, .12, -.66), .003, .011)
    barrel = (cyl(.064, .314, .005, 'z') - cyl(.045, .34, .005, 'z')).move(0, .125, -.531)
    rim = (oct_cyl(.076, .030, .006) - cyl(.047, .09, .003, 'z')).move(0, .125, -.845)
    fins = prism([(-.914, .184), (-.914, .204), (-.410, .261), (-.410, .24), (-.651, .209), (-.745, .167)], .077, .006)
    fins = fins | prism([(-.904, .048), (-.904, .069), (-.673, .069), (-.601, .035), (-.513, .015), (-.513, -.008)], .076, .006)
    # Contrasting armoured saddle and butt pad with a cutout sweeping under the thumb.
    stock = prism([(.072, .205), (.174, .205), (.253, .134), (.253, -.026),
                   (.211, -.069), (.104, -.069), (.078, .039), (-.046, .065), (-.046, .167)], .068, .012)
    pad = prism([(.226, -.055), (.249, -.042), (.269, -.022), (.268, .123), (.226, .165)], .073, .009)
    pad = pad.groove(plane((0, 1, 0)).repeat(1, .020, 0, 6), .003, .008)
    saddle = prism([(-.163, .213), (.123, .213), (.148, .165), (.130, -.061), (.086, -.061), (.056, .054),
                    (.030, .079), (-.082, .079), (-.082, .139)], .091, .008)
    saddle = saddle.groove(plane((0, 1, 0), .158), .0025, .009)
    grip = prism([(-.035, .077), (.011, .08), (.052, -.079), (.011, -.079)], .021, .008)
    grip = grip.groove(plane((0, 1, 0)).repeat(1, .014, -4, 2), .002, .005)
    guard = prism([(-.149, .060), (-.098, .048), (-.081, -.045), (.032, -.056),
                   (.126, -.043), (.11, -.086), (-.033, -.084), (-.126, -.054)], .033, .008)
    trigger = capsule((0, .044, -.058), (0, .007, -.043), .006)
    fore = (capsule((0, .024, -.217), (0, -.067, -.195), .027) |
            box(.039, .014, .045, .010).move(0, -.068, -.201))
    brace = prism([(-.376, .04), (-.262, .037), (-.236, -.050), (-.207, -.059),
                   (-.208, -.080), (-.286, -.069)], .061, .007)
    # Shrouded optical sight, rubber eyecup, and inset lenses.
    bridge = box(.038, .028, .078, .005).move(0, .235, -.073) - box(.05, .012, .045, .004).move(0, .235, -.073)
    scope = (oct_cyl(.054, .109, .005) | cyl(.040, .136, .006, 'z')).move(0, .287, -.073)
    glass = cyl(.032, .138, .004, 'z').move(0, .287, -.073)
    trim = torus(.042, .005, 'z').move(0, .287, .042) | torus(.044, .005, 'z').move(0, .287, -.192)
    bolts = union([cyl(.009, .006, .002, 'x').move(x, y, z) for x, y, z in
                   ((.085, .103, -.671), (.085, .104, -.367), (.091, .181, -.098), (.091, .028, .106))]).mirror()
    vents = box(.12, .022, .006, .003).repeat(2, .028, -3, 3).rx(-24).move(0, .067, -.484)
    coil = box(.061, .044, .147, .008).move(0, .081, -.476)
    cells = box(.093, .017, .006, .003).repeat(2, .020, -1, 1).rx(-24).move(0, .119, -.021)
    core = box(.074, .007, .233, .003).move(0, .130, -.613) | cyl(.043, .01, .002, 'z').move(0, .125, -.82)
    return [(PLATE, (shell - vents) | stock | fins | brace), (METAL, rim | bolts | trim | trigger),
            (INNER, barrel | scope | bridge | guard), (RUBBER, grip | fore | pad), (GLASS, glass),
            (LAMP, cells), (HOT, coil | core), (8, saddle)]


def sled():
    """Stone Burner on its haul sled; tow bar at the -Z end, rear guard at +Z."""
    run = prism([(-1.48, .30), (-1.36, .40), (-1.12, .16), (-.95, .09), (1.12, .09), (1.12, .0), (-1.02, .0), (-1.26, .10)], .055, .015, 'x').move(.50, 0, 0).mirror()
    fr = union([box(.52, .035, .045, .01).move(0, .20, z) for z in (-.92, -.30, .32, .94)]) | union([box(.03, .16, .05, .008).move(x, .16, z) for x in (-.50, .50) for z in (-.92, .94)]) | box(.03, .03, 1.0, .008).move(.50, .24, 0).mirror()
    tow = capsule((-.44, .36, -1.30), (.44, .36, -1.30), .026) | capsule((.44, .36, -1.30), (.50, .24, -.92), .022).mirror() | torus(.062, .015, 'x').move(.30, .36, -1.36).mirror()
    body = oct_cyl(.435, .80, .03).move(0, .72, .02)
    body = body.groove(plane((0, 0, 1), -.44), .010, .035).groove(plane((0, 0, 1), .46), .010, .035)
    core = cyl(.455, .30, .02, 'z').move(0, .72, .02) - (box(.055, .8, .235, .02).move(0, .72, .02) | box(.8, .055, .235, .02).move(0, .72, .02)) - (box(.055, .8, .235, .02).rz(45) | box(.8, .055, .235, .02).rz(45)).move(0, .72, .02)
    glow = cyl(.405, .27, .01, 'z').move(0, .72, .02)
    caps = (cyl(.36, .07, .03, 'z', r2=.36) | cyl(.20, .11, .02, 'z')).move(0, .72, -.86) | (cyl(.37, .06, .02, 'z') | cyl(.15, .11, .02, 'z')).move(0, .72, .88)
    caps = caps | union([capsule((.30 * np.cos(a), .72 + .30 * np.sin(a), -.93), (.30 * np.cos(a), .72 + .30 * np.sin(a), -.80), .025) for a in np.arange(0, 6.2, np.pi / 4)])
    band = union([(cyl(.478, .038, .008, 'z') - cyl(.44, .2, 0, 'z') | box(.05, .05, .045, .01).move(.0, .49, 0)).move(0, .72, z) for z in (-.62, .66)])
    fins = union([box(.012, .055, .115, .004).move(0, .47, 0).rz(a) for a in np.arange(-60, 61, 12)]).move(0, .72, .02)
    legs = union([prism([(-.10, .20), (.10, .20), (.05, .45), (-.05, .45)], .035, .008, 'x').move(x, 0, z) for x in (-.34, .34) for z in (-.62, .66)])
    panel = box(.17, .045, .15, .015).rx(16).move(0, 1.235, .36) | box(.13, .06, .10, .01).move(0, 1.18, .36)
    handle = capsule((-.085, 1.40, .36), (.085, 1.40, .36), .020) | capsule((0, 1.24, .36), (0, 1.40, .36), .014) | torus(.030, .006, 'x').move(.11, 1.30, .30)
    guard = prism([(-.62, .30), (.62, .30), (.70, .62), (.62, 1.14), (.44, 1.30), (-.44, 1.30), (-.62, 1.14), (-.70, .62)], .030, .012, 'z').rx(-7).move(0, 0, -1.12)
    guard = guard.groove(plane((0, 1, 0), .84), .007, .02).groove(plane((1, 0, 0), .36).mirror(), .007, .02) - union([box(.09, .03, .3, .01).move(x, .46, -1.1) for x in (-.30, .30)])
    guard = guard | union([capsule((x, .30, -1.05), (x, .95, -1.16), .022) for x in (-.40, .40)])
    lamps = union([box(.016, .008, .016, .003).rx(16).move(x, 1.275, .305) for x in (-.09, -.045, 0)]) | union([box(.05, .012, .006, .002).move(x, 1.02, .905) for x in (-.12, .12)])
    return [(PLATE, body | guard | panel), (METAL, run | fr | tow | caps | band | handle | legs), (INNER, core | fins), (HOT, glow), (LAMP, lamps)]


def oct_cyl(r, h, rr):
    a = [(r * np.cos(t), r * np.sin(t)) for t in np.arange(np.pi / 8, 2 * np.pi, np.pi / 4)]
    return prism(a, h, rr, 'z')


def barricade():
    pl = prism([(-1.15, .0), (1.15, .0), (1.15, .92), (.98, 1.16), (-.98, 1.16), (-1.15, .92)], .055, .02, 'z').rx(9).move(0, 0, 0)
    pl = pl.groove(plane((1, 0, 0), .40).mirror(), .010, .03).groove(plane((0, 1, 0), .30), .010, .03) - box(.24, .035, .4, .01).move(0, .90, 0)
    feet = union([prism([(-.10, .0), (.72, .0), (.72, .06), (.02, .70), (-.02, .70)], .035, .01, 'x').move(x, 0, 0) for x in (-.80, .80)])
    lamp = box(.10, .010, .006, .002).move(.75, .98, -.225)
    return [(PLATE, pl), (METAL, feet), (LAMP, lamp)]


def crate():
    b = box(.95, .62, .62, .05).move(0, .60, 0); b = b.groove(plane((0, 1, 0), .82), .010, .03).groove(plane((1, 0, 0), .32).mirror(), .010, .03)
    rib = union([box(.05, .65, .65, .02).move(x, .60, 0) for x in (-.72, .72)]) | union([box(.97, .035, .10, .01).move(0, .03, z) for z in (-.42, .42)])
    h = capsule((.99, .62, -.16), (.99, .62, .16), .018).mirror() | capsule((.94, .62, -.16), (.99, .62, -.16), .018).mirror() | capsule((.94, .62, .16), (.99, .62, .16), .018).mirror()
    return [(PLATE, b), (METAL, rib | h)]


def rock(seed, sx, sy, sz, n=5, tilt=14):
    rng = np.random.default_rng(seed); parts = []
    for i in range(n):
        w = rng.uniform(.38, .72, 3) * [sx, sy, sz]; o = rng.uniform(-.42, .42, 3) * [sx, .35 * sy, sz]
        parts.append(box(*(w * [1, 1, 1]), .06).rx(rng.uniform(-tilt, tilt)).rz(rng.uniform(-tilt, tilt)).ry(rng.uniform(0, 180)).move(o[0], o[1] + sy * .30, o[2]))
    s = union(parts, .28); off = seed * 7.3
    lay = lambda p: (p[..., 1] * 1.0 + .30 * p[..., 0] + fbm(p * .5 + off, 2) * .5)

    def g(p):
        y = lay(p); st = np.abs(((y * 2.1) % 1.0) - .5) * 2
        return (-(fbm(p * .75 + off, 3, ridged=True)) * .26 - fbm(p * 2.6 + off, 3) * .13 - fbm(p * 8.5 + off, 2, ridged=True) * .030 + np.clip(.22 - st, 0, 1) * .28).astype(F)
    return [(ROCK, s.displace(g))]


ROCKS = {'rockA': (3, 3.1, 1.7, 1.5, 6), 'rockB': (11, 2.3, 2.2, 1.7, 6), 'rockC': (23, 4.2, 1.25, 1.6, 7), 'rockD': (31, 1.5, 1.15, 1.2, 4), 'rockE': (47, 5.6, 2.6, 2.4, 9)}


def main(out):
    meshes = {}; vols = {}

    def add(name, mats, lo, hi, res, lods, ao, wear, vol=None, lip=1.8):
        f = union([s for _, s in mats]); v, t = grid_mesh(f, lo, hi, res, lip=lip)
        for l, n in enumerate(lods):
            meshes[f'{name}{l}'] = finish(f, v, t, n, res, ao_radius=ao, wear_h=wear, mats=mats)
        if vol: vols[name] = bake_volume(f, np.array(lo) - vol, np.array(hi) + vol, vol)
        print(name, [len(meshes[f'{name}{l}']['tri']) for l in range(len(lods))], flush=True)
    add('breaker', breaker(), (-.11, -.11, -.94), (.11, .37, .29), .0036, (25000, 3200), .10, .007)
    add('sled', sled(), (-.80, -.04, -1.60), (.80, 1.50, 1.20), .0085, (38000, 6000), .25, .014, vol=.12)
    add('barricade', barricade(), (-1.25, -.05, -.35), (1.25, 1.28, .85), .014, (5000, 900), .35, .02, vol=.12)
    add('crate', crate(), (-1.1, -.06, -.75), (1.1, 1.32, .75), .016, (5200, 900), .4, .02, vol=.15)
    for n, (seed, sx, sy, sz, k) in ROCKS.items():
        add(n, rock(seed, sx, sy, sz, k), (-sx * 1.45 - .6, -.8, -sz * 1.45 - .8), (sx * 1.45 + .6, sy * 1.7 + .7, sz * 1.45 + .8), .055 if sx < 4 else .07, (11000, 2200), .9, .12, vol=.3, lip=2.6)
    write_glb(out, meshes, dict(volumes=vols)); print('done')


if __name__ == '__main__':
    if sys.argv[1] == 'preview':
        P = dict(gun=(breaker, (0, .12, -.32), (1.32, .56)), sled=(sled, (0, .7, 0), (3.4, 1.8)), rock=(lambda: rock(*ROCKS['rockB']), (0, 1.5, 0), (9, 5.5)))
        for a in sys.argv[2:]:
            n, y, p = a.split(','); fn, c, s = P[n]; preview(union([q for _, q in fn()]), c, s, yaw=float(y), pitch=float(p), w=108)
    else:
        main(sys.argv[1])
