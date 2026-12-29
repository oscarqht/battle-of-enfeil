import type { MatDef } from './surface';

const glass: MatDef = { layer: 6, tile: 0.8, color: [0.006, 0.007, 0.009], keep: 0, rough: 0.05, metal: 0, bump: 0.1, film: 1 };

/** Index = material id baked into the models. */
const squad = [
  null,
  { layer: 6, tile: 0.52, color: [0.32, 0.232, 0.139], keep: 0.14, rough: 0.62, metal: 0.22, wear: 0.67, bump: 1, film: 0.66 },
  { layer: 7, tile: 0.16, color: [0.141, 0.101, 0.068], keep: 0.08, rough: 0.91, metal: 0, bump: 1.1, film: 0.3 },
  { layer: 7, tile: 0.35, color: [0.043, 0.033, 0.025], keep: 0.08, rough: 0.76, metal: 0, bump: 0.7, film: 0.45 },
  { ...glass, color: [0.025, 0.014, 0.006], metal: 0.54, rough: 0.12 },
  { layer: 6, tile: 0.4, color: [0.2, 0.197, 0.19], keep: 0.1, rough: 0.42, metal: 0.92, wear: 0.4, bump: 1, film: 0.7 },
  { layer: 6, tile: 1, color: [0.1, 0.1, 0.1], keep: 0, rough: 0.4, metal: 0, emi: [2.3, 0.95, 0.22] },
  { layer: 6, tile: 0.5, color: [0.03, 0.031, 0.034], keep: 0.05, rough: 0.46, metal: 0.6, wear: 0.8, bump: 1, film: 0.8 },
  { layer: 7, tile: 0.21, color: [0.112, 0.077, 0.048], keep: 0.1, rough: 0.68, metal: 0.16, bump: 0.66, film: 0.52 },
] satisfies [null, ...MatDef[]];

/** Same mesh and rifle. Keep the plates satin black, with darker fabric and rubber between them. */
const [, plate, suit, rubber, visor, metal, lamp, rifle, ribs] = squad;
const player: typeof squad = [
  null,
  { ...plate, color: [0.046, 0.049, 0.055], keep: 0, rough: 0.47, wear: 0.23 },
  { ...suit, color: [0.015, 0.016, 0.019], keep: 0 },
  { ...rubber, color: [0.009, 0.01, 0.012], keep: 0 },
  { ...visor, color: [0.005, 0.007, 0.01] },
  { ...metal, color: [0.061, 0.065, 0.073], keep: 0, wear: 0.24 },
  { ...lamp, emi: [0.2, 2.4, 3.4] },
  rifle,
  { ...ribs, color: [0.022, 0.024, 0.029], keep: 0, rough: 0.52, film: 0.62 },
];

export const SOLDIER = [...squad, ...player];

export const SHIP: (MatDef | null)[] = [
  null,
  {
    layer: 6,
    tile: 5.5,
    color: [0.05, 0.051, 0.055],
    keep: 0,
    rough: 0.74,
    metal: 0.1,
    wear: 0.1,
    bump: 0.18,
    film: 0.1,
    calm: 0.75,
    spec: 0.3,
  },
  { layer: 6, tile: 1.3, color: [0.06, 0.062, 0.067], keep: 0.15, rough: 0.6, metal: 0.45, wear: 0.7, bump: 1.4, film: 0.25 },
  { layer: 3, tile: 0.9, color: [0.03, 0.028, 0.027], keep: 0.1, rough: 0.9, metal: 0, wear: 0.15, bump: 0.8, film: 0.7 },
  glass,
  { layer: 6, tile: 0.7, color: [0.17, 0.168, 0.165], keep: 0.1, rough: 0.45, metal: 0.9, wear: 0.5, bump: 1, film: 0.8 },
  { layer: 6, tile: 1, color: [0.1, 0.1, 0.1], keep: 0, rough: 0.4, metal: 0, emi: [3.2, 0.36, 0.16] },
  { layer: 6, tile: 1, color: [0.05, 0.05, 0.05], keep: 0, rough: 0.6, metal: 0, emi: [5.0, 1.7, 0.5] },
];

