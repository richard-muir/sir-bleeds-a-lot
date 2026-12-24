import * as THREE from 'three';
import { TUNING } from '../../data/tuning';
import { GATES } from '../../sim/world';
import { landHeight } from './ground';
import { CHAR, DAUB, DAUB_SOOT, IRON, type Kit, LINEN, STONE, STONE_DARK, THATCH, THATCH_OLD, V, WOOD, WOOD_DARK, WOOD_GREY } from './kit';
import { banner, barrel, crow, wheel } from './square';
import type { FireSpec } from './weather';

// What is left of the village, beyond the palisade: none of it can be reached, so it is built to be
// seen from the square. Nearer things carry more detail; the mill, the church and the keep are there
// to give the skyline a shape in each direction.

const R = TUNING.arenaRadius;
type P2 = [number, number];

/** Put something on the land at an angle and distance from the well, facing the well. */
function place(k: Kit, a: number, r: number, turn: number, fn: () => void, sink = 0): void { const x = Math.sin(a) * r, z = Math.cos(a) * r; k.at(x, landHeight(x, z) - sink, z, a + Math.PI + turn, fn); }

/** One slope of a thatched roof: sagging, thick at the eaves and ragged along the edge. */
function thatch(k: Kit, w: number, run: number, rise: number, y: number, side: 1 | -1, tint: number, holeAt = 9): void {
  const nx = 14, ny = 6, pos: number[] = [];
  const at = (i: number, j: number, lift: number): THREE.Vector3 => {
    const u = i / nx, v = j / ny, sag = Math.sin(u * Math.PI) * 0.17 * (0.4 + v), n = Math.sin(i * 2.1 + side) * 0.05 + Math.sin(i * 5.3 + j) * 0.04;
    return V((u - 0.5) * w * (1 + (1 - v) * 0.03), y + v * rise - sag + n + lift - (j === 0 ? 0.08 + Math.abs(Math.sin(i * 7.7)) * 0.13 : 0), side * (1 - v) * run);
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { for (const p of side > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) pos.push(p.x, p.y, p.z); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (Math.hypot(i - holeAt, j - 3) < 1.9) continue;
    quad(at(i, j, 0.26), at(i + 1, j, 0.26), at(i + 1, j + 1, 0.26), at(i, j + 1, 0.26));
    if (j === 0) quad(at(i, 0, -0.06), at(i + 1, 0, -0.06), at(i + 1, 0, 0.26), at(i, 0, 0.26));
  }
  for (const i of [0, nx]) for (let j = 0; j < ny; j++) quad(at(i, j, -0.02), at(i, j + 1, -0.02), at(i, j + 1, 0.26), at(i, j, 0.26));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add('thatch', g, null, tint);
}

function door(k: Kit, x: number, z: number, h: number, ajar: number): void {
  k.box('plain', 0.95, h, 0.05, x, h / 2, z, 0x070605);
  for (const s of [-1, 1]) k.beam(V(x + s * 0.54, 0, z + 0.05), V(x + s * 0.54, h + 0.1, z + 0.05), 0.14, 0.14, WOOD_DARK);
  k.beam(V(x - 0.7, h + 0.08, z + 0.06), V(x + 0.7, h + 0.08, z + 0.06), 0.16, 0.16, WOOD_DARK);
  k.at(x - 0.47, 0, z + 0.08, -ajar, () => { for (let i = 0; i < 4; i++) k.box('wood', 0.225, h - 0.06, 0.05, 0.12 + i * 0.235, h / 2, 0, WOOD); for (const y of [0.4, h - 0.4]) k.box('plain', 0.7, 0.05, 0.02, 0.36, y, 0.035, IRON); });
}
function window_(k: Kit, x: number, y: number, z: number, lit: boolean): void {
  k.box(lit ? 'glow' : 'plain', 0.55, 0.55, 0.05, x, y, z, lit ? 0x9a3c0c : 0x060505);
  for (const s of [-1, 1]) { k.box('wood', 0.09, 0.72, 0.09, x + s * 0.32, y, z + 0.04, WOOD_DARK); k.box('wood', 0.72, 0.09, 0.09, x, y + s * 0.32, z + 0.04, WOOD_DARK); }
  k.box('wood', 0.05, 0.55, 0.05, x, y, z + 0.04, WOOD_DARK);
  k.at(x + 0.37, y, z + 0.08, -0.5 - k.d.next(), () => k.box('wood', 0.36, 0.6, 0.04, 0.18, 0, 0, WOOD_GREY), new THREE.Euler(0, 0, k.d.spread(0.12)));
}

/** A timber-framed cottage, still standing. */
function cottage(k: Kit, w: number, d: number, h: number, lit: boolean): void {
  const rise = d * 0.62, x0 = w / 2, z0 = d / 2;
  k.box('stone', w + 0.16, 0.6, d + 0.16, 0, 0.2, 0, STONE, undefined, 0.03);
  for (const s of [-1, 1]) k.box('daub', w, h - 0.4, 0.12, 0, h / 2 + 0.2, s * z0, DAUB);
  for (const s of [-1, 1]) k.slab('daub', [[-z0, 0.45], [z0, 0.45], [z0, h], [0, h + rise - 0.05], [-z0, h]], [], 0.12, DAUB, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(s * x0, 0, 0));
  // Frame: posts, rails and braces, proud of the plaster.
  const T = 0.17, bays = Math.max(3, Math.round(w / 1.5));
  for (const s of [-1, 1]) {
    for (let i = 0; i <= bays; i++) { const x = -x0 + (i / bays) * w; k.beam(V(x, 0.4, s * (z0 + 0.03)), V(x + k.d.spread(0.05), h, s * (z0 + 0.03)), T, T, WOOD_DARK); }
    for (const y of [0.55, h * 0.58, h]) k.beam(V(-x0 - 0.1, y, s * (z0 + 0.04)), V(x0 + 0.1, y + k.d.spread(0.05), s * (z0 + 0.04)), T * 0.9, T * 0.9, WOOD_DARK);
    k.beam(V(-x0, 0.6, s * (z0 + 0.05)), V(-x0 + w / bays, h * 0.95, s * (z0 + 0.05)), 0.12, 0.12, WOOD_DARK); k.beam(V(x0, 0.6, s * (z0 + 0.05)), V(x0 - w / bays, h * 0.95, s * (z0 + 0.05)), 0.12, 0.12, WOOD_DARK);
    for (const z of [-z0, 0, z0]) k.beam(V(s * (x0 + 0.04), 0.4, z), V(s * (x0 + 0.04), z ? h : h + rise * 0.95, z), T, T, WOOD_DARK);
    k.beam(V(s * (x0 + 0.05), h, -z0), V(s * (x0 + 0.05), h, z0), T, T, WOOD_DARK); k.beam(V(s * (x0 + 0.05), h * 0.55, -z0), V(s * (x0 + 0.05), h * 0.55, z0), 0.13, 0.13, WOOD_DARK);
    for (const e of [-1, 1]) { k.beam(V(s * (x0 + 0.06), h, e * z0 * 0.95), V(s * (x0 + 0.06), h + rise * 0.93, 0), 0.14, 0.14, WOOD_DARK); k.beam(V(s * (x0 + 0.05), h * 0.6, 0), V(s * (x0 + 0.05), h, e * z0 * 0.8), 0.11, 0.11, WOOD_DARK); }
    thatch(k, w + 1.1, z0 + 0.6, rise + 0.36, h - 0.3, s as 1 | -1, k.d.pick([THATCH, THATCH_OLD]), k.d.next() < 0.4 ? 4 : 99);
  }
  k.log(V(-x0 - 0.5, h + rise + 0.2, 0), V(x0 + 0.5, h + rise + 0.16, 0), 0.2, 0.18, THATCH_OLD, 7, 'thatch');
  const dx = k.d.spread(w * 0.15);
  door(k, dx, z0 + 0.06, 1.85, k.d.range(0.1, 1.2));
  window_(k, dx + 1.45, 1.5, z0 + 0.08, lit); if (w > 5) window_(k, dx - 1.5, 1.5, z0 + 0.08, false);
  if (k.d.next() < 0.7) k.box('stone', 0.75, h + rise + 1.0, 0.75, x0 * 0.55, (h + rise + 1.0) / 2, -z0 * 0.35, STONE, undefined, 0.04);
  barrel(k, x0 - 0.3, z0 + 0.6, 0.9);
}

/** What fire leaves: broken walls, the bones of a roof, and things still glowing inside. */
function ruin(k: Kit, w: number, d: number, h: number, burning: boolean): void {
  const x0 = w / 2, z0 = d / 2;
  k.box('stone', w + 0.2, 0.7, d + 0.2, 0, 0.1, 0, STONE_DARK, undefined, 0.05);
  k.box('plain', w - 0.2, 0.06, d - 0.2, 0, 0.47, 0, 0x0b0a09);
  const wall = (len: number, hole: boolean, m: THREE.Matrix4) => {
    const top: P2[] = [], n = 11; let y = h * k.d.range(0.55, 1);
    for (let i = n; i >= 0; i--) { y = THREE.MathUtils.clamp(y + k.d.spread(0.55), 0.8, h + 0.35); top.push([-len / 2 + (i / n) * len, y]); }
    const holes: P2[][] = [];
    if (hole) { const c = k.d.spread(len * 0.2), hh = Math.min(...top.map((p) => p[1])) - 0.25; if (hh > 0.75) holes.push([[c - 0.5, 0.45], [c + 0.45, 0.45], [c + 0.5, hh], [c, hh + 0.1], [c - 0.45, hh - 0.08]]); }
    k.slab(k.d.next() < 0.35 ? 'stone' : 'daub', [[-len / 2, 0.3], [len / 2, 0.3], ...top], holes, 0.2, DAUB_SOOT, m);
  };
  const T = (x: number, z: number, ry: number) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
  wall(w, true, T(0, z0, 0)); wall(w, false, T(0, -z0, 0)); wall(d, false, T(x0, 0, Math.PI / 2)); wall(d, true, T(-x0, 0, Math.PI / 2));
  const bays = 8, rise = d * 0.62, ridge = V(0, h + rise, 0);
  for (let i = 0; i <= bays; i++) {
    const x = -x0 + (i / bays) * w;
    for (const s of [-1, 1]) {
      const ph = h * k.d.range(0.75, 1.03);
      if (i % 2 === 0) k.beam(V(x, 0.3, s * z0), V(x + k.d.spread(0.1), ph, s * z0 * 1.01), 0.19, 0.19, CHAR);
      if (k.d.next() < 0.84) { const full = k.d.next() < 0.62, t = full ? 1 : k.d.range(0.35, 0.7); k.beam(V(x, h, s * z0), V(x + k.d.spread(0.12), h + rise * t, s * z0 * (1 - t)), 0.14, 0.14, CHAR); }
      else k.beam(V(x, 0.5, s * z0 * 0.2), V(x + k.d.spread(1.4), h * 0.9, s * z0), 0.14, 0.14, CHAR); // fallen in
    }
  }
  for (const s of [-1, 1]) for (const t of [0.3, 0.6]) if (k.d.next() < 0.85) { const e = k.d.range(-0.1, 1); k.beam(V(-x0 - 0.2, h + rise * t + 0.1, s * z0 * (1 - t)), V(x0 * e, h + rise * t + 0.06, s * z0 * (1 - t)), 0.09, 0.09, CHAR); }
  k.beam(V(-x0, ridge.y, 0), V(x0 * 0.35, ridge.y - 0.12, 0), 0.17, 0.17, CHAR); k.beam(V(x0 * 0.35, ridge.y - 0.15, 0), V(x0 * 0.95, h * 0.75, 0.4), 0.17, 0.17, CHAR);
  for (const s of [-1, 1]) k.beam(V(-x0, h, s * z0), V(x0 * k.d.range(0.2, 1), h + k.d.spread(0.1), s * z0), 0.17, 0.17, CHAR);
  k.box('stone', 0.95, h + rise + 0.5, 0.85, x0 * 0.8, (h + rise + 0.5) / 2, -z0 * 0.2, STONE_DARK, undefined, 0.05);
  for (let i = 0; i < 14; i++) k.rock(k.d.spread(x0 + 0.8), 0.15, k.d.spread(z0 + 1.0), k.d.range(0.15, 0.4), k.d.pick([STONE_DARK, 0x3a3631]));
  if (burning) for (let i = 0; i < 16; i++) k.box('glow', k.d.range(0.1, 0.5), 0.05, k.d.range(0.05, 0.12), k.d.spread(x0 * 0.8), 0.53, k.d.spread(z0 * 0.8), k.d.pick([0xff5a14, 0xd8380a, 0x8a2006]), new THREE.Euler(0, k.d.next() * 3, 0));
}

function church(k: Kit): void {
  k.box('stone', 7, 5.2, 11, 0, 2.6, -5, STONE, undefined, 0.05);
  for (const s of [-1, 1]) {
    const g = new THREE.BufferGeometry(), a = V(s * 3.9, 4.9, 0.7), b = V(s * 3.9, 4.9, -10.8), c = V(0, 8.9, -10.8), e = V(0, 8.9, 0.7);
    const tri = s > 0 ? [a, b, c, a, c, e] : [a, c, b, a, e, c]; g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((p) => [p.x, p.y, p.z]), 3));
    k.add('shingle', g, null, WOOD_GREY);
    for (let i = 0; i < 4; i++) k.box('stone', 0.6, 3.9, 0.7, s * 3.7, 1.95, -1.2 - i * 2.7, STONE_DARK, undefined, 0.04);
    for (let i = 0; i < 3; i++) k.box('plain', 0.06, 1.9, 0.65, s * 3.53, 3.2, -2.5 - i * 2.7, 0x08080a);
  }
  k.slab('stone', [[-3.5, 5.1], [3.5, 5.1], [0, 8.8]], [], 0.4, STONE, new THREE.Matrix4().makeTranslation(0, 0, 0.3));
  // The tower, its top knocked in and its bell still hanging.
  k.at(-3.6, 0, 1.6, 0, () => {
    k.box('stone', 3.6, 9.5, 3.6, 0, 4.75, 0, STONE, undefined, 0.05);
    for (const y of [3.2, 6.4, 9.5]) k.box('stone', 3.85, 0.25, 3.85, 0, y, 0, STONE_DARK, undefined, 0.04);
    for (const [x, z, h] of [[-1.4, 1.4, 3.1], [1.4, 1.4, 2.7], [-1.4, -1.4, 3.1], [1.4, -1.4, 1.1]]) k.box('stone', 0.8, h, 0.8, x, 9.5 + h / 2, z, STONE, undefined, 0.07);
    k.box('stone', 3.6, 0.7, 0.8, 0, 12.7, 1.4, STONE, new THREE.Euler(0, 0, -0.05), 0.07); k.box('stone', 0.8, 0.7, 3.4, -1.4, 12.9, 0, STONE, undefined, 0.07);
    for (let i = 0; i < 5; i++) { const h = [1.0, 0.4, 0.9, 0.0, 0.5][i]; if (h) k.box('stone', 0.6, h, 0.7, -1.5 + i * 0.75, 13.0 + h / 2, 1.4, STONE_DARK, undefined, 0.06); }
    k.beam(V(-1.4, 12.2, 0), V(1.3, 11.9, 0.6), 0.2, 0.2, WOOD_DARK); k.add('plain', new THREE.LatheGeometry([[0.05, 0.9], [0.28, 0.8], [0.34, 0.35], [0.5, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 10), new THREE.Matrix4().makeTranslation(-0.1, 11.05, 0.3), 0x4a4030);
    for (const y of [4.6, 7.8]) k.box('plain', 0.35, 1.3, 0.08, 0, y, 1.82, 0x08080a);
    k.beam(V(-1.4, 13.6, 1.4), V(-1.35, 15.6, 1.4), 0.12, 0.12, IRON, 'plain'); k.beam(V(-1.95, 14.9, 1.4), V(-0.8, 15.05, 1.4), 0.12, 0.12, IRON, 'plain');
  });
  k.slab('wood', [[-0.8, 0], [0.8, 0], [0.8, 1.8], [0, 2.7], [-0.8, 1.8]], [], 0.12, WOOD_DARK, new THREE.Matrix4().makeTranslation(1, 0, 0.55));
  const rose = new THREE.CylinderGeometry(0.75, 0.75, 0.1, 14).rotateX(Math.PI / 2); k.add('plain', rose, new THREE.Matrix4().makeTranslation(0.4, 5.6, 0.5), 0x08080a);
}

function graves(k: Kit): void {
  for (let i = 0; i < 24; i++) {
    const a = k.d.range(2.62, 3.22), r = k.d.range(20.5, 29); 
    place(k, a, r, k.d.spread(0.5), () => {
      if (i % 3) { const h = k.d.range(0.7, 1.15); k.beam(V(0, 0, 0), V(k.d.spread(0.18), h, 0), 0.1, 0.07, WOOD_GREY); k.beam(V(-0.32, h * 0.68, 0.03), V(0.32, h * 0.7 + k.d.spread(0.06), 0.03), 0.09, 0.06, WOOD_GREY); }
      else k.slab('stone', [[-0.28, 0], [0.28, 0], [0.27, 0.65], [0.14, 0.85], [-0.14, 0.85], [-0.27, 0.65]], [], 0.14, STONE, new THREE.Matrix4().makeRotationZ(k.d.spread(0.2)));
      const m = new THREE.SphereGeometry(0.5, 8, 4, 0, 6.283, 0, 1.57); m.scale(0.75, 0.35, 1.7); k.add('plain', m, new THREE.Matrix4().makeTranslation(0, -0.05, 0.9), 0x2f2419, { warp: 0.03 });
    });
  }
}

/** A post mill on the hill, its sails in rags. Built large: it is a long way off. */
function mill(k: Kit): void {
  for (const a of [0.785, 2.356, 3.927, 5.498]) k.beam(V(Math.sin(a) * 3.2, -1, Math.cos(a) * 3.2), V(0, 3.4, 0), 0.4, 0.4, WOOD_DARK);
  k.log(V(0, 0, 0), V(0, 4, 0), 0.45, 0.4, WOOD_DARK, 8);
  k.box('wood', 4.4, 6.0, 5.2, 0, 6.8, 0, WOOD_GREY, undefined, 0.06);
  k.slab('shingle', [[-2.7, 9.6], [2.7, 9.6], [0, 12.6]], [], 5.8, WOOD_DARK);
  k.beam(V(0, 4.2, -2.4), V(0.4, 0, -7.6), 0.3, 0.3, WOOD_DARK);
  k.box('plain', 0.8, 1.2, 0.1, 0.9, 7.2, 2.62, 0x070605);
  k.log(V(0, 9.2, 2.4), V(0, 9.35, 3.6), 0.3, 0.3, WOOD_DARK, 8);
  for (let i = 0; i < 4; i++) k.at(0, 9.35, 3.4, 0, () => {
    const L = i === 2 ? 4.6 : 8.6;
    k.beam(V(0, 0, 0), V(0, L, 0), 0.26, 0.2, WOOD_DARK); k.beam(V(1.5, 1.6, 0), V(1.5, L, 0), 0.1, 0.1, WOOD_DARK);
    for (let y = 1.6; y < L; y += 0.85) k.beam(V(-0.25, y, 0), V(1.6, y, 0), 0.09, 0.08, WOOD_DARK);
    for (let y = 1.6; y < L - 1.7; y += 1.7) if (k.d.next() < 0.6) k.slab('plain', [[0.05, y], [1.5, y + k.d.next() * 0.5], [1.5, y + 1.6], [0.05, y + 1.7 - k.d.next() * 0.6]], [], 0.03, 0x6f6753, new THREE.Matrix4().makeTranslation(0, 0, 0.07));
  }, new THREE.Euler(0, 0, (i * Math.PI) / 2 + 0.42));
}

/** The lord's keep on the far hill, dry and well fed. */
function keep(k: Kit): void {
  const tower = (x: number, z: number, r: number, h: number, roof: number) => {
    k.log(V(x, -6, z), V(x, h, z), r * 1.08, r, STONE, 12, 'stone'); k.log(V(x, h, z), V(x, h + 1.6, z), r * 1.16, r * 1.16, STONE_DARK, 12, 'stone');
    if (roof) k.log(V(x, h + 1.6, z), V(x, h + 1.6 + roof, z), r * 1.25, 0.05, 0x5a5a62, 12, 'shingle');
    else for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; k.box('stone', r * 0.5, 1.2, r * 0.4, x + Math.sin(a) * r, h + 2.1, z + Math.cos(a) * r, STONE_DARK, new THREE.Euler(0, a, 0)); }
  };
  k.box('stone', 13, 24, 11, 0, 6, -4, STONE); for (let i = 0; i < 6; i++) k.box('stone', 1.3, 1.5, 1, -5.7 + i * 2.3, 18.7, 1.1, STONE_DARK);
  tower(-7, 1.5, 2.6, 22, 7); tower(7, 1.5, 2.4, 19, 0); tower(-19, 6, 3, 11, 6); tower(20, 5, 3, 12, 0);
  k.box('stone', 13, 14, 2, -13, 1, 5, STONE); k.box('stone', 14, 14, 2, 13, 1, 5, STONE);
  for (const [x, y] of [[-2, 13], [2.5, 13], [0.5, 9], [-7, 17]]) k.box('glow', 0.7, 1.3, 0.3, x, y, x === -7 ? 4.1 : 1.6, 0x8a4410);
}

