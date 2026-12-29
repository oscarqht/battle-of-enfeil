import type { MatDef } from './surface';

const glass: MatDef = { layer: 6, tile: 0.8, color: [0.006, 0.007, 0.009], keep: 0, rough: 0.05, metal: 0, bump: 0.1, film: 1 };

/** Index = material id baked into the models. */
export const SOLDIER: (MatDef | null)[] = [
  null,
  { layer: 6, tile: 0.55, color: [0.05, 0.054, 0.062], keep: 0.08, rough: 0.52, metal: 0.3, wear: 0.75, bump: 1.6, film: 0.9 },
  { layer: 7, tile: 0.16, color: [0.034, 0.035, 0.04], keep: 0.1, rough: 0.95, metal: 0, bump: 0.9, film: 0.3 },
  { layer: 7, tile: 0.4, color: [0.021, 0.021, 0.023], keep: 0.1, rough: 0.8, metal: 0, bump: 0.5, film: 0.6 },
  glass,
  { layer: 6, tile: 0.4, color: [0.2, 0.197, 0.19], keep: 0.1, rough: 0.42, metal: 0.92, wear: 0.4, bump: 1, film: 0.7 },
  { layer: 6, tile: 1, color: [0.1, 0.1, 0.1], keep: 0, rough: 0.4, metal: 0, emi: [2.3, 0.95, 0.22] },
  { layer: 6, tile: 0.5, color: [0.03, 0.031, 0.034], keep: 0.05, rough: 0.46, metal: 0.6, wear: 0.8, bump: 1, film: 0.8 },
];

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
