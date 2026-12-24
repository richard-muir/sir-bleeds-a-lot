import * as THREE from 'three';
import { library, type Build, type PartMesh } from './assets';
import { BLOOD_LEVELS, material } from './materials';

// A figure is everything one fighter wears, merged into one skinned mesh per material (three or four
// draw calls a head, instead of twenty). Taking a limb or a piece of armour off re-lists the triangles
// that are left, so the vertex data never has to be rebuilt.

export interface Worn { part: PartMesh; tint: string; hidden?: boolean }
interface Range { item: string; seg: string; index: Uint32Array }
interface Group { mesh: THREE.SkinnedMesh; ranges: Range[]; material: string; tinted: boolean }

const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2.1);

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
      const g = part.geo, P = g.attributes.position, NN = g.attributes.normal, U = g.attributes.uv, I = g.attributes.skinIndex, W = g.attributes.skinWeight, k = P.count;
      c.set(tint);
      const on = Object.entries(part.morphs).filter(([name]) => name !== 'Shout' && weights[name]).map(([name, i]) => ({ w: weights[name], p: g.morphAttributes.position?.[i], n: g.morphAttributes.normal?.[i] }));
      const sh = shout && 'Shout' in part.morphs ? g.morphAttributes.position![part.morphs.Shout] : null;
      for (let i = 0; i < k; i++) {
        v.fromBufferAttribute(P, i); n.fromBufferAttribute(NN, i);
        for (const m of on) {
          if (m.p) { v.x += m.p.getX(i) * m.w; v.y += m.p.getY(i) * m.w; v.z += m.p.getZ(i) * m.w; }
          if (m.n) { n.x += m.n.getX(i) * m.w; n.y += m.n.getY(i) * m.w; n.z += m.n.getZ(i) * m.w; }
        }
        n.normalize();
        const j = o + i;
        v.toArray(pos, j * 3); n.toArray(nor, j * 3); c.toArray(col, j * 3);
        uv[j * 2] = U.getX(i); uv[j * 2 + 1] = U.getY(i);
        for (let q = 0; q < 4; q++) { si[j * 4 + q] = I.getComponent(i, q); sw[j * 4 + q] = W.getComponent(i, q); }
        const t = sw[j * 4] + sw[j * 4 + 1] + sw[j * 4 + 2] + sw[j * 4 + 3] || 1;
        for (let q = 0; q < 4; q++) sw[j * 4 + q] /= t;
        if (sh) { shout![j * 3] = sh.getX(i); shout![j * 3 + 1] = sh.getY(i); shout![j * 3 + 2] = sh.getZ(i); }
      }
      const src = g.index!, index = new Uint32Array(src.count);
      for (let i = 0; i < src.count; i++) index[i] = src.getX(i) + o;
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