function tree(k: Kit, h: number): void {
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    let p = a; const bends = depth === 0 ? 3 : 2;
    for (let i = 0; i < bends; i++) { const q = p.clone().addScaledVector(dir, len / bends); const r1 = r * (1 - (i / bends) * 0.45), r2 = r * (1 - ((i + 1) / bends) * 0.45); k.log(p, q, r1, r2, 0x4a4036, depth === 0 ? 7 : depth === 1 ? 5 : 3); p = q; dir = dir.clone().add(V(k.d.spread(0.34), k.d.range(-0.05, 0.16), k.d.spread(0.34))).normalize();
      if (depth < 3 && (depth > 0 || i > 0)) { const n = depth === 0 ? 2 : 1; for (let b = 0; b < n; b++) { const t = k.d.next() * 6.283; grow(p, dir.clone().multiplyScalar(0.55).add(V(Math.sin(t) * 0.85, k.d.range(0, 0.4), Math.cos(t) * 0.85)).normalize(), len * k.d.range(0.45, 0.65), r2 * 0.68, depth + 1); } } }
    if (depth < 3) grow(p, dir, len * 0.5, r * 0.5, depth + 1);
  };
  grow(V(0, -0.2, 0), V(k.d.spread(0.12), 1, k.d.spread(0.12)).normalize(), h * 0.55, h * 0.035, 0);
}

