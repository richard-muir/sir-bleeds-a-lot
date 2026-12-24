import * as THREE from 'three';
import { TUNING } from '../../data/tuning';
import { GATES } from '../../sim/world';
import { BONE, CHAR, IRON, type Kit, LINEN, ROPE, STONE, STONE_DARK, V, WOOD, WOOD_DARK, WOOD_GREY } from './kit';
import type { FireSpec } from './weather';

// The square itself: everything within reach of the fight. The well, the cart and the gibbet stand
// where the simulation has its obstacles (`World.obstacles`); anything else inside the palisade is
// either low enough to step over or pressed up against the fence.

const R = TUNING.arenaRadius;
const FENCE = R + 0.55;
export const GATE_HALF = 0.125;
const nearGate = (a: number, half: number) => GATES.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < half);
/** The three fires on the ground inside the square. */
export const SQUARE_FIRES: [number, number][] = [[4.5, 7.5], [-11, -6], [10.5, 3.5]];

export function wheel(k: Kit, r: number, spokes = 10, broken = 0): void {
  const rim = new THREE.TorusGeometry(r, r * 0.085, 5, 20, Math.PI * 2 * (1 - broken));
  rim.scale(1, 1, 1.4);
  k.add('wood', rim, null, WOOD_DARK, { warp: 0.006 });
  for (let i = 0; i < spokes * (1 - broken); i++) { const a = (i / spokes) * Math.PI * 2 + 0.1; k.beam(V(Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1, 0), V(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97, 0), 0.05, 0.05, WOOD); }
  k.log(V(0, 0, -0.14), V(0, 0, 0.14), r * 0.17, r * 0.15, WOOD_DARK, 8);
}

export function barrel(k: Kit, x: number, z: number, h = 0.95, tint = WOOD): void {
  const r = h * 0.36, pts = [0, 0.18, 0.5, 0.82, 1].map((t) => new THREE.Vector2(r * (0.80 + 0.20 * Math.sin(t * Math.PI)), t * h));
  k.add('wood', new THREE.LatheGeometry([...pts, new THREE.Vector2(r * 0.74, h), new THREE.Vector2(r * 0.74, h - 0.05), new THREE.Vector2(0, h - 0.05)], 12), new THREE.Matrix4().makeTranslation(x, 0, z), tint);
  for (const t of [0.14, 0.34, 0.66, 0.86]) { const g = new THREE.CylinderGeometry(1, 1, 0.045, 12, 1, true); const rr = r * (0.80 + 0.20 * Math.sin(t * Math.PI)) + 0.012; g.scale(rr, 1, rr); k.add('plain', g, new THREE.Matrix4().makeTranslation(x, t * h, z), IRON); }
}

export function crate(k: Kit, x: number, z: number, s: number, yaw: number, y = 0): void {
  k.at(x, y, z, yaw, () => {
    for (let i = 0; i < 4; i++) { const h = (i + 0.5) * (s / 4); for (const e of [-1, 1]) { k.box('wood', s, s / 4 - 0.015, 0.03, 0, h, (e * s) / 2, WOOD); k.box('wood', 0.03, s / 4 - 0.015, s, (e * s) / 2, h, 0, WOOD); } }
    k.box('wood', s * 0.96, 0.03, s * 0.96, 0, s * 0.86, 0, WOOD_DARK);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('wood', 0.07, s + 0.02, 0.07, (a * s) / 2, s / 2, (b * s) / 2, WOOD_DARK);
  });
}

function sack(k: Kit, x: number, z: number, s: number): void {
  const g = new THREE.SphereGeometry(s, 9, 7); g.scale(1, 0.82, 0.85);
  k.add('plain', g, new THREE.Matrix4().makeTranslation(x, s * 0.7, z), LINEN, { warp: s * 0.09, smooth: false });
  k.log(V(x, s * 1.4, z), V(x + 0.03, s * 1.75, z), s * 0.22, s * 0.34, LINEN, 6, 'plain');
}

