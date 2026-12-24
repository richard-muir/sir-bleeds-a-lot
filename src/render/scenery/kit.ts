import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A box of building parts. Scenery is made of many small pieces (posts, planks, stones), but every
// piece of the same material ends up in one mesh, so detail costs triangles and not draw calls.
// Nothing here needs a canvas or a GPU, so the layout can be unit tested.

export type Mat = 'wood' | 'stone' | 'daub' | 'thatch' | 'shingle' | 'plain' | 'glow' | 'foliage';
/** Metres covered by one repeat of each texture. */
const TILE: Record<Mat, number> = { wood: 1.6, stone: 2.4, daub: 3.2, thatch: 2.2, shingle: 2.4, plain: 1, glow: 1, foliage: 1 };

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Small seeded generator: the village is the same village every time. */
export function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, range: (a: number, b: number) => a + (b - a) * next(), spread: (a: number) => (next() - 0.5) * 2 * a, pick: <T>(l: readonly T[]) => l[Math.floor(next() * l.length)] };
}
export type Dice = ReturnType<typeof dice>;

const hash = (x: number, y: number, z: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 53.3) * 43758.5453; return s - Math.floor(s) - 0.5; };

export interface Piece { mat: Mat; geo: THREE.BufferGeometry }

export class Kit {
  readonly pieces: Piece[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  constructor(readonly d: Dice) {}

  /** Build inside a local frame: everything added by `fn` is placed at x, y, z and turned by `yaw`. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void, tilt?: THREE.Euler): void {
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw);
    if (tilt) q.multiply(new THREE.Quaternion().setFromEuler(tilt));
    const m = new THREE.Matrix4().compose(V(x, y, z), q, V(1, 1, 1));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn();
    this.stack.pop();
  }

  /** Add any geometry. `warp` knocks its corners about by up to that many metres, so nothing is quite square. */
  add(mat: Mat, src: THREE.BufferGeometry, m: THREE.Matrix4 | null, tint: number, o: { warp?: number; smooth?: boolean; sway?: (p: THREE.Vector3) => number } = {}): void {
    let g = src;
    const p0 = g.attributes.position as THREE.BufferAttribute, k = this.d.next() * 100;
    if (o.warp) {
      for (let i = 0; i < p0.count; i++) {
        const x = p0.getX(i), y = p0.getY(i), z = p0.getZ(i);
        // Keyed on position, so corners shared by two faces move together and no seams open.
        const r = (v: number) => Math.round(v * 500) / 500;
        p0.setXYZ(i, x + hash(r(x), r(y), r(z), k) * 2 * o.warp, y + hash(r(x), r(y), r(z), k + 1) * 2 * o.warp, z + hash(r(x), r(y), r(z), k + 2) * 2 * o.warp);
      }
    }
    if (g.index) g = g.toNonIndexed();
    if (o.smooth ? !g.attributes.normal : true) g.computeVertexNormals();
    const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
    // Texture runs over the piece in metres, along its own length, from a random starting point.
    const uv = new Float32Array(p.count * 2), t = TILE[mat], ou = this.d.next(), ov = this.d.next();
    for (let i = 0; i < p.count; i += 3) {
      const ax = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), ay = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)), az = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
      for (let j = i; j < i + 3; j++) {
        const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
        const [u, v] = ay > ax && ay > az ? [x, z] : ax > az ? [z, y] : [x, y];
        uv[j * 2] = u / t + ou; uv[j * 2 + 1] = v / t + ov;
      }
    }
    const c = new THREE.Color(tint), j = 1 + this.d.spread(0.14), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j; }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', p.clone()); out.setAttribute('normal', n.clone());
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (mat === 'foliage') {
      const s = new Float32Array(p.count), q = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) s[i] = o.sway ? o.sway(q.fromBufferAttribute(p, i)) : 0;
      out.setAttribute('sway', new THREE.BufferAttribute(s, 1));
    }
    if (m) out.applyMatrix4(m);
    out.applyMatrix4(this.stack[this.stack.length - 1]);
    this.pieces.push({ mat, geo: out });
  }

  private between(a: THREE.Vector3, b: THREE.Vector3, roll = 0): THREE.Matrix4 {
    const dir = b.clone().sub(a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), roll));
    return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1));
  }
  /** Squared timber from a to b. */
  beam(a: THREE.Vector3, b: THREE.Vector3, w: number, d = w, tint = WOOD, mat: Mat = 'wood'): void {
    const len = a.distanceTo(b);
    this.add(mat, new THREE.BoxGeometry(w, len, d, 1, len > 1.2 ? 2 : 1, 1), this.between(a, b), tint, { warp: Math.min(w, d) * 0.13 });
  }
  /** Round pole or trunk from a to b. */
  log(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb = ra, tint = WOOD, sides = 7, mat: Mat = 'wood'): void {
    const len = a.distanceTo(b);
    this.add(mat, new THREE.CylinderGeometry(rb, ra, len, sides, len > 1.5 ? 2 : 1), this.between(a, b, this.d.next() * 6), tint, { warp: Math.min(ra, rb) * 0.12, smooth: false });
  }
  box(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, tint: number, rot?: THREE.Euler, warp = 0.012): void {
    this.add(mat, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler()), V(1, 1, 1)), tint, { warp });
  }
  rock(x: number, y: number, z: number, r: number, tint: number, flat = 0.7, mat: Mat = 'stone', detail = 0): void {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.scale(1, flat, 1);
    this.add(mat, g, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.d.next() * 6), V(1, 1, 1)), tint, { warp: r * 0.16 });
  }
  /** A flat outline (x, y) given thickness along z, centred on z = 0. Holes are lists of points too. */
  slab(mat: Mat, outline: [number, number][], holes: [number, number][][], depth: number, tint: number, m: THREE.Matrix4 | null = null): void {
    const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    this.add(mat, g, m, tint);
  }

  /** One merged geometry per material. */
  merge(): Map<Mat, THREE.BufferGeometry> {
    const by = new Map<Mat, THREE.BufferGeometry[]>();
    for (const p of this.pieces) { const l = by.get(p.mat); if (l) l.push(p.geo); else by.set(p.mat, [p.geo]); }
    return new Map([...by].map(([m, l]) => { const g = mergeGeometries(l); l.forEach((x) => x.dispose()); return [m, g]; }));
  }
}

// The palette. Muted on purpose: blood has to be the strongest colour on screen.
export const WOOD = 0x9a8064, WOOD_DARK = 0x6a5540, WOOD_GREY = 0x8d8678, CHAR = 0x26221f, STONE = 0xa8a398, STONE_DARK = 0x6f6c66;
export const DAUB = 0xb5a486, DAUB_SOOT = 0x5d5448, THATCH = 0xa08a5e, THATCH_OLD = 0x7d725c, IRON = 0x24242a, ROPE = 0x7a6848, LINEN = 0x8d8470, BONE = 0xa79c80;