function wattle(k: Kit, a0: number, a1: number, r: number): void {
  const n = Math.round(((a1 - a0) * r) / 0.7); let last: THREE.Vector3 | null = null;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, x = Math.sin(a) * (r + Math.sin(i) * 0.15), z = Math.cos(a) * (r + Math.sin(i) * 0.15), y = landHeight(x, z), p = V(x, y, z);
    k.log(V(x, y - 0.1, z), V(x + k.d.spread(0.12), y + k.d.range(0.95, 1.25), z + k.d.spread(0.12)), 0.045, 0.035, WOOD_GREY, 5);
    if (last && k.d.next() > 0.16) for (let j = 0; j < 4; j++) k.beam(V(last.x, last.y + 0.2 + j * 0.2, last.z), V(p.x, p.y + 0.2 + j * 0.2 + k.d.spread(0.05), p.z), 0.05, 0.035, WOOD_GREY);
    last = p;
  }
}

function field(k: Kit, a: number, r: number): void {
  // A few rows of a crop nobody will bring in, and the thing meant to keep the crows off it.
  place(k, a, r, 0, () => {
    for (let row = 0; row < 8; row++) for (let i = 0; i < 26; i++) {
      if (k.d.next() < 0.22) continue; const x = -6.5 + i * 0.5 + k.d.spread(0.12), z = row * 0.95, h = k.d.range(0.7, 1.3), g = new THREE.PlaneGeometry(0.045, h, 1, 2); g.translate(0, h / 2, 0);
      k.add('foliage', g, new THREE.Matrix4().makeRotationY(k.d.next() * 3).setPosition(x, -0.05, z), k.d.pick([0x776642, 0x66592f]), { sway: (q) => q.y * 0.16 });
      const ear = new THREE.PlaneGeometry(0.1, 0.24); ear.translate(0, h + 0.05, 0); k.add('foliage', ear, new THREE.Matrix4().makeRotationY(k.d.next() * 3).setPosition(x, -0.05, z), 0x8d7a4c, { sway: () => h * 0.17 });
    }
    k.at(2, 0, 1.4, 0.2, () => {
      k.beam(V(0, 0, 0), V(0.05, 2.5, 0), 0.1, 0.1, WOOD_GREY); k.beam(V(-0.95, 1.85, 0), V(0.95, 1.95, 0), 0.08, 0.08, WOOD_GREY);
      banner(k, 0, 1.98, 0.08, 0, 1.0, 1.15, 0x5a4c3a); banner(k, -0.62, 1.88, 0.06, 0, 0.45, 0.55, 0x4a4033); banner(k, 0.66, 1.93, 0.06, 0, 0.45, 0.6, 0x4a4033);
      k.rock(0.05, 2.3, 0.03, 0.17, LINEN, 1.1, 'plain', 1); k.log(V(0.05, 2.42, 0), V(0.12, 2.75, -0.05), 0.24, 0.03, 0x3b3226, 8, 'plain'); crow(k, 0.72, 1.98, 0, 0.4); crow(k, -0.6, 1.92, 0, -0.5);
    });
  });
}