export function skull(k: Kit, x: number, y: number, z: number, yaw: number, s = 1): void {
  k.at(x, y, z, yaw, () => {
    const c = new THREE.SphereGeometry(0.105 * s, 9, 7); c.scale(0.86, 0.95, 1.08);
    k.add('plain', c, new THREE.Matrix4().makeTranslation(0, 0.13 * s, 0), BONE);
    k.box('plain', 0.11 * s, 0.09 * s, 0.09 * s, 0, 0.055 * s, 0.065 * s, BONE);
    for (const e of [-1, 1]) k.rock(e * 0.038 * s, 0.125 * s, 0.098 * s, 0.026 * s, 0x0a0806, 1, 'plain');
  });
}

/** A crow at rest. */
export function crow(k: Kit, x: number, y: number, z: number, yaw: number): void {
  k.at(x, y, z, yaw, () => {
    const b = new THREE.SphereGeometry(0.066, 7, 5); b.scale(0.8, 0.9, 1.9);
    k.add('plain', b, new THREE.Matrix4().makeRotationX(-0.45).setPosition(0, 0.13, 0), 0x101014);
    k.rock(0, 0.215, 0.095, 0.043, 0x101014, 1, 'plain'); k.log(V(0, 0.212, 0.12), V(0, 0.195, 0.195), 0.015, 0.002, 0x1c1a18, 4, 'plain');
    k.beam(V(0, 0.09, -0.1), V(0, 0.02, -0.29), 0.07, 0.02, 0x0d0d11, 'plain');
    for (const s of [-1, 1]) k.beam(V(s * 0.03, 0.07, 0), V(s * 0.03, 0, 0.02), 0.012, 0.012, 0x1c1a18, 'plain');
  });
}

/** Torn cloth hanging from a point, stirred by the wind. */
export function banner(k: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, tint: number): void {
  const g = new THREE.PlaneGeometry(w, h, 5, 8), p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i) / h; if (v > 0.99) p.setY(i, p.getY(i) + k.d.next() * h * 0.34); p.setZ(i, Math.sin(p.getX(i) * 9 / w) * 0.05 * (0.4 + v)); }
  g.translate(0, -h / 2, 0);
  k.at(x, y, z, yaw, () => k.add('foliage', g, null, tint, { sway: (q) => Math.pow(Math.max(0, -q.y / h), 1.5) * 0.28 }));
}

function palisade(k: Kit): void {
  const n = 262;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (nearGate(a, GATE_HALF)) continue;
    const r = FENCE + k.d.range(-0.02, 0.10), h = k.d.range(2.0, 2.75), w = k.d.range(0.12, 0.175), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (k.d.next() < 0.035) { k.log(V(x, 0, z), V(x * 1.01, k.d.range(0.5, 1.1), z * 1.01), w, w * 0.85, CHAR); continue; } // snapped off
    const lx = k.d.spread(0.09), lz = k.d.spread(0.09), tint = k.d.pick([WOOD, WOOD_DARK, WOOD_GREY, WOOD_DARK]);
    // Rough-hewn points: a trunk, then a cone cut with an axe.
    k.log(V(x, -0.1, z), V(x + lx, h, z + lz), w, w * 0.88, tint, 6);
    k.log(V(x + lx, h, z + lz), V(x + lx * 1.15, h + k.d.range(0.28, 0.45), z + lz * 1.15), w * 0.88, 0.015, 0xb09a78, 6);
  }
  // Rails lashed along the inside, in short lengths.
  for (const y of [0.85, 1.75]) for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2, b = ((i + 1.06) / 44) * Math.PI * 2, r = FENCE - 0.17;
    if (nearGate((a + b) / 2, GATE_HALF + 0.07) || (y > 1 && k.d.next() < 0.12)) continue;
    k.log(V(Math.sin(a) * r, y + k.d.spread(0.05), Math.cos(a) * r), V(Math.sin(b) * r, y + k.d.spread(0.05), Math.cos(b) * r), 0.055, 0.045, WOOD_DARK, 5);
    k.add('plain', new THREE.TorusGeometry(0.085, 0.022, 4, 7), new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * r, y, Math.cos(a) * r), ROPE);
  }
}

