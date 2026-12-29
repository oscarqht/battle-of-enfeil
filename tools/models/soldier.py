"""Original sealed-armour infantry figure, shared by every soldier including the player.

Bind pose is an A-pose facing -Z, 1.93 m tall. Hard plates follow one bone each; the pressure suit is skinned.
"""
import sys
import numpy as np
from sdf import *

PLATE, SUIT, RUBBER, GLASS, METAL, LAMP, GUN = 1, 2, 3, 4, 5, 6, 7
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavR', 'armR', 'foreR', 'handR', 'clavL', 'armL', 'foreL', 'handL',
         'thighR', 'shinR', 'footR', 'toeR', 'thighL', 'shinL', 'footL', 'toeL', 'gun']
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19, -1]
A = 35.0
sa, ca = np.sin(np.deg2rad(A)), np.cos(np.deg2rad(A))
SH = np.array([0.215, 1.515, 0.015]); HIP = np.array([0.105, 0.965, 0.0])


def on_arm(y): return SH + np.array([sa * y, -ca * y, 0])


JOINT = {'pelvis': (0, 1.0, 0), 'spine': (0, 1.13, .01), 'chest': (0, 1.33, .015), 'neck': (0, 1.575, .02), 'head': (0, 1.655, .005),
         'clavR': (.045, 1.51, .01), 'armR': SH, 'foreR': on_arm(.30), 'handR': on_arm(.57),
         'thighR': HIP, 'shinR': HIP + [.008, -.435, -.005], 'footR': HIP + [.013, -.86, .02], 'toeR': HIP + [.018, -.92, -.125], 'gun': (0, 0, 0)}
for k in list(JOINT):
    JOINT[k] = np.array(JOINT[k], float)
    if k.endswith('R'):
        JOINT[k[:-1] + 'L'] = JOINT[k] * [-1, 1, 1]


def arm(s): return s.rz(A).move(*SH)
def leg(s): return s.move(*HIP)
def above(y): return plane((0, -1, 0), -y)
def below(y): return plane((0, 1, 0), y)
def tube(pts, r): return union([capsule(a, b, r) for a, b in zip(pts, pts[1:])], r * 0.4)


