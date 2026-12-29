"""Original sealed-armour infantry figure, shared by every soldier including the player.

Bind pose is an A-pose facing -Z, 1.93 m tall. Hard plates follow one bone each; the pressure suit is skinned.
"""
import sys
import numpy as np
from sdf import *

PLATE, SUIT, RUBBER, GLASS, METAL, LAMP, GUN, RIB = range(1, 9)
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


def flutes(s, pitch, tilt=0, depth=.0035):
    """Corrugations moulded into the flexible panels, wrapping round both sides."""
    def wave(p):
        return (-depth * np.cos((2 * np.pi / pitch) * (p[..., 1] + tilt * np.abs(p[..., 0])))).astype(F)
    return s.displace(wave)


def helmet():
    # A single smoked wraparound lens recessed between the peaked brow and the louvred breathing mask.
    y = 1.758
    dome = ellipsoid(.122, .151, .148).move(0, .003, .004)
    liner = dome.blend(ellipsoid(.103, .100, .125).move(0, -.071, -.019), .036)
    brow = prism([(-.19, .037), (-.120, .044), (-.052, .044), (.008, .008), (.075, -.045),
                  (.17, -.078), (.18, .20), (-.19, .20)], .18, .008)
    cap = dome.grow(.009).meet(brow, .007)
    cap = cap.groove(plane((1, 0, .20), .054).mirror(), .0026, .008)
    lip = (ellipsoid(.129, .094, .164).move(0, .003, -.007) & brow & below(.059))
    band = prism([(-.017, .064), (.142, .064), (.142, .004), (.073, -.050), (.023, -.030), (-.017, -.012)],
                 .105, .006, 'z').move(0, 0, -.13).mirror()
    # Keep optical glass a separate surface. Decimating across the material boundary
    # otherwise leaves dark triangles along the brow, especially at squad distances.
    lens = ellipsoid(.131, .118, .164).move(0, .001, -.003).meet(band & below(.041), .003)
    gasket = lens.grow(.0035) & ellipsoid(.129, .12, .165).move(0, .001, -.001)
    jaw = prism([(-.171, -.058), (-.157, -.010), (-.055, -.043), (.042, .004),
                 (.076, -.073), (-.050, -.154), (-.131, -.144)], .11, .013)
    jaw = jaw.meet(plane((1, 0, -.56), .124).mirror(), .009).meet(plane((1, -.4, 0), .122).mirror(), .008)
    grille = box(.025, .0045, .026, .003).repeat(1, .016, -1, 1).rz(29).ry(-29).move(.056, -.085, -.145).mirror()
    keel = prism([(-.174, -.057), (-.158, -.012), (-.133, -.036), (-.124, -.145), (-.149, -.132)], .012, .006)
    ear = (cyl(.046, .012, .005, 'x') | cyl(.033, .016, .003, 'x')).move(.121, -.004, .012).mirror()
    nape = flutes(ellipsoid(.112, .086, .131).move(0, -.061, .009), .016, -.18)
    rail = box(.044, .016, .009, .006).rx(-15).move(0, -.028, .148)
    light = box(.029, .0035, .005, .002).move(0, -.028, .157)
    parts = [(PLATE, cap | lip | ear), (RUBBER, liner | rail | gasket),
             (RIB, nape & plane((0, 0, -1), -.049))]
    # Keep the cheek edges independent from the rubber lining when simplifying the mesh.
    mask = [(PLATE, jaw - grille), (METAL, keel)]
    seal = flutes(cyl(.089, .055, .010), .014).move(0, 1.626, .008)
    return [('head', [(m, s.move(0, y, 0)) for m, s in parts], (-.16, 1.575, -.20), (.16, 1.94, .19), .0036, 3940),
            ('head', [(m, s.move(0, y, 0)) for m, s in mask], (-.125, 1.58, -.20), (.125, 1.79, .09), .0028, 1820),
            ('head', [(GLASS, lens.move(0, y, 0))], (-.15, 1.69, -.19), (.15, 1.82, 0), .0035, 860),
            # Small ID lights must survive decimation. Merge them back into the same skinned draw.
            ('head', [(LAMP, light.move(0, y, 0))], (-.04, 1.72, .14), (.04, 1.74, .17), .0015, 94),
            ('neck', [(RUBBER, seal)], (-.12, 1.55, -.11), (.12, 1.70, .13), .0045, 650)]