function gates(k: Kit, fires: FireSpec[]): void {
  GATES.forEach((g, i) => {
    k.at(Math.sin(g) * FENCE, 0, Math.cos(g) * FENCE, g + Math.PI, () => { // +z faces the square
      const w = Math.sin(GATE_HALF) * FENCE + 0.1;
      for (const s of [-1, 1]) {
        k.beam(V(s * w, -0.1, 0), V(s * w * 1.01, 4.1, 0), 0.36, 0.36, WOOD_DARK);
        k.beam(V(s * w, 0, -0.95), V(s * w, 2.3, -0.1), 0.16, 0.16, WOOD_DARK); // raking strut outside
        for (const y of [0.7, 2.5]) k.box('plain', 0.41, 0.09, 0.41, s * w, y, 0, IRON);
        k.beam(V(s * w, 3.0, 0), V(s * (w - 0.85), 3.8, 0), 0.15, 0.15, WOOD_DARK);
        for (let j = 0; j < 4; j++) k.rock(s * w + k.d.spread(0.3), 0.08, k.d.spread(0.3), k.d.range(0.14, 0.24), STONE_DARK);
        // Torch in an iron bracket.
        k.beam(V(s * w, 2.05, 0.18), V(s * w, 2.15, 0.44), 0.05, 0.05, IRON, 'plain'); k.log(V(s * w, 1.85, 0.42), V(s * w, 2.5, 0.5), 0.035, 0.06, CHAR, 6);
        const p = V(s * w, 2.5, 0.5).applyAxisAngle(V(0, 1, 0), g + Math.PI).add(V(Math.sin(g) * FENCE, 0, Math.cos(g) * FENCE));
        fires.push({ x: p.x, y: p.y, z: p.z, size: 0.42, lights: false, smoke: 0 });
        // One leaf of the gate, thrown open outwards.
        k.at(s * w, 0, -0.1, s * (i % 2 ? 1.95 : 1.7) + (s < 0 ? Math.PI : 0), () => {
          for (let p2 = 0; p2 < 6; p2++) if (k.d.next() > 0.1) k.box('wood', 0.28, k.d.range(2.4, 2.8), 0.06, 0.2 + p2 * 0.3, 1.4, 0, WOOD);
          for (const y of [0.6, 2.2]) k.box('wood', 1.9, 0.16, 0.07, 0.95, y, 0.07, WOOD_DARK);
          k.beam(V(0.1, 0.6, 0.08), V(1.85, 2.2, 0.08), 0.13, 0.06, WOOD_DARK);
        });
      }
      k.beam(V(-w - 0.5, 3.95, 0), V(w + 0.5, 3.88, 0), 0.32, 0.3, WOOD_DARK);
      k.beam(V(-w - 0.2, 4.3, 0), V(w + 0.2, 4.34, 0), 0.14, 0.14, WOOD);
      for (let j = 0; j < 5; j++) { const x = -w + 0.4 + (j * (w * 2 - 0.8)) / 4; k.log(V(x, 4.0, 0), V(x + k.d.spread(0.08), 5.0 + k.d.next() * 0.3, 0), 0.05, 0.012, WOOD_GREY, 5); if ((j + i) % 2 === 0) skull(k, x, 4.92, 0, k.d.spread(0.5), 1.15); }
      banner(k, -w + 0.75, 3.75, 0.2, 0, 0.8, 1.7, i % 2 ? 0x4a4238 : 0x3a3f4a); banner(k, w - 0.75, 3.75, 0.2, 0, 0.8, 1.45, i % 2 ? 0x3a3f4a : 0x4a4238);
      crow(k, w + 0.3, 4.12, 0, 0.6);
    });
  });
}

