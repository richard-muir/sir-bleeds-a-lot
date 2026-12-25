import * as THREE from 'three';
import { library, type Build, type PartMesh } from './assets';
import { BLOOD_LEVELS, material } from './materials';

// A figure is everything one fighter wears, merged into one skinned mesh per material (three or four
// draw calls a head, instead of twenty). Taking a limb or a piece of armour off re-lists the triangles
// that are left, so the vertex data never has to be rebuilt.

export interface Worn { part: PartMesh; tint: string; hidden?: boolean }
interface Range { item: string; seg: string; index: Uint32Array }
interface Group { mesh: THREE.SkinnedMesh; ranges: Range[]; material: string; tinted: boolean }

const c = new THREE.Color();
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2.1);

interface Flat { count: number; pos: Float32Array; nor: Float32Array; uv: Float32Array; si: Uint8Array; sw: Float32Array; index: Uint32Array; morphPos: Float32Array[]; morphNor: Float32Array[] }
const flats = new WeakMap<THREE.BufferGeometry, Flat>();
/** The files store packed, interleaved numbers. Unpack each garment once, so dressing a peasant is mostly block copies. */
function flatten(g: THREE.BufferGeometry): Flat {
  let f = flats.get(g);
  if (f) return f;
  type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  const count = g.attributes.position.count;
  const read = <T extends Float32Array | Uint8Array>(a: Attr, size: number, out: T): T => { for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k); return out; };
  const vec3 = (a: Attr) => read(a, 3, new Float32Array(count * 3));
  const nor = vec3(g.attributes.normal), sw = read(g.attributes.skinWeight, 4, new Float32Array(count * 4));
  for (let i = 0; i < count; i++) {
    const n = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1, t = sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3] || 1;
    for (let q = 0; q < 3; q++) nor[i * 3 + q] /= n;
    for (let q = 0; q < 4; q++) sw[i * 4 + q] /= t;
  }
  f = {
    count, pos: vec3(g.attributes.position), nor, uv: read(g.attributes.uv, 2, new Float32Array(count * 2)), si: read(g.attributes.skinIndex, 4, new Uint8Array(count * 4)), sw,
    index: Uint32Array.from(g.index!.array), morphPos: (g.morphAttributes.position ?? []).map(vec3), morphNor: (g.morphAttributes.normal ?? []).map(vec3),
  };
  flats.set(g, f);
  return f;
}

export class Figure {
  meshes: THREE.SkinnedMesh[] = [];
  private groups: Group[] = [];
  private level = 0;

  constructor(private worn: Worn[], private build: Build, private skeleton: THREE.Skeleton, morphs: Record<string, number>, private gone: Set<string>, private hidden: Set<string>) {
    const by = new Map<string, Worn[]>();
    for (const w of worn) { const l = by.get(w.part.material); if (l) l.push(w); else by.set(w.part.material, [w]); }
    for (const [mat, list] of by) this.groups.push(this.merge(mat, list, { Belly: 0, ...morphs }));
    this.meshes = this.groups.map((g) => g.mesh);
    this.relist();
  }

