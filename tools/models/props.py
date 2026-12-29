"""Battlefield props: shield-breaker cannon, Stone Burner sled, deployable barricade, cargo pod and shore rocks."""
import sys
import numpy as np
from sdf import *

PLATE, INNER, RUBBER, GLASS, METAL, LAMP, HOT, ROCK = 1, 2, 3, 4, 5, 6, 7, 8


def bx(x0, x1, y0, y1, z0, z1, r=0.0):
    return box(abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2, r).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)


def cannon_gun():
    """Origin at the trunnion, muzzle -Z, operator handles at +Z."""
    rail = prism([(-3.75, .10), (-3.60, .165), (-.45, .20), (-.30, .10), (-.30, .055), (-3.75, .055)], .085, .012, 'x')
    rails = rail | rail.rz(180)
    rails = rails.groove(plane((0, 0, 1)).repeat(2, .42, -9, -1), .008, .02)
    coils = union([(cyl(.235 - i * .012, .10, .02, 'z') - box(.095, .5, 1) | torus(.225 - i * .012, .032, 'z')).move(0, 0, -.72 - i * .52) for i in range(5)])
    spine = union([capsule((x, y, -.4), (x * .8, y * .8, -3.0), .022) for x, y in ((.205, .10), (-.205, .10), (.205, -.10), (-.205, -.10))])
    muzzle = (box(.15, .235, .16, .03) - box(.05, .5, .5) - box(.5, .045, .045).repeat(2, .11, -1, 1)).move(0, 0, -3.78)
    breech = prism([(-.34, -.20), (-.34, .22), (.30, .29), (.62, .20), (.70, .02), (.62, -.20), (.10, -.30)], .19, .03, 'x')
    breech = breech.groove(plane((0, 0, 1), .02), .008, .03).groove(plane((0, 0, 1), .36), .008, .03).groove(plane((0, 1, .2), .09), .007, .02)
    vents = union([box(.012, .02, .11, .004).move(.192, .06 + i * .05, .20) for i in range(3)]).mirror()
    cells = union([(cyl(.074, .20, .02, 'z') | cyl(.050, .225, .01, 'z')).move(-.305, .16 - i * .165, .16) for i in range(3)])
    cage = union([box(.05, .012, .16, .004).move(-.24, .16 - i * .165 + .0, .16) for i in range(3)]) | box(.018, .27, .03, .005).move(-.215, 0, .30) | box(.018, .27, .03, .005).move(-.215, 0, .02)
    lamps = union([box(.012, .012, .10, .004).move(-.383, .16 - i * .165, .16) for i in range(3)]) | box(.05, .012, .008, .002).move(0, .30, .36)
    yoke = union([capsule((x * .55, -.06, .60), (x, -.02, .98), .024) for x in (-.27, .27)]) | capsule((-.27, -.02, .98), (.27, -.02, .98), .020)
    grips = union([capsule((x, .02, 1.0), (x, -.17, 1.05), .021) for x in (-.27, .27)])
    sight = box(.05, .045, .10, .012).move(.0, .40, .30) | box(.012, .07, .05, .003).move(0, .33, .30)
    sglass = box(.036, .032, .104, .006).move(0, .40, .30)
    shield = prism([(.27, -.62), (.98, -.52), (1.12, -.12), (1.06, .48), (.62, .86), (.25, .86)], .028, .01, 'z').groove(plane((0, 1, 0), .16), .007, .02).groove(plane((1, 0, 0), .62), .006, .018) - box(.09, .035, .5, .01).move(.52, .52, 0)
    shield = shield | union([box(.025, .55, .03, .006).move(x, .10, .035) for x in (.42, .88)])
    shield = shield.ry(-16).move(0, 0, -.30).mirror()
    heat = box(.055, .040, 1.72).move(0, 0, -2.1)
    return [(PLATE, rails | breech | shield), (METAL, coils | spine | muzzle | yoke | cells), (INNER, cage | vents | sight), (RUBBER, grips), (LAMP, lamps), (GLASS, sglass), (HOT, heat)]