function well(k: Kit): void {
  // Four courses of laid stone, each block its own shape, and a worn rim.
  for (let c = 0; c < 4; c++) for (let i = 0; i < 15; i++) {
    const a = ((i + (c % 2) * 0.5) / 15) * Math.PI * 2, r = 1.06 - c * 0.012;
    k.at(Math.sin(a) * r, 0.1 + c * 0.2, Math.cos(a) * r, a, () => k.box('stone', 0.43, 0.195, k.d.range(0.24, 0.31), 0, 0, 0, k.d.pick([STONE, STONE_DARK, 0x8f8a7e]), undefined, 0.022));
  }
  for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; k.at(Math.sin(a) * 1.05, 0.86, Math.cos(a) * 1.05, a, () => k.box('stone', 0.59, 0.12, 0.40, 0, k.d.spread(0.008), 0, 0xb4ae9f, undefined, 0.018)); }
  k.add('plain', new THREE.CylinderGeometry(0.95, 0.95, 0.8, 15, 1, true), new THREE.Matrix4().makeTranslation(0, 0.42, 0), 0x0c0b0a);
  k.add('plain', new THREE.CircleGeometry(0.95, 15).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 0.34, 0), 0x040506);
  for (const s of [-1, 1]) {
    k.beam(V(s * 1.05, 0, 0), V(s * 1.02, 2.35, 0), 0.17, 0.19, WOOD_DARK);
    for (const e of [-1, 1]) k.beam(V(s * 1.03, 1.65, 0), V(s * 1.03, 2.28, e * 0.6), 0.09, 0.09, WOOD_DARK);
    k.beam(V(s * 1.03, 2.28, -0.86), V(s * 1.03, 2.28, 0.86), 0.11, 0.11, WOOD_DARK);
    for (const e of [-1, 1]) k.beam(V(s * 1.03, 2.27, e * 0.98), V(s * 1.03, 2.95, 0), 0.10, 0.10, WOOD_DARK);
  }
  k.beam(V(-1.35, 2.96, 0), V(1.35, 2.93, 0), 0.12, 0.12, WOOD_DARK);
  // Shingled roof, with a hole in it.
  for (const e of [-1, 1]) {
    const m = new THREE.Matrix4().compose(V(0, 2.66, e * 0.55), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), e * 0.62 - Math.PI / 2), V(1, 1, 1));
    k.slab('shingle', [[-1.45, -0.72], [-0.6, -0.75], [0.1, -0.70], [1.42, -0.74], [1.45, 0.68], [-1.45, 0.68]], e > 0 ? [[[0.42, -0.35], [0.95, -0.42], [0.86, 0.12], [0.5, 0.2]]] : [], 0.07, WOOD_GREY, m);
  }
  // Windlass, rope and bucket.
  k.log(V(-1.15, 1.45, 0), V(1.3, 1.45, 0), 0.085, 0.085, WOOD, 8); k.log(V(-0.35, 1.45, 0), V(0.3, 1.45, 0), 0.13, 0.13, ROPE, 9, 'plain');
  k.beam(V(1.3, 1.45, 0), V(1.3, 1.12, 0.12), 0.04, 0.04, IRON, 'plain'); k.beam(V(1.28, 1.12, 0.12), V(1.55, 1.12, 0.12), 0.035, 0.035, IRON, 'plain');
  k.log(V(0.12, 1.4, 0.12), V(0.12, 1.05, 0.12), 0.014, 0.014, ROPE, 4, 'plain');
  k.log(V(0.12, 0.74, 0.12), V(0.12, 1.02, 0.12), 0.13, 0.165, WOOD, 9);
  crow(k, 0.75, 2.99, 0, 2.2); crow(k, -0.4, 3.0, 0, -0.7);
}

