import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bakeClips, type Clip } from './clips';

// Loads the Blender-made characters, weapons and animation clips once, and indexes them. Nothing here
// is added to the scene directly: figure.ts merges the pieces each fighter wears into its own meshes.
// The files come from scripts/build-assets.mjs.
//
// Mesh names are Item__Segment (Arms_Plate__LeftForeArm): Item is what is worn, Segment the body part
// it leaves with when a limb is severed. All characters share one 31-bone skeleton (Mixamo names).
// Character space: +Z forward, +Y up, +X is the character's LEFT.

export interface PartMesh { item: string; seg: string; geo: THREE.BufferGeometry; morphs: Record<string, number>; material: string }
interface Variety { bones: Record<string, { scale: number[]; head: [number, number, number] }>; legs: number; belly: number; bust: number; hump: number; posture: Record<string, number> }
interface FolkInfo { rest: Record<string, [number, number, number]>; varieties: Record<string, Variety>; tools: Record<string, { clips: 'Fork' | 'Axe' | 'Club'; hand2?: number }> }

/** A body shape: where each joint sits, and the bind matrices that stretch any garment to fit it. */
export interface Build {
  legs: number; belly: number; bust: number; hump: number;
  posture: { bone: number; q: THREE.Quaternion }[];
  /** Bone offsets from their parents. */
  local: THREE.Vector3[];
  /** Joint positions in the rest pose, character space. */
  rest: THREE.Vector3[];
  inverse: THREE.Matrix4[];
}

export interface Library {
  bones: string[];
  index: Record<string, number>;
  parent: number[];
  restLocalQ: THREE.Quaternion[];
  restWorldQ: THREE.Quaternion[];
  knight: PartMesh[];
  /** Pieces only boss knights wear. */
  bosses: PartMesh[];
  folk: [PartMesh[], PartMesh[]];
  props: Record<string, THREE.Mesh[]>;
  toolInfo: FolkInfo['tools'];
  materials: Record<string, THREE.MeshStandardMaterial>;
  clips: Record<string, Clip>;
  build(name: string): Build;
}

let lib: Library | null = null;
export function library(): Library { if (!lib) throw new Error('Models are not loaded yet'); return lib; }

/** Rough download size, for the loading bar; servers that compress do not send a total. */
const TOTAL_BYTES = 13_300_000;