  private merge(mat: string, list: Worn[], weights: Record<string, number>): Group {
    let count = 0;
    for (const w of list) count += w.part.geo.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), col = new Float32Array(count * 3), si = new Uint8Array(count * 4), sw = new Float32Array(count * 4);
    const shouts = list.some((w) => 'Shout' in w.part.morphs), shout = shouts ? new Float32Array(count * 3) : null;
    const ranges: Range[] = [];
    let o = 0;
    for (const { part, tint } of list) {
      const f = flatten(part.geo), k = f.count;
      c.set(tint);
      pos.set(f.pos, o * 3); nor.set(f.nor, o * 3); uv.set(f.uv, o * 2); si.set(f.si, o * 4); sw.set(f.sw, o * 4);
      let bent = false;
      for (const [name, i] of Object.entries(part.morphs)) {
        const w = weights[name], p = f.morphPos[i], n = f.morphNor[i];
        if (name === 'Shout') { if (p) shout!.set(p, o * 3); continue; }
        if (!w) continue;
        if (p) for (let j = 0, q = o * 3; j < p.length; j++, q++) pos[q] += p[j] * w;
        if (n) { bent = true; for (let j = 0, q = o * 3; j < n.length; j++, q++) nor[q] += n[j] * w; }
      }
      if (bent) for (let q = o * 3, end = q + k * 3; q < end; q += 3) {
        const l = 1 / (Math.sqrt(nor[q] * nor[q] + nor[q + 1] * nor[q + 1] + nor[q + 2] * nor[q + 2]) || 1);
        nor[q] *= l; nor[q + 1] *= l; nor[q + 2] *= l;
      }
      for (let q = o * 3, end = q + k * 3; q < end; q += 3) { col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b; }
      const index = new Uint32Array(f.index.length);
      for (let i = 0; i < index.length; i++) index[i] = f.index[i] + o;
      ranges.push({ item: part.item, seg: part.seg, index });
      o += k;
    }
    const geo = new THREE.BufferGeometry();
    const set = (name: string, a: Float32Array | Uint8Array, size: number) => geo.setAttribute(name, new THREE.BufferAttribute(a, size));
    set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 3); set('skinIndex', si, 4); set('skinWeight', sw, 4);
    if (shout) { geo.morphAttributes.position = [new THREE.BufferAttribute(shout, 3)]; geo.morphTargetsRelative = true; }
    let total = 0;
    for (const r of ranges) total += r.index.length;
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(total), 1));
    geo.boundingSphere = BOUNDS;
    const mesh = new THREE.SkinnedMesh(geo, material(mat, 0));
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.boundingSphere = BOUNDS.clone();
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, ranges, material: mat, tinted: true };
  }

  private shown(r: Range): boolean {
    if (r.item.startsWith('Stump_')) return !this.hidden.has(r.item);
    return !this.gone.has(r.seg) && !this.hidden.has(r.item);
  }
  /** Rebuild the triangle lists after something came off. */
  relist(): void {
    for (const g of this.groups) {
      const idx = g.mesh.geometry.index!, a = idx.array as Uint32Array;
      let o = 0;
      for (const r of g.ranges) if (this.shown(r)) { a.set(r.index, o); o += r.index.length; }
      idx.needsUpdate = true;
      g.mesh.geometry.setDrawRange(0, o);
      g.mesh.userData.empty = o === 0;
    }
  }

  setBlood(level: number): void {
    if (level === this.level) return;
    this.level = Math.min(BLOOD_LEVELS - 1, level);
    for (const g of this.groups) g.mesh.material = material(g.material, this.level);
  }
  setShout(x: number): void { for (const g of this.groups) if (g.mesh.morphTargetInfluences?.length) g.mesh.morphTargetInfluences[0] = x; }
  setVisible(on: boolean): void { for (const m of this.meshes) m.visible = on && !m.userData.empty; }
  setBounds(r: number): void { for (const m of this.meshes) m.boundingSphere!.radius = r; }

  /**
   * Freeze the matching pieces, exactly as posed right now, into an ordinary rigid object whose local
   * space is `frame`. The bones must be up to date.
   */
  bake(want: (item: string, seg: string) => boolean, frame: THREE.Matrix4): THREE.Group {
    const out = new THREE.Group(), inv = frame.clone().invert();
    const mats = this.skeleton.bones.map((b, i) => inv.clone().multiply(b.matrixWorld).multiply(this.build.inverse[i]));
    const sum = new THREE.Matrix4(), vv = new THREE.Vector3(), nn = new THREE.Vector3();
    for (const g of this.groups) {
      const src = g.mesh.geometry.attributes, map = new Map<number, number>(), index: number[] = [], pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
      for (const r of g.ranges) {
        if (!want(r.item, r.seg)) continue;
        for (const i of r.index) {
          let j = map.get(i);
          if (j === undefined) {
            j = map.size; map.set(i, j);
            sum.elements.fill(0);
            for (let q = 0; q < 4; q++) { const w = src.skinWeight.getComponent(i, q); if (w) { const m = mats[src.skinIndex.getComponent(i, q)].elements; for (let e = 0; e < 16; e++) sum.elements[e] += m[e] * w; } }
            vv.fromBufferAttribute(src.position, i).applyMatrix4(sum); nn.fromBufferAttribute(src.normal, i).transformDirection(sum);
            pos.push(vv.x, vv.y, vv.z); nor.push(nn.x, nn.y, nn.z); uv.push(src.uv.getX(i), src.uv.getY(i)); col.push(src.color.getX(i), src.color.getY(i), src.color.getZ(i));
          }
          index.push(j);
        }
      }
      if (!index.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(index);
      const m = new THREE.Mesh(geo, g.mesh.material);
      m.castShadow = m.receiveShadow = true;
      m.userData.owned = true; // its geometry dies with it
      out.add(m);
    }
    return out;
  }

  dispose(): void { for (const g of this.groups) { g.mesh.geometry.dispose(); g.mesh.removeFromParent(); } }
}

/** Find the meshes for each item worn. */
export function dress(parts: PartMesh[], wear: Map<string, string>, hidden?: Set<string>): Worn[] {
  const out: Worn[] = [];
  for (const part of parts) {
    const tint = wear.get(part.item);
    if (tint === undefined) continue;
    // A long skirt covers the thighs; leaving them out stops them poking through.
    if (wear.has('Top_Kirtle') && part.item.startsWith('Legs_') && part.seg.endsWith('Thigh')) continue;
    out.push({ part, tint, hidden: hidden?.has(part.item) });
  }
  return out;
}