export function buildVillage(k: Kit, fires: FireSpec[], high: boolean): void {
  const burn = (a: number, r: number, size: number) => fires.push({ x: Math.sin(a) * r, y: 0.5, z: Math.cos(a) * r, size, lights: true, smoke: 15 });
  place(k, 0.92, 24, 0.15, () => cottage(k, 5.6, 4.2, 2.5, true));
  place(k, 1.32, 27, -0.3, () => ruin(k, 6.4, 4.6, 2.7, false));
  place(k, 1.72, 23.8, -0.2, () => cottage(k, 4.8, 3.9, 2.3, false));
  place(k, 2.46, 24.5, 0.2, () => ruin(k, 5.4, 4.2, 2.5, true)); burn(2.46, 24.5, 1.7);
  place(k, 2.92, 33, -0.25, () => church(k)); graves(k);
  place(k, 3.36, 24, -0.25, () => cottage(k, 5.2, 4, 2.4, true));
  place(k, 4.12, 25, 0.35, () => ruin(k, 6, 4.4, 2.6, false));
  place(k, 4.52, 27.5, 0, () => cottage(k, 6, 4.3, 2.6, false));
  place(k, 4.93, 24, -0.25, () => ruin(k, 5.8, 4.4, 2.6, true)); burn(4.93, 24, 1.8);
  place(k, 5.68, 24.4, 0.25, () => cottage(k, 5.4, 4.1, 2.4, true));
  place(k, 6.08, 26, -0.1, () => ruin(k, 6.6, 4.8, 2.8, true)); burn(6.08, 26, 1.6);
  place(k, 0.14, 25, 0.1, () => cottage(k, 5, 4, 2.4, false));
  place(k, 4.62, 66, 0.35, () => mill(k), 0.5);
  place(k, 1.02, 100, 0, () => keep(k), 2);
  field(k, 1.5, 33); field(k, 5.95, 34);
  wattle(k, 0.62, 0.8, 21); wattle(k, 1.05, 1.2, 21.5); wattle(k, 1.85, 1.97, 21); wattle(k, 2.25, 2.35, 21); wattle(k, 3.5, 3.58, 21); wattle(k, 4.28, 4.42, 22); wattle(k, 5.45, 5.55, 21); wattle(k, 5.83, 5.95, 21.5);
  // The corpse cart waits outside the sunset gate.
  k.at(Math.sin(3.5) * 21.5, 0, Math.cos(3.5) * 21.5, 1.2, () => { k.box('wood', 2.4, 0.12, 1.2, 0, 0.8, 0, WOOD); for (const s of [-1, 1]) { k.box('wood', 2.4, 0.3, 0.05, 0, 1.0, s * 0.6, WOOD_DARK); k.at(0, 0.62, s * 0.78, 0, () => wheel(k, 0.62)); k.beam(V(1.2, 0.8, s * 0.4), V(2.8, 0.25, s * 0.4), 0.08, 0.08, WOOD_DARK); const g = new THREE.CapsuleGeometry(0.19, 1.2, 3, 8).rotateZ(Math.PI / 2); k.add('plain', g, new THREE.Matrix4().makeTranslation(-0.1, 1.05, s * 0.25), LINEN, { warp: 0.03 }); } });
  const gate = (a: number, r: number) => GATES.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) * r < 3.5);
  for (let i = 0, n = 0; n < (high ? 24 : 14) && i < 200; i++) {
    const a = k.d.next() * 6.283, r = R + 13 + Math.pow(k.d.next(), 1.2) * 44; if (gate(a, r) || (Math.abs(a - 2.92) < 0.25 && r < 45)) continue;
    place(k, a, r, 0, () => tree(k, k.d.range(7, 12))); n++;
  }
  for (const [a, r] of [[0.3, 20.8], [2.0 - 0.14, 22.5], [3.93, 21], [5.1, 21.5]] as P2[]) place(k, a, r, 0, () => tree(k, k.d.range(6, 8)));
}