function cart(k: Kit): void {
  k.at(-7.5, 0, 6, 0.5, () => {
    // Down on one corner where the wheel has gone.
    k.at(0, 0.62, 0, 0, () => {
      for (const z of [-0.52, 0.52]) k.beam(V(-1.45, 0, z), V(2.9, 0.02, z * 0.75), 0.12, 0.14, WOOD_DARK);
      for (let i = 0; i < 6; i++) k.box('wood', 2.7, 0.05, 0.225, k.d.spread(0.05), 0.1, -0.6 + i * 0.24, k.d.pick([WOOD, WOOD_GREY]));
      for (const z of [-0.74, 0.74]) { for (let i = 0; i < 5; i++) k.beam(V(-1.25 + i * 0.62, 0, z), V(-1.25 + i * 0.62, 0.72, z * 1.12), 0.07, 0.07, WOOD_DARK); for (const y of [0.24, 0.44, 0.64]) if (!(z > 0 && y > 0.6)) k.box('wood', 2.75, 0.15, 0.035, k.d.spread(0.05), y, z * (1 + y * 0.12), WOOD); }
      for (const y of [0.24, 0.44]) k.box('wood', 0.035, 0.17, 1.45, -1.34, y, 0, WOOD);
      k.log(V(-0.35, -0.08, -0.95), V(-0.35, -0.08, 0.95), 0.06, 0.06, WOOD_DARK);
      k.at(-0.35, -0.02, 0.92, 0, () => wheel(k, 0.64));
      for (let i = 0; i < 9; i++) turnip(k, k.d.range(-1.1, 0.9), 0.22 + k.d.next() * 0.1, k.d.range(-0.5, 0.5));
    }, new THREE.Euler(-0.15, 0, -0.19));
    k.at(0.75, 0.11, -1.55, 0.7, () => wheel(k, 0.64, 10, 0.2), new THREE.Euler(Math.PI / 2 - 0.10, 0, 0));
    for (let i = 0; i < 17; i++) turnip(k, k.d.range(-1.1, 1.8), 0.06, 1.15 + k.d.next() * 1.0);
    sack(k, -1.5, 1.15, 0.3);
  });
}
function turnip(k: Kit, x: number, y: number, z: number): void {
  const s = k.d.range(0.075, 0.115), g = new THREE.SphereGeometry(s, 8, 6), c = 0x9a8c86;
  k.at(x, y, z, k.d.next() * 6, () => {
    k.add('plain', g, new THREE.Matrix4().makeScale(1, 0.85, 1), c); const top = new THREE.SphereGeometry(s * 1.03, 8, 3, 0, 6.283, 0, 1.15);
    k.add('plain', top, new THREE.Matrix4().makeScale(1, 0.86, 1), 0x5e3f55); k.log(V(0, -s * 0.7, 0), V(0.01, -s * 1.7, 0), s * 0.25, 0.004, c, 5, 'plain');
    for (let i = 0; i < 3; i++) k.beam(V(0, s * 0.8, 0), V(k.d.spread(0.12), s * 0.8 + 0.13, k.d.spread(0.12)), 0.03, 0.006, 0x4a5030, 'plain');
  }, new THREE.Euler(k.d.spread(1.3), 0, k.d.spread(1.3)));
}

function gibbet(k: Kit): void {
  k.at(8, 0, -6.5, 0, () => {
    k.beam(V(0, -0.1, 0), V(0.03, 5.05, 0), 0.30, 0.30, WOOD_DARK); k.beam(V(-0.45, 4.82, 0), V(2.25, 4.86, 0), 0.22, 0.24, WOOD_DARK); k.beam(V(0.05, 3.75, 0), V(1.1, 4.78, 0), 0.15, 0.15, WOOD_DARK);
    for (const [x, z] of [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) k.beam(V(x, 0.02, z), V(0, 0.85, 0), 0.13, 0.13, WOOD_DARK);
    for (let i = 0; i < 9; i++) { const a = k.d.next() * 6.28; k.rock(Math.sin(a) * 0.4, 0.08, Math.cos(a) * 0.4, k.d.range(0.12, 0.22), STONE); }
    for (let i = 0; i < 6; i++) k.box('plain', 0.315, 0.04, 0.315, 0.015, 2.2 + i * 0.04, 0, 0x4f4430);
    crow(k, 0.5, 4.97, 0, 1.0); crow(k, 1.35, 4.97, 0, 2.0); crow(k, 2.05, 4.98, 0, -0.4);
  });
}
/** The cage swings, so it is built round its hook and moved as its own small mesh. */
export const CAGE_AT = V(9.8, 4.74, -6.5);
export function cage(k: Kit): void {
  for (let i = 0; i < 9; i++) k.add('plain', new THREE.TorusGeometry(0.035, 0.011, 4, 7), new THREE.Matrix4().makeRotationY(i % 2 ? Math.PI / 2 : 0).setPosition(0, -0.06 - i * 0.062, 0), IRON);
  const prof: [number, number][] = [[0.03, -0.62], [0.26, -0.80], [0.33, -1.15], [0.34, -1.75], [0.27, -2.35], [0.05, -2.5]];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; for (let j = 0; j < prof.length - 1; j++) k.beam(V(Math.sin(a) * prof[j][0], prof[j][1], Math.cos(a) * prof[j][0]), V(Math.sin(a) * prof[j + 1][0], prof[j + 1][1], Math.cos(a) * prof[j + 1][0]), 0.026, 0.012, IRON, 'plain'); }
  for (const [r, y] of [[0.27, -0.82], [0.345, -1.3], [0.345, -1.75], [0.28, -2.3]]) { const g = new THREE.CylinderGeometry(r, r, 0.035, 16, 1, true); k.add('plain', g, new THREE.Matrix4().makeTranslation(0, y, 0), IRON); }
  // The last person to complain about turnips.
  skull(k, 0.05, -1.20, 0.08, 0.5, 0.95); k.log(V(0, -1.72, 0), V(0.03, -1.18, 0.02), 0.03, 0.025, BONE, 5, 'plain');
  for (let i = 0; i < 6; i++) { const g = new THREE.TorusGeometry(0.115 - i * 0.006, 0.011, 4, 10, 5.2); g.scale(1, 0.75, 1); k.add('plain', g, new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.2).setPosition(0.01, -1.30 - i * 0.055, 0), BONE); }
  k.rock(0, -1.76, 0, 0.11, BONE, 0.6, 'plain');
  for (const s of [-1, 1]) { k.log(V(s * 0.09, -1.78, 0), V(s * 0.13, -2.02, 0.2), 0.028, 0.022, BONE, 5, 'plain'); k.log(V(s * 0.13, -2.02, 0.2), V(s * 0.09, -2.36, 0.02), 0.022, 0.018, BONE, 5, 'plain'); k.log(V(s * 0.14, -1.3, 0), V(s * 0.21, -1.6, 0.04), 0.018, 0.016, BONE, 5, 'plain'); k.log(V(s * 0.21, -1.6, 0.04), V(s * 0.27, -1.42, 0.17), 0.015, 0.012, BONE, 5, 'plain'); }
  const rag = new THREE.CylinderGeometry(0.15, 0.2, 0.42, 9, 3, true); k.add('plain', rag, new THREE.Matrix4().makeTranslation(0, -1.72, 0), 0x3b332a, { warp: 0.03 });
}