export async function loadLibrary(onProgress: (fraction: number) => void): Promise<Library> {
  // Decode textures through <img>. Some hosts' security policies forbid fetch() of blob: URLs, which is
  // what the ImageBitmap path does.
  (globalThis as { createImageBitmap?: unknown }).createImageBitmap = undefined;
  const loader = new GLTFLoader().setPath('./models/').setMeshoptDecoder(MeshoptDecoder);
  const got = new Map<string, number>();
  const load = (file: string) => loader.loadAsync(file, (e) => {
    got.set(file, e.loaded);
    let n = 0; for (const v of got.values()) n += v;
    onProgress(Math.min(0.97, n / TOTAL_BYTES));
  });
  const json = async (file: string) => { const r = await fetch(`./models/${file}`); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.json(); };
  const [knightG, folkG, folkLowG, toolsG, swordG, shieldG, animG, bossG, armsG, info, manifest] = await Promise.all([
    load('knight.glb'), load('peasants.glb'), load('peasants_lod1.glb'), load('farm_tools.glb'), load('ArmingSword.glb'), load('HeaterShield.glb'), load('animations.glb'),
    load('bosses.glb'), Promise.all(['Estoc', 'Haunch', 'VivalShield', 'WarHammer', 'RondelDagger'].map((n) => load(`${n}.glb`))),
    json('peasants.json') as Promise<FolkInfo>, json('animations.json'),
  ]);

  knightG.scene.updateMatrixWorld(true);
  let skin: THREE.SkinnedMesh | null = null;
  knightG.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin ??= o as THREE.SkinnedMesh; });
  const src = skin!.skeleton.bones;
  const bones = src.map((b) => b.name);
  const index = Object.fromEntries(bones.map((n, i) => [n, i]));
  const parent = src.map((b) => index[b.parent!.name] ?? -1);
  const restLocalQ = src.map((b) => b.quaternion.clone());
  const restWorldQ = src.map((b) => new THREE.Quaternion().setFromRotationMatrix(b.matrixWorld));
  const restWorldP = src.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));

  const materials: Library['materials'] = {};
  const parts = (g: GLTF, keepMaterials = true): PartMesh[] => {
    const out: PartMesh[] = [];
    g.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial, material = mat.name.replace(/\W?00\d$/, '');
      if (keepMaterials) materials[material] ??= mat;
      const [item, seg = ''] = m.name.split('__');
      out.push({ item, seg, geo: m.geometry, morphs: m.morphTargetDictionary ?? {}, material });
    });
    return out;
  };
  const prop = (g: GLTF): Record<string, THREE.Mesh[]> => {
    const out: Record<string, THREE.Mesh[]> = {};
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      materials[mat.name] ??= mat;
      (out[m.name.split('_')[0]] ??= []).push(m);
    });
    return out;
  };

  const builds = new Map<string, Build>();
  const identity: Variety = { bones: {}, legs: 1, belly: 0, bust: 0, hump: 0, posture: {} };
  const build = (name: string): Build => {
    let b = builds.get(name);
    if (b) return b;
    const v = info.varieties[name] ?? identity;
    const world: THREE.Matrix4[] = [], inverse: THREE.Matrix4[] = [], one = new THREE.Vector3(1, 1, 1);
    bones.forEach((n, i) => {
      // Sockets move with the bone that carries them.
      const owner = info.rest[n] ? n : n === 'ShieldSocket' ? 'LeftForeArm' : n.replace('Socket', '');
      const f = v.bones[owner];
      if (!f) { world[i] = new THREE.Matrix4().compose(restWorldP[i], restWorldQ[i], one); inverse[i] = world[i].clone().invert(); return; }
      const e = f.scale, S = new THREE.Matrix3().set(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8]);
      const h0 = new THREE.Vector3(...info.rest[owner]), h1 = new THREE.Vector3(...f.head);
      world[i] = new THREE.Matrix4().compose(restWorldP[i].clone().sub(h0).applyMatrix3(S).add(h1), restWorldQ[i], one);
      const warp = new THREE.Matrix4().setFromMatrix3(S).setPosition(h1.sub(h0.applyMatrix3(S)));
      inverse[i] = world[i].clone().invert().multiply(warp);
    });
    const rest = world.map((w) => new THREE.Vector3().setFromMatrixPosition(w));
    const local = bones.map((_, i) => (parent[i] < 0 ? rest[i].clone() : rest[i].clone().applyMatrix4(world[parent[i]].clone().invert())));
    const posture = Object.entries(v.posture).filter(([, d]) => d).map(([n, d]) => {
      const pq = restWorldQ[parent[index[n]]];
      return { bone: index[n], q: pq.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(d))).multiply(pq) };
    });
    b = { legs: v.legs, belly: v.belly, bust: v.bust, hump: v.hump, posture, local, rest, inverse };
    builds.set(name, b);
    return b;
  };

  const knight = parts(knightG), bosses = parts(bossG), folk: [PartMesh[], PartMesh[]] = [parts(folkG), parts(folkLowG, false)];
  lib = {
    bones, index, parent, restLocalQ, restWorldQ, knight, bosses, folk,
    props: { ...prop(toolsG), ...prop(swordG), ...prop(shieldG), ...Object.assign({}, ...armsG.map(prop)) }, toolInfo: info.tools, materials,
    clips: bakeClips(animG.animations, manifest, bones, parent, restLocalQ, src.map((b) => b.position)), build,
  };
  onProgress(1);
  return lib;
}