def cannon_base():
    legs = []
    for a in (0, 122, 238):
        l = prism([(-1.75, .06), (-1.62, .18), (-.34, .74), (-.22, .74), (-.22, .50), (-1.60, .04)], .075, .015, 'x') | cyl(.23, .035, .012).move(0, .035, -1.68) | capsule((0, .08, -1.0), (0, .62, -.16), .028) | capsule((0, -.25, -1.68), (0, .10, -1.68), .03)
        legs.append(l.ry(a))
    ped = lathe([(0, .30), (.30, .32), (.34, .42), (.24, .56), (.20, .90), (.27, .98), (.27, 1.06), (0, 1.06)])
    gear = cyl(.33, .035, .008).move(0, .78, 0) - (box(.02, .1, .05).move(0, .78, -.335)).radial(28)
    yoke = union([prism([(-.20, 1.02), (.20, 1.02), (.12, 1.52), (.06, 1.58), (-.06, 1.58), (-.12, 1.52)], .035, .012, 'x').move(x, 0, 0) for x in (-.245, .245)]) | box(.28, .04, .20, .01).move(0, 1.05, 0)
    pin = cyl(.07, .32, .015, 'x').move(0, 1.45, 0)
    cable = union([capsule(a, b, .03) for a, b in (((.2, .5, .2), (.5, .10, .6)), ((.5, .10, .6), (1.1, .04, .9)), ((1.1, .04, .9), (1.6, .05, 1.0)))])
    pack = box(.42, .30, .30, .03).move(1.85, .29, 1.05).groove(plane((0, 1, 0), .38), .008, .02).groove(plane((1, 0, 0), 1.85), .008, .02) | capsule((1.6, .62, 1.05), (2.1, .62, 1.05), .02)
    lamp = box(.10, .012, .006, .002).move(1.85, .47, .748)
    return [(PLATE, union(legs) | yoke | pack), (METAL, ped | gear | pin), (RUBBER, cable), (LAMP, lamp)]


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
    add('cannonGun', cannon_gun(), (-1.35, -.75, -4.05), (1.35, .95, 1.15), .0125, (34000, 5000), .3, .02)
    add('cannonBase', cannon_base(), (-1.9, -.30, -2.0), (2.4, 1.75, 2.0), .0135, (16000, 3000), .35, .02, vol=.15)
    add('sled', sled(), (-.80, -.04, -1.60), (.80, 1.50, 1.20), .0085, (38000, 6000), .25, .014, vol=.12)
    add('barricade', barricade(), (-1.25, -.05, -.35), (1.25, 1.28, .85), .014, (5000, 900), .35, .02, vol=.12)
    add('crate', crate(), (-1.1, -.06, -.75), (1.1, 1.32, .75), .016, (5200, 900), .4, .02, vol=.15)
    for n, (seed, sx, sy, sz, k) in ROCKS.items():
        add(n, rock(seed, sx, sy, sz, k), (-sx * 1.45 - .6, -.8, -sz * 1.45 - .8), (sx * 1.45 + .6, sy * 1.7 + .7, sz * 1.45 + .8), .055 if sx < 4 else .07, (11000, 2200), .9, .12, vol=.3, lip=2.6)
    write_glb(out, meshes, dict(volumes=vols)); print('done')


if __name__ == '__main__':
    if sys.argv[1] == 'preview':
        P = dict(gun=(cannon_gun, (0, 0, -1.4), (5.6, 2.2)), base=(cannon_base, (0, .8, 0), (4.6, 2.2)), sled=(sled, (0, .7, 0), (3.4, 1.8)), rock=(lambda: rock(*ROCKS['rockB']), (0, 1.5, 0), (9, 5.5)))
        for a in sys.argv[2:]:
            n, y, p = a.split(','); fn, c, s = P[n]; preview(union([q for _, q in fn()]), c, s, yaw=float(y), pitch=float(p), w=108)
    else:
        main(sys.argv[1])