function clutter(k: Kit): void {
  // Hard against the fence, outside where anyone can stand.
  const lean = (a: number, fn: () => void, r = R + 0.02) => k.at(Math.sin(a) * r, 0, Math.cos(a) * r, a + Math.PI, fn);
  lean(1.02, () => { barrel(k, 0, 0); barrel(k, 0.75, -0.04, 0.85, WOOD_GREY); sack(k, -0.62, 0, 0.27); });
  lean(1.62, () => { crate(k, 0, 0, 0.62, 0.2); crate(k, 0.72, 0, 0.5, -0.15); crate(k, 0.1, 0.02, 0.42, 0.5, 0.62); });
  lean(2.72, () => { k.at(0, 0.62, -0.1, 0, () => wheel(k, 0.62), new THREE.Euler(-0.2, 0, 0)); barrel(k, 1.05, 0, 0.9); });
  lean(4.35, () => { sack(k, 0, 0, 0.3); sack(k, 0.55, 0, 0.26); sack(k, 0.28, 0.0, 0.24); });
  lean(4.72, () => { for (let i = 0; i < 9; i++) k.log(V(-0.9, 0.13 + Math.floor(i / 4) * 0.22, -0.32 + (i % 4) * 0.2), V(0.9 + k.d.spread(0.1), 0.13 + Math.floor(i / 4) * 0.22, -0.32 + (i % 4) * 0.2), 0.105, 0.1, WOOD, 7); });
  lean(5.85, () => { barrel(k, 0, 0, 0.95); crate(k, -0.8, 0, 0.55, 0.3); });
  lean(0.05, () => { sack(k, 0, 0, 0.28); barrel(k, 0.7, 0, 0.8, WOOD_DARK); });
  lean(3.2, () => { // the dead, wrapped and waiting for the cart
    for (let i = 0; i < 3; i++) { const g = new THREE.CapsuleGeometry(0.2, 1.15, 3, 8); g.rotateZ(Math.PI / 2); g.scale(1, 0.85, 1.05); k.add('plain', g, new THREE.Matrix4().makeRotationY(k.d.spread(0.1)).setPosition(-1.4 + i * 1.75, 0.17, 0), LINEN, { warp: 0.025 }); for (const x of [-0.45, 0, 0.42]) k.add('plain', new THREE.TorusGeometry(0.2, 0.014, 4, 10).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(-1.4 + i * 1.75 + x, 0.17, 0), ROPE); }
  });

  // Low litter underfoot. Never more than ankle high.
  for (const [x, z] of SQUARE_FIRES) {
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + k.d.spread(0.2), r = k.d.range(0.35, 0.6); k.log(V(x + Math.sin(a) * r, 0.05, z + Math.cos(a) * r), V(x + k.d.spread(0.12), k.d.range(0.35, 0.6), z + k.d.spread(0.12)), 0.075, 0.05, CHAR, 6); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28 + k.d.spread(0.15); k.rock(x + Math.sin(a) * 0.82, 0.05, z + Math.cos(a) * 0.82, k.d.range(0.11, 0.19), STONE_DARK); }
    for (let i = 0; i < 10; i++) k.rock(x + k.d.spread(0.4), 0.06, z + k.d.spread(0.4), k.d.range(0.03, 0.07), k.d.pick([0xff5a14, 0xd8380a, 0x7a1c06]), 0.8, 'glow');
  }
  for (let i = 0; i < 95; i++) { const a = k.d.next() * 6.283, r = 1.9 + Math.sqrt(k.d.next()) * (R - 2.4); k.rock(Math.sin(a) * r, 0.01, Math.cos(a) * r, k.d.range(0.04, 0.13), k.d.pick([STONE, STONE_DARK]), 0.55); }
  for (let i = 0; i < 26; i++) { const a = k.d.next() * 6.283, r = 2.5 + Math.sqrt(k.d.next()) * (R - 3.2), t = k.d.next() * 6.283, l = k.d.range(0.3, 1.0), x = Math.sin(a) * r, z = Math.cos(a) * r; k.beam(V(x, 0.02, z), V(x + Math.sin(t) * l, 0.03, z + Math.cos(t) * l), k.d.range(0.05, 0.12), 0.03, k.d.pick([WOOD_GREY, WOOD_DARK, CHAR])); }
}