def torso():
    # Front and rear share a close-fitting cuirass. The ribs show through the two arched openings.
    shell = ellipsoid(.217, .273, .164).move(0, 1.38, .003)
    sides = plane((1, -.18, 0), .190).move(0, 1.36, 0).mirror()
    cut = capsule((.232, 1.38, .015), (.225, 1.61, .015), .068).mirror()
    vest = shell.meet(sides, .024).carve(cut, .014) & above(1.227) & below(1.552)
    ribs = flutes(vest, .020, .24, .006)
    port = ellipsoid(.075, .112, .26).rz(24).move(.112, 1.367, 0).mirror() & above(1.325)
    yoke = vest.grow(.013).carve(port, .008)
    yoke = yoke.groove(plane((1, 0, 0), .029).mirror(), .0028, .008)
    yoke = yoke.groove(plane((.30, 1, 0), 1.531).mirror(), .0028, .009)
    yoke = yoke.groove(plane((-.22, 1, 0), 1.428).mirror() & plane((1, 0, 0), .026).mirror(), .003, .009)
    edge = prism([(0, 1.191), (.060, 1.211), (.173, 1.245), (.21, 1.331),
                  (.145, 1.366), (.054, 1.322), (0, 1.317)], .2, .008, 'z').mirror()
    wrap = shell.grow(.020).meet(edge, .008)
    vents = box(.036, .004, .25, .003).repeat(1, .016, -1, 1).rz(29).move(.116, 1.287, 0).mirror()
    wrap = wrap - vents
    guard = prism([(-.050, 1.326), (.050, 1.326), (.039, 1.206), (0, 1.185), (-.039, 1.206)], .18, .012, 'z')
    guard = shell.grow(.031).meet(guard, .012).groove(plane((0, 1, 0)).repeat(1, .026, -1, 1).move(0, 1.26, 0), .003, .007)
    collar = lathe([(.088, 1.530), (.127, 1.517), (.151, 1.564), (.133, 1.603), (.117, 1.603), (.099, 1.561)]).move(0, 0, .010)
    collar = collar.displace(lambda p: (np.maximum(-p[..., 2] - .02, 0) * .32).astype(F))
    # Flush, overlapping vertebrae and a recessed identification strip between the shoulder blades.
    spine = box(.022, .012, .014, .005).repeat(1, .032, -2, 2).move(0, 1.404, .175) & shell.grow(.024)
    bezel = box(.046, .023, .015, .007).rx(15).move(0, 1.492, .161)
    lamps = box(.013, .005, .005, .002).rx(15).move(.018, 1.491, .176).mirror()
    chest = [(PLATE, yoke | wrap | guard | collar), (RIB, ribs), (METAL, spine), (RUBBER, bezel)]
    waist = ellipsoid(.165, .201, .132).move(0, 1.153, .006)
    panel = prism([(-.004, 1.064), (.085, 1.098), (.119, 1.205), (.05, 1.193),
                   (-.004, 1.18)], .19, .006, 'z').mirror()
    gut = waist.meet(panel, .009).groove(plane((0, 1, 0), 1.13), .003, .010)
    waist_rib = flutes(waist.grow(-.010) & above(1.045) & below(1.24), .019, -.29)
    belt = (cyl(.182, .023, .008) & box(.20, .1, .135, .02)).move(0, 1.016, 0)
    buckle = box(.037, .019, .014, .005).move(0, 1.018, -.141)
    lateral = box(.024, .037, .058, .012).ry(-18).move(.174, .994, -.024).mirror()
    fauld = prism([(-.07, 1.00), (.07, 1.00), (.058, .929), (0, .884), (-.058, .929)],
                  .024, .009, 'z').move(0, 0, -.106)
    return [('chest', chest, (-.24, 1.16, -.22), (.24, 1.63, .22), .0045, 9000),
            ('chest', [(LAMP, lamps)], (-.04, 1.478, .165), (.04, 1.508, .19), .0015, 136),
            ('spine', [(PLATE, gut), (RIB, waist_rib)], (-.20, 1.02, -.16), (.20, 1.26, .16), .005, 1500),
            ('pelvis', [(PLATE, fauld | lateral), (RUBBER, belt), (METAL, buckle)], (-.22, .87, -.18), (.22, 1.06, .16), .0055, 1300)]