def bez(a, b, c, n=9):
    a, b, c = map(np.array, (a, b, c)); return [tuple((1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c) for t in np.linspace(0, 1, n)]


# ------------------------------------------------------------------ helmet
def helmet():
    cy = 1.755
    skull = ellipsoid(.126, .148, .150).move(0, cy + .006, .002).meet(box(.120, .3, .3, .02).move(0, cy, 0), .035)
    jaw = ellipsoid(.100, .092, .118).move(0, cy - .082, -.026).meet(box(.090, .072, .125, .02).move(0, cy - .085, -.02), .02)
    base = skull.blend(jaw, .045)
    band = prism([(-.140, .046), (.140, .046), (.140, -.012), (.078, -.030), (.030, -.016), (-.030, -.016), (-.078, -.030), (-.140, -.012)], .115, .004, 'z').move(0, cy, -.135)
    side = plane((0, 0, 1), -.022)
    visor_zone = band & side
    shellp = base.carve(visor_zone & base.grow(-.013).shell(.0129), .006) - (visor_zone & (base & Sdf(lambda p, b=base: -(b(p) + .013))))
    cap = base.grow(.011).meet(prism([(-.2, .040), (-.150, .056), (-.060, .050), (.030, .012), (.090, -.045), (.2, -.075), (.2, .3), (-.2, .3)], .2, .004, 'x').move(0, cy, 0), .008)
    cap = cap.groove(plane((1, 0, 0), .040).mirror(), .0016, .006)
    crest = base.grow(.021).meet(box(.024, .2, .2, .006).move(0, cy, 0), .010).meet(prism([(-.170, .075), (-.05, .062), (.10, .0), (.17, -.01), (.17, .3), (-.17, .3)], .1, 0, 'x').move(0, cy, 0), .008)
    filt = (cyl(.030, .030, .006, 'z') | cyl(.0335, .008, .003, 'z').move(0, 0, -.012) | cyl(.024, .036, .004, 'z')).groove(cyl(.019, 1, 0, 'z'), .0015, .004).groove(plane((0, 1, 0)).repeat(1, .009, -2, 2), .0013, .005)
    filt = filt.rx(24).ry(-34).move(.071, cy - .100, -.118).mirror()
    mouth = box(.034, .032, .030, .009).rx(-14).move(0, cy - .098, -.132).groove(plane((0, 1, 0), cy - .1).repeat(1, .013, -2, 2), .0016, .007)
    puck = (cyl(.040, .016, .006, 'x') | cyl(.026, .021, .004, 'x')).groove(cyl(.032, 1, 0, 'x'), .0013, .004).move(.124, cy - .008, .014).mirror()
    ant = capsule((.142, cy + .0, .03), (.150, cy + .165, .085), .0045, .0028) | cyl(.009, .018, .003).move(.142, cy + .004, .03)
    lens = (cyl(.014, .016, .003, 'z') | cyl(.009, .012, .002, 'z').move(.021, -.013, 0) | box(.032, .024, .012, .005).move(.008, -.004, .008)).ry(-26).move(.094, cy + .064, -.112)
    glass = base.grow(-.0085) & band.grow(-.0015) & side
    lamp = cyl(.0085, .006, .002, 'z').ry(26).move(-.096, cy + .062, -.122)
    seal = lathe([(.060, 1.585), (.094, 1.580), (.100, 1.600), (.092, 1.628), (.098, 1.645), (.088, 1.668), (.060, 1.668)]).move(0, 0, .008)
    parts = [(PLATE, shellp | cap | crest | puck), (METAL, filt | mouth | lens | ant), (GLASS, glass), (LAMP, lamp)]
    return [('head', parts, (-.20, 1.62, -.20), (.20, 1.95, .19), .0042, 5200), ('neck', [(RUBBER, seal)], (-.12, 1.565, -.11), (.12, 1.685, .13), .005, 500)]


# ------------------------------------------------------------------ torso
def torso():
    env = ellipsoid(.232, .36, .200).move(0, 1.39, .0)
    front = prism([(.025, 1.552), (-.070, 1.556), (-.135, 1.500), (-.176, 1.395), (-.160, 1.290), (-.115, 1.236), (.025, 1.228)], .215, .014, 'x').meet(env, .03)
    keel = prism([(-.120, 1.530), (-.158, 1.480), (-.197, 1.385), (-.180, 1.270), (-.120, 1.250)], .032, .010, 'x')
    pec = box(.10, .085, .06, .02).rz(-9).ry(16).move(.108, 1.425, -.128).mirror()
    front = front.blend(pec, .03).blend(keel, .02)
    front = front.groove(plane((1, 0, 0), .058).rz(-8).mirror(), .0022, .009).groove(plane((0, 1, -.25), 1.325), .0022, .009)
    armhole = capsule((.235, 1.40, .02), (.235, 1.60, .02), .066).mirror()
    front = front.carve(armhole, .012)
    back = prism([(.015, 1.560), (.095, 1.548), (.140, 1.450), (.138, 1.310), (.100, 1.236), (.015, 1.228)], .200, .014, 'x').meet(env.move(0, 0, .015), .03).carve(armhole, .012)
    gorget = lathe([(.108, 1.530), (.150, 1.522), (.168, 1.575), (.160, 1.612), (.146, 1.612), (.128, 1.560)]).move(0, 0, .010).displace(lambda p: (np.maximum(-p[..., 2] - .02, 0) * .22).astype(F))
    strap = box(.026, .012, .115, .006).move(.128, 1.552, .02).mirror()
    comm = (box(.047, .034, .020, .006) | box(.016, .010, .006, .002).move(-.022, .012, -.020) | cyl(.008, .008, .002, 'z').move(.014, .012, -.020) | cyl(.008, .008, .002, 'z').move(.034, .012, -.020)).rx(9).ry(14).move(-.100, 1.452, -.186)
    hose = tube(bez((-.076, 1.640, -.140), (-.150, 1.560, -.255), (-.112, 1.485, -.200)), .0115)
    hose = hose.displace(lambda p: (np.sin(p[..., 1] * 520) * .0012).astype(F))
    ammo = union([box(.021, .044, .017, .005).move(x, 1.262, -.158 + abs(x) * .28) for x in (-.095, -.048, .0, .048, .095)])
    lampc = box(.012, .004, .004, .001).ry(14).move(-.086, 1.437, -.207)
    pack = box(.150, .205, .068, .018).move(0, 1.405, .205)
    pack = pack.carve(box(.085, .080, .02, .006).move(0, 1.455, .274), .006) | box(.074, .068, .012, .004).move(0, 1.455, .262).groove(plane((0, 1, 0), 1.455).repeat(1, .021, -3, 3), .003, .010)
    pack = pack.groove(plane((0, 1, 0), 1.335), .002, .008).groove(plane((1, 0, 0), .102).mirror(), .002, .008)
    tank = capsule((.150, 1.275, .226), (.150, 1.525, .226), .049).mirror()
    clamp = union([(cyl(.054, .010, .003) | box(.020, .010, .030, .003).move(-.03, 0, -.03)).move(.150, y, .226).mirror() for y in (1.315, 1.475)])
    valve = (cyl(.016, .020, .004) | cyl(.026, .006, .002).move(0, .018, 0)).move(.150, 1.585, .226).mirror()
    handle = tube([(-.052, 1.600, .205), (-.045, 1.642, .205), (.045, 1.642, .205), (.052, 1.600, .205)], .0095)
    hook = torus(.030, .0075, 'z').move(0, 1.292, .286) | box(.020, .012, .014, .004).move(0, 1.324, .280)
    lampb = (box(.020, .0065, .005, .002).move(.054, 1.572, .274)).mirror()
    chest = [(PLATE, front | back | gorget | pack), (METAL, tank | clamp | valve | handle | hook), (RUBBER, strap | hose | ammo | comm), (LAMP, lampc | lampb)]

    def ring(y, h, x, z, t, tilt=0):
        e = Sdf(lambda p: ((np.hypot(p[..., 0] / x, p[..., 2] / z) - 1) * min(x, z)).astype(F))
        return (e.shell(t).meet(plane((0, 1, 0), h), .006).meet(plane((0, -1, 0), h), .006)).rx(tilt).move(0, y, .004)
    abd = union([ring(1.205 - i * .050, .030, .176 - i * .003, .134 - i * .004, .008, 5) for i in range(3)]) & plane((0, 0, 1), .070)
    belt = ring(1.030, .026, .182, .142, .011)
    buckle = box(.036, .024, .012, .005).move(0, 1.030, -.150).groove(box(.022, .013, 1), .0015, .005)
    pouch = union([(box(.034, .042, .024, .008) | box(.036, .012, .027, .005).move(0, .030, 0)).ry(a).move(x, 1.005, z) for x, z, a in
                   ((.096, -.142, -28), (-.096, -.142, 28), (.186, -.040, -78), (-.186, -.040, 78), (.180, .060, -112), (-.180, .060, 112), (.068, .156, 0), (-.068, .156, 0))])
    groin = prism([(-.066, 1.000), (.066, 1.000), (.050, .930), (.020, .885), (-.020, .885), (-.050, .930)], .010, .005, 'z').rx(-10).move(0, .16, .035).move(0, -.16, -.160)
    pel = [(PLATE, groin | belt), (RUBBER, pouch), (METAL, buckle)]
    return [('chest', chest, (-.27, 1.215, -.27), (.27, 1.67, .32), .0055, 7800), ('spine', [(PLATE, abd)], (-.20, 1.05, -.16), (.20, 1.26, .10), .0055, 900),
            ('pelvis', pel, (-.24, .87, -.20), (.24, 1.075, .20), .0055, 2200)]


# ------------------------------------------------------------------ limbs (right side; mirrored for the left)
def limbs():
    lay = []
    for i, (y, rx, ry, rz, lo, hi) in enumerate(((.012, .112, .104, .124, -.045, .13), (-.052, .104, .086, .114, -.105, -.012), (-.100, .094, .074, .102, -.150, -.062))):
        s = ellipsoid(rx, ry, rz).move(.004, y, 0).shell(.006).meet(above(lo), .006).meet(below(hi), .006).meet(plane((-1, -.25, 0), .030), .006)
        lay.append(s)
    paul = lay[0].groove(plane((0, 0, 1), .045).mirror(2), .002, .006) | lay[1] | lay[2]
    rim = torus(.104, .006, 'y').scale(1).move(.004, -.034, 0) & plane((-1, 0, 0), -.02)
    upper = cyl(.064, .058, .008).move(0, -.205, 0).shell(.006).meet(plane((-1, 0, 0), .020), .006)
    arm_up = [(PLATE, arm(paul | upper)), (METAL, arm(rim))]
    cop = ellipsoid(.052, .062, .056).move(.006, -.300, .022).meet(plane((0, 0, -1), .004), .008).groove(torus(.036, .002, 'z').move(.006, -.3, .06), .0015, .004)
    gaunt = cyl(.048, .100, .010, r2=.062).move(0, -.448, 0).blend(box(.020, .085, .046, .010).move(.036, -.445, 0), .012)
    gaunt = gaunt.groove(plane((0, 1, 0), -.385), .0018, .007).groove(plane((0, 1, 0), -.515), .0018, .007) - cyl(.040, .3)
    wrist = (box(.012, .046, .030, .005).move(.066, -.452, -.002)).groove(box(1, .034, .019).move(0, -.452, -.002), .0014, .004)
    cuff = cyl(.047, .012, .005).move(0, -.556, 0)
    lampw = box(.003, .004, .012, .001).move(.0785, -.425, -.002)
    fore = [(PLATE, arm(cop | gaunt)), (RUBBER, arm(wrist | cuff)), (LAMP, arm(lampw))]
    palm = box(.023, .044, .041, .014).move(.002, -.620, -.002)
    fingers = []
    for i in range(4):
        z = .031 - i * .0205; k = 1 - .07 * abs(i - 1.6)
        fingers.append(tube([(.004, -.655, z), (-.006, -.655 - .040 * k, z), (-.034, -.668 - .040 * k, z), (-.050, -.640 - .040 * k, z * .95)], .0112))
    thumb = tube([(-.004, -.594, -.034), (-.028, -.622, -.050), (-.050, -.650, -.044)], .0125)
    knuck = box(.008, .017, .040, .005).move(.024, -.645, -.001).groove(plane((0, 0, 1), -.0095).repeat(2, .0205, -2, 2), .0015, .006) | box(.008, .024, .034, .005).move(.025, -.602, 0)
    hand = [(RUBBER, arm(union([palm, thumb] + fingers, .008))), (PLATE, arm(knuck))]
    # leg
    th = capsule((0, -.05, 0), (.006, -.40, -.004), .094, .073)
    cuis = th.grow(.012).shell(.007).meet(above(-.350), .008).meet(prism([(-.2, -.075), (-.02, -.055), (.075, -.120), (.075, -.6), (-.2, -.6)], .3, 0, 'x'), .008).meet(plane((-1, 0, .9), .040), .008)
    cuis = cuis.groove(plane((1, 0, -.25), .030), .002, .007).groove(plane((0, 1, .2), -.270), .002, .007)
    holster = (box(.018, .074, .044, .008).move(.122, -.215, .004)).groove(plane((0, 1, 0), -.185), .002, .006) | box(.006, .012, .056, .003).move(.110, -.170, 0)
    tasset = box(.012, .078, .078, .010).rz(7).move(.112, -.052, -.004).groove(plane((0, 1, 0), -.075), .002, .006)
    thigh = [(PLATE, leg(cuis | tasset)), (RUBBER, leg(holster))]
    knee = ellipsoid(.060, .078, .052).move(.008, -.438, -.046).meet(plane((0, 0, 1), -.030), .010)
    knee = knee.blend(prism([(-.112, -.420), (-.102, -.372), (-.050, -.372), (-.050, -.505), (-.098, -.500)], .017, .006, 'x').move(.008, 0, 0), .016)
    greave = cyl(.050, .152, .012, r2=.066).move(.010, -.655, .002).blend(prism([(-.045, -.505), (-.086, -.540), (-.070, -.790), (-.040, -.800), (.0, -.8), (.0, -.505)], .020, .008, 'x').move(.010, 0, 0), .028)
    greave = greave.groove(plane((0, 1, 0), -.565), .002, .008).groove(plane((0, 0, 1), .020), .0022, .010).groove(plane((0, 1, -.3), -.705), .002, .008) - cyl(.045, .4).move(.010, -.655, .004)
    calf = box(.026, .050, .012, .006).move(.010, -.600, .068).groove(plane((0, 1, 0), -.6).repeat(1, .022, -2, 2), .0018, .006)
    shin = [(PLATE, leg(knee | greave)), (METAL, leg(calf))]
    boot = prism([(.080, -.966), (.090, -.905), (.066, -.800), (-.060, -.800), (-.080, -.868), (-.150, -.898), (-.200, -.928), (-.206, -.966)], .056, .020, 'x').move(.014, 0, 0)
    boot = boot.meet(prism([(-.040, .10), (.040, .10), (.050, .02), (.056, -.10), (.046, -.185), (.012, -.215), (-.032, -.205), (-.050, -.12), (-.046, .02)], 1, .006, 'y').move(.014, 0, 0), .014)
    sole = prism([(-.046, .098), (.046, .098), (.056, .02), (.061, -.10), (.050, -.192), (.012, -.222), (-.036, -.210), (-.055, -.12), (-.052, .02)], .016, .004, 'y').move(.014, -.950, 0)
    sole = sole - (box(.1, .008, .0055).move(0, -.968, 0).repeat(2, .024, -9, 4) & Sdf(lambda p: (.012 - np.abs(p[..., 0] - .014)).astype(F)))
    toecap = boot.grow(.006).meet(plane((0, 0, 1), -.128), .006).meet(above(-.945), .004)
    ank = cyl(.062, .016, .006).move(.012, -.812, .006)
    foot = [(RUBBER, leg(boot | sole)), (PLATE, leg(toecap | (box(.030, .034, .010, .005).rx(-62).move(.014, -.866, -.092)))), (METAL, leg(ank))]
    bx = lambda f, a, b: (f(np.array(a)), f(np.array(b)))

    def arm_box(y0, y1, r):
        c = np.array([on_arm(-y0), on_arm(-y1)]); return c.min(0) - r, c.max(0) + r

    def leg_box(y0, y1, r):
        return HIP + [-r, y1, -r], HIP + [r, y0, r]
    out = [('armR', arm_up, *arm_box(0.02, -.24, .14), .005, 2300), ('foreR', fore, *arm_box(-.26, -.56, .10), .0048, 1700), ('handR', hand, *arm_box(-.57, -.70, .085), .0042, 1500),
           ('thighR', thigh, *leg_box(.06, -.40, .155), .0055, 1500), ('shinR', shin, *leg_box(-.355, -.815, .13), .0052, 1900),
           ('footR', foot, HIP + [-.07, -.985, -.245], HIP + [.10, -.78, .115], .0048, 1700)]
    return out


# ------------------------------------------------------------------ pressure suit
SEG = [('pelvis', (0, 1.06, .0), (0, .97, .0), .13), ('spine', (0, 1.10, .01), (0, 1.27, .01), .13), ('chest', (0, 1.33, .01), (0, 1.50, .01), .15), ('neck', (0, 1.55, .02), (0, 1.64, .01), .06)]


def suit():
    leg_s = union([capsule(HIP + [0, .0, 0], JOINT['shinR'], .094, .070), capsule(JOINT['shinR'], JOINT['footR'] + [0, .03, 0], .068, .050), ellipsoid(.062, .090, .064).move(*(JOINT['shinR'] + [0, -.125, .022]))], .03)
    arm_s = union([capsule(JOINT['armR'], JOINT['foreR'], .060, .048), capsule(JOINT['foreR'], JOINT['handR'], .047, .036), sphere(.068).move(*JOINT['armR'])], .025)
    body = union([ellipsoid(.150, .125, .118).move(0, .995, .004), ellipsoid(.142, .150, .108).move(0, 1.150, .006), ellipsoid(.185, .190, .128).move(0, 1.375, .008), capsule((0, 1.50, .015), (0, 1.65, .008), .066, .062)], .05)
    s = union([body, leg_s.mirror(), arm_s.mirror()], .045)

    def folds(p):
        k = np.zeros(p.shape[:-1], F); q = p.copy(); q[..., 0] = np.abs(q[..., 0])
        for j, amp in (('shinR', 1.0), ('foreR', .8), ('armR', .7), ('thighR', .8)):
            d = _len2(q - JOINT[j].astype(F)); k += amp * np.exp(-(d / .085) ** 2)
        w = np.sin(p[..., 1] * 150 + noise(p * 14) * 5.0)
        return (-(w * .0032 * k) - fbm(p * 22, 3) * .0030).astype(F)
    return s.displace(folds)


def _len2(p): return np.sqrt(np.einsum('...i,...i->...', p, p))


def suit_weights(p):
    n = len(p); w = np.zeros((n, len(BONES)), F); ix = {b: i for i, b in enumerate(BONES)}
    q = p.copy(); side = p[:, 0] < 0; q[:, 0] = np.abs(q[:, 0])

    def seg(a, b, r):
        a, b = np.array(a, F), np.array(b, F); ba = b - a; t = np.clip(((q - a) @ ba) / (ba @ ba), 0, 1); return _len2(q - a - t[:, None] * ba) - r
    ds = [(b, seg(a, c, r)) for b, a, c, r in SEG]
    ds += [('clavR', seg((.06, 1.50, .01), (.17, 1.515, .015), .05)), ('armR', seg(on_arm(.05), on_arm(.28), .055)), ('foreR', seg(on_arm(.32), on_arm(.55), .042)), ('handR', seg(on_arm(.59), on_arm(.66), .03)),
           ('thighR', seg(HIP + [0, -.06, 0], HIP + [.006, -.40, -.004], .080)), ('shinR', seg(HIP + [.008, -.47, 0], HIP + [.012, -.82, .015], .058)), ('footR', seg(HIP + [.013, -.88, .02], HIP + [.015, -.92, -.05], .045))]
    D = np.stack([d for _, d in ds], 1); s = np.exp(-(D - D.min(1, keepdims=True)) / .013); top = np.argsort(-s, 1)[:, :2]
    j = np.zeros((n, 4), np.uint8); wt = np.zeros((n, 4), F); names = [b for b, _ in ds]
    for k in range(2):
        nm = np.array([ix[b] for b in names])[top[:, k]]; nl = np.array([ix[b[:-1] + 'L'] if b.endswith('R') else ix[b] for b in names])[top[:, k]]
        j[:, k] = np.where(side, nl, nm); wt[:, k] = s[np.arange(n), top[:, k]]
    wt /= wt.sum(1, keepdims=True); return j, wt


# ------------------------------------------------------------------ carbine (origin at the pistol grip, muzzle -Z)
def gun():
    body = prism([(.300, .070), (.300, -.030), (.245, -.050), (.110, -.012), (-.050, -.012), (-.190, .004), (-.330, .010), (-.330, .072), (-.180, .092), (.060, .092), (.200, .082)], .026, .008, 'x')
    body = body.groove(plane((0, 0, 1), -.075), .002, .006).groove(plane((0, 1, .1), .045), .0018, .005).groove(plane((0, 0, 1), .165), .002, .006)
    shroud = box(.030, .030, .110, .010).move(0, .046, -.285) - box(1, .007, .016, .004).move(0, .050, -.285).repeat(2, .045, -7, -5)
    barrel = cyl(.0125, .110, .002, 'z').move(0, .046, -.460) | cyl(.0205, .040, .005, 'z').move(0, .046, -.555).groove(plane((0, 0, 1), -.555).repeat(2, .016, -37, -32), .003, .007)
    grip = prism([(-.022, .0), (.026, .0), (.050, -.105), (.004, -.112)], .017, .009, 'x')
    mag = prism([(-.150, .010), (-.068, .010), (-.052, -.125), (-.134, -.140)], .017, .007, 'x').groove(plane((0, 1, 0), -.06).repeat(1, .025, -2, 1), .0016, .004)
    fore = prism([(-.300, .020), (-.215, .020), (-.226, -.070), (-.262, -.075)], .016, .009, 'x')
    optic = box(.021, .026, .058, .008).move(0, .128, -.020) | cyl(.022, .022, .004, 'z').move(0, .130, -.088) | box(.010, .014, .050, .002).move(0, .096, -.02)
    guard = tube([(0, -.010, -.062), (0, -.042, -.050), (0, -.040, -.012)], .0042)
    butt = box(.024, .058, .012, .008).move(0, .022, .306)
    lensg = cyl(.017, .004, .001, 'z').move(0, .130, -.108)
    return [(GUN, body | shroud | barrel | mag | optic | guard), (RUBBER, grip | fore | butt), (GLASS, lensg)]


def main(out):
    lods = {0: 1.0, 1: .34, 2: .11}; made = {k: [] for k in lods}
    parts = helmet() + torso() + limbs(); sp = suit()
    every = [s for _, mats, *_ in parts for _, s in mats]; right = union([s for n, mats, *_ in limbs() for _, s in mats]).mirror()
    scene = union(every + [right, sp])
    g = gun(); gs = union([s for _, s in g])
    for name, mats, lo, hi, res, target in parts:
        f = union([s for _, s in mats]); v, t = grid_mesh(f, lo, hi, res)
        for l, k in lods.items():
            m = finish(f, v, t, max(60, target * k), res, scene=scene, ao_radius=.16, wear_h=.009, mats=mats)
            b = BONES.index(name); n = len(m['pos']); m['joints'] = np.zeros((n, 4), np.uint8); m['weights'] = np.zeros((n, 4), F); m['weights'][:, 0] = 1
            if name == 'footR':
                m['joints'][:, 0] = np.where(m['pos'][:, 2] < JOINT['toeR'][2], BONES.index('toeR'), b)
            else:
                m['joints'][:, 0] = b
            made[l].append(m)
            if name.endswith('R'):
                q = {a: c.copy() for a, c in m.items()}; q['pos'][:, 0] *= -1; q['nor'][:, 0] *= -1; q['tri'] = q['tri'][:, ::-1]
                q['joints'][:, 0] = np.where(q['joints'][:, 0] > 0, q['joints'][:, 0] + 4, 0); made[l].append(q)
        print(name, 'tris', [len(made[l][-1]['tri']) for l in lods], flush=True)
    v, t = grid_mesh(sp, (-.66, .06, -.16), (.66, 1.68, .17), .0075, lip=2.2)
    for l, k in lods.items():
        m = finish(sp, v, t, 6500 * k, .0075, scene=scene, ao_radius=.16, wear_h=.02, mats=[(SUIT, sp)]); m['joints'], m['weights'] = suit_weights(m['pos']); made[l].append(m)
    v, t = grid_mesh(gs, (-.05, -.16, -.62), (.05, .17, .33), .0042)
    for l, k in lods.items():
        m = finish(gs, v, t, 3000 * k, .0042, ao_radius=.08, wear_h=.008, mats=g); n = len(m['pos'])
        m['joints'] = np.zeros((n, 4), np.uint8); m['joints'][:, 0] = BONES.index('gun'); m['weights'] = np.zeros((n, 4), F); m['weights'][:, 0] = 1; made[l].append(m)
    meshes = {f'lod{l}': merge(ms) for l, ms in made.items()}
    for n, m in meshes.items():
        print(n, 'verts', len(m['pos']), 'tris', len(m['tri']))
    write_glb(out, meshes, dict(bones=BONES, parents=PARENT, joints=[[round(float(c), 5) for c in JOINT[b]] for b in BONES]))


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'preview':
        every = union([s for _, mats, *_ in helmet() + torso() for _, s in mats] + [union([s for _, mats, *_ in limbs() for _, s in mats]).mirror(), suit()])
        for a in sys.argv[2:]:
            preview(every, (0, .98, 0), (1.5, 2.02), yaw=float(a), w=92)
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else 'public/assets/models/soldier.glb')