/** 1 weathered stone, 2 raw stone inside a break, 3 glow deep in the vents. */
export const WEAPON: (MatDef | null)[] = [
  null,
  {
    layer: 4,
    tile: 10,
    color: [0.046, 0.045, 0.05],
    keep: 0.3,
    rough: 0.9,
    metal: 0,
    wear: 0,
    bump: 1.15,
    film: 0.12,
    calm: 0.25,
    spec: 0.5,
  },
  { layer: 4, tile: 7, color: [0.03, 0.028, 0.03], keep: 0.2, rough: 0.92, metal: 0, wear: 0, bump: 1.6, film: 0, emi: [0.5, 0.09, 0.014] },
  { layer: 3, tile: 6, color: [0.03, 0.02, 0.015], keep: 0, rough: 0.7, metal: 0, emi: [2.6, 0.5, 0.075], bump: 0.6, film: 0 },
];

export const BREAKER_METAL: (MatDef | null)[] = [
  null,
  { layer: 6, tile: 0.43, color: [0.105, 0.097, 0.087], keep: 0.25, rough: 0.48, metal: 0.66, wear: 1, bump: 1.3, film: 0.65 },
  { layer: 6, tile: 0.32, color: [0.036, 0.039, 0.042], keep: 0.1, rough: 0.53, metal: 0.55, wear: 0.78, film: 0.62 },
  { layer: 7, tile: 0.17, color: [0.028, 0.023, 0.018], keep: 0.1, rough: 0.78, metal: 0, bump: 1, film: 0.4 },
  { ...glass, emi: [0.012, 0.09, 0.12] },
  { layer: 6, tile: 0.33, color: [0.34, 0.3, 0.25], keep: 0.2, rough: 0.33, metal: 0.92, wear: 1, film: 0.65 },
  { layer: 6, tile: 1, color: [0.1, 0.1, 0.1], keep: 0, rough: 0.4, metal: 0, emi: [0.12, 1.4, 2.1] },
  { layer: 6, tile: 1, color: [0.04, 0.06, 0.08], keep: 0, rough: 0.3, metal: 0.2, emi: [0.03, 0.22, 0.42] },
  { layer: 5, tile: 0.49, color: [0.47, 0.358, 0.221], keep: 0.14, rough: 0.57, metal: 0.41, wear: 1, bump: 1, film: 0.7 },
];

export const PROPS: (MatDef | null)[] = [
  null,
  { layer: 5, tile: 1.15, color: [0.082, 0.085, 0.082], keep: 0.15, rough: 0.6, metal: 0.35, wear: 0.8, bump: 0.8, film: 0.9 },
  { layer: 6, tile: 0.6, color: [0.034, 0.035, 0.037], keep: 0.1, rough: 0.6, metal: 0.5, wear: 0.5, bump: 1, film: 0.6 },
  { layer: 7, tile: 0.4, color: [0.02, 0.02, 0.022], keep: 0.1, rough: 0.85, metal: 0, bump: 0.6, film: 0.6 },
  glass,
  { layer: 6, tile: 0.6, color: [0.165, 0.162, 0.155], keep: 0.1, rough: 0.45, metal: 0.9, wear: 0.6, bump: 1.2, film: 0.8 },
  { layer: 6, tile: 1, color: [0.1, 0.1, 0.1], keep: 0, rough: 0.4, metal: 0, emi: [3.0, 1.15, 0.2] },
  { layer: 3, tile: 0.8, color: [0.03, 0.02, 0.01], keep: 0, rough: 0.6, metal: 0, emi: [3.4, 0.95, 0.14] },
  { layer: 4, tile: 3.4, color: [0.05, 0.057, 0.07], keep: 0.85, rough: 0.85, metal: 0, wear: 0, bump: 1.5, film: 0.85 },
];