# ------------------------------------------------------------------ limbs (right side; mirrored for the left)
def limbs():
    cap = ellipsoid(.092, .115, .099).move(.008, -.013, 0)
    paul = cap.meet(plane((-.42, -1, 0), .042), .009).meet(plane((-1, 0, 0), .033), .009)
    paul = paul.meet(plane((1, .22, .13), .087), .008)
    paul = paul.groove(plane((0, 0, 1), .057).mirror(2), .0024, .008)
    paul = paul.groove(plane((-.42, -1, 0), .021), .003, .008)
    fluted = flutes(capsule((.013, -.07, 0), (.008, -.226, 0), .068, .052), .018, .16)
    upper = box(.015, .059, .041, .014).move(.061, -.196, 0)
    upper = upper.groove(plane((0, 1, .46), -.205), .003, .009)
    arm_up = [(PLATE, arm(paul | upper)), (RIB, arm(fluted & below(-.05)))]
    cop = ellipsoid(.052, .062, .056).move(.006, -.300, .022).meet(plane((0, 0, -1), .004), .008).groove(torus(.036, .002, 'z').move(.006, -.3, .06), .0015, .004)
    gaunt = cyl(.048, .100, .010, r2=.062).move(0, -.448, 0).blend(box(.020, .085, .046, .010).move(.036, -.445, 0), .012)
    gaunt = gaunt.groove(plane((0, 1, 0), -.385), .0018, .007).groove(plane((0, 1, 0), -.515), .0018, .007) - cyl(.040, .3)
    wrist = (box(.012, .046, .030, .005).move(.066, -.452, -.002)).groove(box(1, .034, .019).move(0, -.452, -.002), .0014, .004)
    cuff = cyl(.047, .012, .005).move(0, -.556, 0)
    lampw = box(.003, .004, .012, .001).move(.0785, -.425, -.002)
    fore = [(PLATE, arm(cop | gaunt)), (RUBBER, arm(wrist | cuff))]
    led = on_arm(.425) + np.array([ca * .0785, sa * .0785, -.002])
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
    arch = plane((.58, -1, 0), .144)
    flex = flutes(th.grow(.009), .019, -.58, .0045) & arch & below(.012)
    cuis = th.grow(.012).meet(above(-.365), .010).meet(plane((-.58, 1, 0), -.149), .009).meet(plane((-1, 0, .72), .028), .010)
    cuis = cuis.groove(plane((1, 0, -.22), .041), .003, .012).groove(plane((0, 1, .2), -.290), .003, .011)
    tasset = ellipsoid(.023, .085, .074).move(.092, -.170, .001)
    tasset = tasset.groove(plane((0, 1, .23), -.167).repeat(1, .019, -1, 1), .003, .008)
    thigh = [(PLATE, leg(cuis | tasset)), (RIB, leg(flex))]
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

    def arm_box(y0, y1, r):
        c = np.array([on_arm(-y0), on_arm(-y1)]); return c.min(0) - r, c.max(0) + r

    def leg_box(y0, y1, r):
        return HIP + [-r, y1, -r], HIP + [r, y0, r]
    out = [('armR', arm_up, *arm_box(0.02, -.24, .14), .005, 2300),
           ('foreR', fore, *arm_box(-.26, -.56, .10), .0048, 1700),
           ('foreR', [(LAMP, arm(lampw))], led - .018, led + .018, .0012, 70),
           ('handR', hand, *arm_box(-.57, -.70, .085), .0042, 1500),
           ('thighR', thigh, *leg_box(.06, -.40, .155), .0048, 2300), ('shinR', shin, *leg_box(-.355, -.815, .13), .0052, 1900),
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