/** Dead grass: tufts thick outside the fence and along its foot, thinning towards the middle. */
export function tufts(k: Kit, n: number, land: (x: number, z: number) => number): void {
  const pos: number[] = [], sw: number[] = [], col: number[] = [], nor: number[] = [], c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = k.d.next() * 6.283, inner = k.d.next() < 0.36, r = inner ? R - 0.2 - Math.pow(k.d.next(), 1.7) * 6 : R + 0.9 + Math.pow(k.d.next(), 1.5) * 26;
    if (nearGate(a, 2.4 / r)) continue;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, y = land(x, z), h = (inner ? 0.24 : 0.5) * k.d.range(0.55, 1.35);
    c.set(k.d.pick([0x6d6240, 0x59532f, 0x7d6f49, 0x4a4a2c])).multiplyScalar(k.d.range(0.75, 1.15));
    for (let b = 0; b < 5; b++) {
      const t = k.d.next() * 6.283, w = 0.018 + h * 0.03, lean = h * k.d.range(0.15, 0.6), bx = x + k.d.spread(0.09), bz = z + k.d.spread(0.09), hh = h * k.d.range(0.6, 1.1);
      pos.push(bx - Math.cos(t) * w, y - 0.02, bz + Math.sin(t) * w, bx + Math.cos(t) * w, y - 0.02, bz - Math.sin(t) * w, bx + Math.sin(t) * lean, y + hh, bz + Math.cos(t) * lean);
      sw.push(0, 0, hh * 0.22); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      for (const s of [0.6, 0.6, 1.5]) col.push(c.r * s, c.g * s, c.b * s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1));
  k.pieces.push({ mat: 'foliage', geo: g });
}

export function buildSquare(k: Kit, fires: FireSpec[]): void {
  for (const [x, z] of SQUARE_FIRES) fires.push({ x, y: 0.12, z, size: 1, lights: true, smoke: 13 });
  palisade(k); gates(k, fires); well(k); cart(k); gibbet(k); clutter(k);
}
