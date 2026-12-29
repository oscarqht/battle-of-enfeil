/** Battlefield plan. The player advances towards -Z; the weapon hovers over WEAPON_Z. */
export const WEAPON_Z = -345;
/** Height of the weapon's main port; every line of sight is judged from here. */
export const EYE_Y = 40;
/** Grow the stone about the main gun's height so the trench and existing cover still work. */
export const STONE_SCALE = 1.6;
export const STONE_OFFSET = EYE_Y * (1 - STONE_SCALE);
export const STONE = { y: 100 * STONE_SCALE + STONE_OFFSET, a: 28.5 * STONE_SCALE, c: 82 * STONE_SCALE, taper: 0.575 };
/** Preserve the ground crossing while stretching the field around the larger hull. */
const foot = 51.3 * (1 - (90 / 147.6) ** 2) ** STONE.taper;
const a = STONE.a * 1.5, c = STONE.c * 1.5;
export const SHELL = { y: c * Math.sqrt(1 - (foot / a) ** (1 / STONE.taper)), a, c, taper: STONE.taper };
/** Half width of the shield at a height. */
export const shellRadius = (y: number) => SHELL.a * Math.max(0, 1 - ((y - SHELL.y) / SHELL.c) ** 2) ** SHELL.taper;
/** Ground radius of the shield. */
export const SHIELD_GROUND = shellRadius(0);
export const SHIELD_Z = WEAPON_Z + SHIELD_GROUND;
export const LANDING = { x: 0, z: 14 };
/** Troop bay of a landing craft in craft space: centre and half size, a hand's breadth into the walls. */
export const BAY = { x: 0, y: 2.45, z: -1.75, hx: 1.97, hy: 1.46, hz: 5.9 };
export const RIDGE_Z = -121;
/** The farthest inland a craft comes down, clear of the shield. */
export const INLAND = SHIELD_Z + 45;
export const BREAKER = { x: 10, z: -140, yaw: 0.05, scale: 0.78 };
/** Both the projected targeting rings and the counterstrike use these distances, in metres. */
export const RETALIATION = { lethal: 5.2, reach: 11 };
export const SLED_START = { x: -2.5, z: -147 };

export type CoverKind =
  | 'rockA'
  | 'rockB'
  | 'rockC'
  | 'rockD'
  | 'rockE'
  | 'wreckRear'
  | 'wreckNose'
  | 'wreckWall'
  | 'wreckChunk'
  | 'wreckRoof'
  | 'barricade'
  | 'crate';
export interface Placement {
  kind: CoverKind;
  x: number;
  z: number;
  yaw: number;
  scale?: number;
  sink?: number;
  burn?: number;
}

/** Hand-placed cover on the critical path, in the order the player meets it. */
export const PATH_COVER: Placement[] = [
  { kind: 'rockA', x: -3.6, z: -17, yaw: 0.15 },
  { kind: 'barricade', x: 4.6, z: -20, yaw: 0.1, scale: 1.3 },
  { kind: 'wreckWall', x: 5.4, z: -34, yaw: 0.08, burn: 0.8 },
  { kind: 'rockB', x: -6.2, z: -50, yaw: 1.2 },
  { kind: 'barricade', x: 0.4, z: -53, yaw: -0.12, scale: 1.3 },
  { kind: 'wreckRear', x: 6.4, z: -69, yaw: 0.35, burn: 0.9 },
  { kind: 'rockC', x: -4.6, z: -86, yaw: -0.1 },
  { kind: 'barricade', x: 3.6, z: -88, yaw: 0.05, scale: 1.3 },
  { kind: 'rockE', x: 1.5, z: -104, yaw: 0.2 },
  { kind: 'wreckNose', x: -11.5, z: -150, yaw: 0.6, burn: 0.7 },
  { kind: 'crate', ...BREAKER },
  { kind: 'crate', x: 14.4, z: -136.4, yaw: 0.5 },
  { kind: 'rockA', x: 3.8, z: -165, yaw: -0.2, scale: 1.3 },
  { kind: 'wreckChunk', x: -4.2, z: -183, yaw: 0.9, scale: 1.25, burn: 0.8 },
  { kind: 'barricade', x: -0.7, z: -186, yaw: 0, scale: 1.5 },
  { kind: 'rockB', x: 5.0, z: -204, yaw: 0.4, scale: 1.12 },
  { kind: 'wreckRoof', x: -4.0, z: -223, yaw: 0.2, burn: 0.85 },
  { kind: 'rockD', x: 5.4, z: -241, yaw: 0.7, scale: 2.1 },
  { kind: 'rockC', x: -5.2, z: -256, yaw: 0.12, scale: 1.55 },
  { kind: 'wreckWall', x: 5.8, z: -273, yaw: -0.1, burn: 0.9 },
  { kind: 'wreckNose', x: -7.4, z: -289, yaw: 0.5, burn: 0.8 },
  { kind: 'rockB', x: 5.4, z: -299, yaw: 2.1, scale: 1.25 },
];

/** Deterministic dressing outside the path, dense above the landing strip and thinning towards the shield. */
export function dressing(): Placement[] {
  const out: Placement[] = [];
  let s = 90210;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const kinds: CoverKind[] = [
    'rockA',
    'rockB',
    'rockC',
    'rockD',
    'rockD',
    'rockE',
    'wreckChunk',
    'wreckWall',
    'wreckRoof',
    'wreckRear',
    'wreckNose',
    'barricade',
    'barricade',
    'crate',
  ];
  for (let i = 0; i < 460 && out.length < 134; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const x = side * (13 + Math.pow(r(), 1.35) * 105);
    const z = out.length < 118 ? -2 - r() * 256 : -258 - r() * 62;
    const kind = kinds[(r() * kinds.length) | 0];
    const big = kind.startsWith('wreck') || kind === 'rockE';
    if (Math.abs(x) < 17 && (big || (z > -152 && z < -126))) continue;
    if (Math.hypot(x, z - WEAPON_Z) < SHIELD_GROUND + 8) continue;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < (big ? 13 : 8))) continue;
    out.push({
      kind,
      x,
      z,
      yaw: r() * 6.28,
      scale: kind.startsWith('rock') ? 0.75 + r() * 0.8 : kind === 'barricade' ? 1.3 : 1,
      burn: kind.startsWith('wreck') ? 0.55 + r() * 0.45 : 0,
    });
  }
  return out;
}
