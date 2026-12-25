import * as THREE from 'three';
import { FORGE } from '../data/forge';
import { cellAt, LEFT, RIGHT, VEC, type Dir, type ForgeNote, type ForgeRun, type Hand, type Verdict } from '../sim/forge';
import type { Arena } from './arena';
import { library } from './assets';
import { dice, IRON, Kit, STONE, STONE_DARK, V, WOOD, WOOD_DARK } from './scenery/kit';
import { barrel, crate } from './scenery/square';
import { flames, type FireSpec, motes } from './scenery/weather';

// The smithy, seen from behind the anvil. Billets ride down an iron chute from the hearth at the far
// end and are struck as they cross the plane above the anvil (z = 0), where the sword lies.
// It draws a ForgeRun and never decides anything about it.

const HEARTH = -16, SPEED = -HEARTH / FORGE.approach;
const HOT = new THREE.Color(1, 0.34, 0.06), COLD = new THREE.Color(0.24, 0.55, 1);
const MARK = [new THREE.Color(0.3, 0.75, 1.5), new THREE.Color(1.3, 0.5, 0.12)];
const SPARKS = 420, BARS = 12, POOL = 28;
const TURN: Record<Dir, number> = { up: 0, left: Math.PI / 2, down: Math.PI, right: -Math.PI / 2 };

interface Billet { root: THREE.Group; body: THREE.Mesh; face: THREE.Mesh; mark: THREE.Mesh; ring: THREE.Mesh; hand: Hand }
interface Shard { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; t: number }
interface Hammer { root: THREE.Group; at: THREE.Vector3; rest: THREE.Vector3; swing: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null; led: number; lean: number; trail: THREE.Mesh; pts: THREE.Vector3[] }

/** Right hand: a square billet at forging heat. Left hand: an eight-sided one, blue from the quench. Told apart by shape as well as colour. */
const outline = (hand: Hand, r: number): THREE.Vector2[] => {
  const n = hand === RIGHT ? 4 : 8, k = r / Math.cos(Math.PI / n);
  return Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k); });
};
function band(hand: Hand, r: number, w: number): THREE.ShapeGeometry {
  const s = new THREE.Shape(outline(hand, r)); s.holes.push(new THREE.Path(outline(hand, r - w)));
  return new THREE.ShapeGeometry(s);
}
/** The struck face: scale and heat round the edge, and a chevron pointing the way to swing. */
function faceTexture(hand: Hand): THREE.Texture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!, hot = hand === RIGHT, d = dice(5 + hand);
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.72);
  g.addColorStop(0, hot ? '#3a0d03' : '#050d1c'); g.addColorStop(0.55, hot ? '#7a1d04' : '#0b2347'); g.addColorStop(1, hot ? '#ff7a1c' : '#4b9dff');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(0,0,0,${d.range(0.05, 0.35)})`; const r = d.range(2, 13); x.beginPath(); x.ellipse(d.next() * S, d.next() * S, r, r * d.range(0.3, 0.9), d.next() * 3, 0, 7); x.fill(); }
  x.lineJoin = 'miter'; x.lineWidth = 34; x.strokeStyle = hot ? '#fff0c4' : '#e2f1ff'; x.shadowColor = hot ? '#ff9a30' : '#66b4ff'; x.shadowBlur = 26;
  x.beginPath(); x.moveTo(S * 0.24, S * 0.62); x.lineTo(S * 0.5, S * 0.34); x.lineTo(S * 0.76, S * 0.62); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A soft round spark. */
function dot(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export class Smithy {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.1, 60);
  private billets: Billet[] = [];
  private bars: THREE.Mesh[] = [];
  private shards: Shard[] = [];
  private hammers: Hammer[];
  private sparkPos = new Float32Array(SPARKS * 3); private sparkVel = new Float32Array(SPARKS * 3); private sparkCol = new Float32Array(SPARKS * 3); private sparkLife = new Float32Array(SPARKS); private sparkTint = new Float32Array(SPARKS * 3);
  private sparks: THREE.Points; private nextSpark = 0;
  private flash = new THREE.PointLight(0xffa040, 0, 7, 1.8);
  private fire = new THREE.PointLight(0xff7a2a, 42, 40, 1.5);
  private heat = { value: 0.25 };
  private motes: THREE.Points;
  private shake = 0;
  private time = 0;
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private ray = new THREE.Raycaster();

  constructor(arena: Arena, env: THREE.Texture | null, high: boolean) {
    const s = this.scene, d = dice(1412);
    s.background = new THREE.Color(0x040303);
    s.environment = env; s.environmentIntensity = 0.16;
    s.add(new THREE.HemisphereLight(0x7a86a0, 0x4a2f1c, 1.3));
    const moon = new THREE.DirectionalLight(0x7d95c0, 1.3); moon.position.set(-6, 7, 5); s.add(moon);
    const lamp = new THREE.PointLight(0xffa860, 20, 12, 1.5); lamp.position.set(1.5, 3, 1.6); s.add(lamp);
    this.fire.position.set(0, 2, HEARTH + 1.6); s.add(this.fire, this.flash);

    const k = new Kit(d);
    this.room(k);
    for (const [m, g] of k.merge()) { const o = new THREE.Mesh(g, arena.mats[m]); o.matrixAutoUpdate = false; s.add(o); }

    const fires: FireSpec[] = [-1, 0, 1].map((x) => ({ x: x * 0.95, y: 1.0, z: HEARTH - 0.3, size: 1.05, lights: true, smoke: 0 }));
    fires.push({ x: -3.6, y: 2.35, z: -3.4, size: 0.24, lights: false, smoke: 0 }, { x: 3.6, y: 2.35, z: -3.4, size: 0.24, lights: false, smoke: 0 });
    this.motes = motes(fires, arena.time, d, high);
    s.add(flames(fires, arena.cloud, arena.time), this.motes);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, -HEARTH - 0.9), new THREE.MeshStandardMaterial({ color: 0x17161a, roughness: 1, metalness: 0 })); bed.position.set(0, 0.35, HEARTH / 2 - 0.15); s.add(bed);
    this.anvil();
    this.sword();

    // The chute's ticks: one for each beat, riding down with the billets.
    const barMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < BARS; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 0.07), barMat.clone()); m.rotation.x = -Math.PI / 2; m.visible = false; this.bars.push(m); s.add(m); }

    const faces = [faceTexture(LEFT), faceTexture(RIGHT)];
    for (let i = 0; i < POOL; i++) {
      const hand = (i % 2) as Hand, tint = hand === RIGHT ? HOT : COLD, root = new THREE.Group();
      const shape = new THREE.Shape(outline(hand, 0.2));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 1 }); geo.translate(0, 0, -0.225);
      const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.7, metalness: 0.4, emissive: tint, emissiveIntensity: 0.55 }));
      const fg = new THREE.ShapeGeometry(shape), p = fg.attributes.position, uv = fg.attributes.uv as THREE.BufferAttribute;
      for (let j = 0; j < p.count; j++) uv.setXY(j, p.getX(j) / 0.43 + 0.5, p.getY(j) / 0.43 + 0.5);
      const face = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: faces[hand], color: new THREE.Color(1.5, 1.5, 1.5) })); face.position.z = 0.004;
      root.add(body, face);
      const glow = () => new THREE.MeshBasicMaterial({ color: MARK[hand], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
      const mark = new THREE.Mesh(band(hand, 0.25, 0.018), glow()), ring = new THREE.Mesh(band(hand, 0.25, 0.022), glow());
      root.visible = mark.visible = ring.visible = false;
      s.add(root, mark, ring);
      this.billets.push({ root, body, face, mark, ring, hand });
    }
    this.hammers = [this.hammer(LEFT), this.hammer(RIGHT)];

    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.05, map: dot(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparks.frustumCulled = false; s.add(this.sparks);
    this.sparkPos.fill(-99);
    this.aim();
  }

  /** Four stone walls, a good deal of timber, and the hearth. */
  private room(k: Kit): void {
    const d = k.d, W = 4.1, back = HEARTH - 1.6, front = 4;
    k.box('stone', W * 2 + 1, 0.2, front - back, 0, -0.1, (front + back) / 2, STONE_DARK);
    for (const e of [-1, 1]) {
      for (let z = back; z < front; z += 1.1) for (let y = 0; y < 3.4; y += 0.62) k.box('stone', 0.5, 0.6, 1.08, e * (W + 0.25 + d.spread(0.03)), y + 0.3, z + 0.55 + (Math.round(y / 0.62) % 2 ? 0.3 : 0), d.next() < 0.3 ? STONE_DARK : STONE, undefined, 0.03);
      for (let z = -15; z < 3; z += 3) { k.beam(V(e * (W - 0.12), 0, z), V(e * (W - 0.12), 3.5, z), 0.24, 0.24, WOOD_DARK); k.beam(V(e * (W - 0.12), 2.5, z), V(e * (W - 1.1), 3.42, z), 0.15, 0.15, WOOD_DARK); }
      // Sconces nearest the anvil.
      k.log(V(e * 3.95, 2.0, -3.4), V(e * 3.6, 2.35, -3.4), 0.03, 0.05, IRON, 6, 'plain');
    }
    for (let z = -15; z < 3; z += 3) k.beam(V(-W, 3.5, z), V(W, 3.5, z), 0.26, 0.3, WOOD_DARK);
    for (let x = -W; x <= W; x += 0.62) k.box('wood', 0.6, 0.06, front - back, x, 3.74, (front + back) / 2, WOOD_DARK);
    // The hearth: a stone mouth with a hood, a bed of coals and a chimney breast.
    for (const e of [-1, 1]) k.box('stone', 1.9, 3.7, 1.4, e * 2.95, 1.85, HEARTH - 0.7, STONE_DARK, undefined, 0.05);
    k.box('stone', 4.2, 1.2, 1.4, 0, 3.15, HEARTH - 0.7, STONE_DARK, undefined, 0.05);
    k.box('stone', 4.2, 0.9, 1.6, 0, 0.45, HEARTH - 0.6, STONE, undefined, 0.05);
    k.box('stone', 4.2, 3.7, 0.3, 0, 1.85, HEARTH - 1.5, 0x3a322c);
    k.beam(V(-2.3, 2.62, HEARTH + 0.05), V(2.3, 2.62, HEARTH + 0.05), 0.3, 0.3, WOOD_DARK);
    for (let i = 0; i < 90; i++) { const c = d.next(); k.rock(d.spread(1.9), 0.93 + d.next() * 0.1, HEARTH - 0.3 + d.spread(0.6), d.range(0.06, 0.13), c < 0.6 ? new THREE.Color(1, d.range(0.1, 0.3), 0.02).multiplyScalar(d.range(0.3, 0.9)).getHex() : 0x120c0a, 0.8, c < 0.6 ? 'glow' : 'plain'); }
    // The chute.
    for (const e of [-1, 1]) k.beam(V(e * 1.24, 0.4, HEARTH + 0.3), V(e * 1.24, 0.4, -0.55), 0.1, 0.16, WOOD_DARK);
    for (let z = HEARTH + 0.8; z < -0.6; z += 1.6) { k.box('wood', 2.5, 0.12, 0.16, 0, 0.27, z, WOOD); for (const e of [-1, 1]) k.beam(V(e * 1.15, 0, z), V(e * 1.15, 0.3, z), 0.13, 0.13, WOOD_DARK); }
    // Things a smith has lying about.
    barrel(k, -3.3, -1.7, 0.95); barrel(k, -3.4, -6.4, 1.0, WOOD_DARK); crate(k, 3.3, -5.2, 0.8, 0.2); crate(k, 3.4, -8.4, 0.7, 0.5); crate(k, 3.35, -5.2, 0.5, 0.7, 0.8);
    for (const [x, z0] of [[-3.82, -10.2], [3.82, -2.4]]) {
      k.box('wood', 0.08, 0.14, 2.2, x, 2.0, z0 + 0.2, WOOD);
      for (let i = 0; i < 6; i++) { const z = z0 - 0.7 + i * 0.36, l = d.range(0.5, 0.95), e = Math.sign(x); k.log(V(x - e * 0.09, 2.0, z), V(x - e * 0.09, 2.0 - l, z), 0.018, 0.018, i % 2 ? WOOD : IRON, 6, i % 2 ? 'wood' : 'plain'); k.box('plain', 0.07, 0.1, i % 3 ? 0.2 : 0.07, x - e * 0.09, 2.0 - l, z, IRON); }
    }
    for (let i = 0; i < 5; i++) { const g = new THREE.TorusGeometry(0.075, 0.014, 5, 12, Math.PI * 1.5); k.add('plain', g, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-3.84, 2.35 + d.spread(0.05), -1.9 + i * 0.3), IRON); }
  }

  private steel = new THREE.MeshStandardMaterial({ color: 0x6c6c74, metalness: 0.55, roughness: 0.42 });
  private anvil(): void {
    // Side view (x, y): horn to the left, heel to the right, waisted, on a stump.
    const s = new THREE.Shape(([[-0.62, 0.3], [-0.4, 0.21], [-0.28, 0.17], [-0.13, 0.12], [-0.12, 0.04], [-0.27, 0], [0.27, 0], [0.12, 0.04], [0.13, 0.12], [0.3, 0.2], [0.42, 0.21], [0.42, 0.32], [-0.3, 0.32]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 2 }); g.translate(0, 0, -0.1);
    const a = new THREE.Mesh(g, this.steel); a.position.set(0, 0.34, 0.42);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.34, 14), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.95 })); stump.position.set(0, 0.17, 0.42);
    this.scene.add(a, stump);
  }
  /** The knight's sword, across the anvil. Its blade glows with the work: `heat` is shared with the shader. */
  private sword(): void {
    const g = new THREE.Group(), seen = new Map<string, THREE.Material>();
    for (const src of library().props.ArmingSword ?? []) {
      const base = src.material as THREE.MeshStandardMaterial;
      let m = seen.get(base.name);
      if (!m) {
        const c = base.clone(), heat = this.heat;
        c.envMapIntensity = 0.8;
        c.onBeforeCompile = (sh) => {
          sh.uniforms.uHeat = heat;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAlong;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = position.y;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlong; uniform float uHeat;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat h = smoothstep(0.14, 0.34, vAlong) * uHeat; totalEmissiveRadiance += mix(vec3(0.9, 0.06, 0.0), vec3(1.5, 0.62, 0.14), clamp(h, 0.0, 1.0)) * h;');
        };
        seen.set(base.name, (m = c));
      }
      const o = new THREE.Mesh(src.geometry, m);
      o.position.copy(src.position); o.quaternion.copy(src.quaternion); o.scale.copy(src.scale); g.add(o);
    }
    const box = new THREE.Box3().setFromObject(g), len = box.max.y + box.min.y;
    // Across the anvil, hilt to the right, its flat tipped up towards whoever is working on it.
    const lay = new THREE.Group(), tip = new THREE.Group(); lay.add(g); tip.add(lay);
    lay.rotation.z = Math.PI / 2; tip.rotation.x = -0.5; tip.position.set(len / 2 + 0.02, 0.715, 0.46);
    this.scene.add(tip);
  }

  private hammer(hand: Hand): Hammer {
    const root = new THREE.Group(), tint = hand === RIGHT ? HOT : COLD, side = hand === RIGHT ? 1 : -1;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.24, 1, 1, 3), this.steel), p = head.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 0.1) { p.setX(i, p.getX(i) * 0.78); p.setY(i, p.getY(i) * 0.78); }
    head.geometry.computeVertexNormals();
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.023, 0.62, 8), new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: 0.8 })); haft.position.y = -0.33;
    // A band of the hand's own colour, so it is plain which hammer wants which billet.
    const ring = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(1.3) }));
    root.add(head, haft, ring); root.scale.setScalar(1.35);
    const rest = new THREE.Vector3(side * 0.95, 0.98, 0.5);
    root.position.copy(rest);
    const N = 10, g = new THREE.BufferGeometry(), idx: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); trail.frustumCulled = false;
    this.scene.add(root, trail);
    return { root, at: rest.clone(), rest, swing: null, led: 0, lean: 0, trail, pts: [] };
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    // Keep all four columns in view on a tall or narrow window.
    this.camera.fov = Math.min(100, Math.max(58, (2 * Math.atan(1.55 / 2.75 / aspect) * 180) / Math.PI));
    this.camera.updateProjectionMatrix();
  }
  private aim(): void {
    const s = this.calm ? 0 : this.shake * this.shake, t = this.time * 40;
    this.camera.position.set(Math.sin(t) * 0.02 * s, 1.62 + Math.sin(t * 1.3) * 0.025 * s, 2.75);
    this.camera.lookAt(0, 1.36, -1);
    this.camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- what the player does

  /** A point on the screen, on the striking plane. */
  onPlane(px: number, py: number): { x: number; y: number } {
    this.ray.setFromCamera(new THREE.Vector2((px / window.innerWidth) * 2 - 1, 1 - (py / window.innerHeight) * 2), this.camera);
    const o = this.ray.ray, k = -o.origin.z / o.direction.z;
    return { x: o.origin.x + o.direction.x * k, y: o.origin.y + o.direction.y * k };
  }
  toScreen(x: number, y: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, 0).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - v.y * 0.5) * window.innerHeight };
  }
  /** The mouse holds whichever hammer the next billet wants. */
  lead(hand: Hand, x: number, y: number): void { const h = this.hammers[hand]; h.at.set(x, y, 0.16); h.led = 0.45; h.swing = null; }
  /** A key swings a hammer through a cell, or through the air if nothing is there. */
  swing(hand: Hand, dir: Dir, at: ForgeNote | null): void {
    const h = this.hammers[hand], [vx, vy] = VEC[dir], c = at ? cellAt(at.col, at.row) : cellAt(hand === RIGHT ? 2 : 1, 1);
    h.swing = { from: new THREE.Vector3(c.x - vx * 0.34, c.y - vy * 0.34, 0.2), to: new THREE.Vector3(c.x + vx * 0.42, c.y + vy * 0.42, 0.12), t: 0 };
    h.led = 0; h.pts.length = 0;
  }

  verdict(note: ForgeNote, v: Verdict): void {
    if (v === 'missed') { this.heat.value = Math.max(0.12, this.heat.value - 0.08); return; }
    const c = cellAt(note.col, note.row), tint = note.hand === RIGHT ? HOT : COLD, [vx, vy] = VEC[note.dir];
    if (v === 'bad') { this.burst(c.x, c.y, 0, 0, 8, new THREE.Color(0.5, 0.45, 0.4)); this.heat.value = Math.max(0.12, this.heat.value - 0.08); return; }
    const force = v === 'true' ? 1 : v === 'good' ? 0.7 : 0.4;
    this.burst(c.x, c.y, vx, vy, Math.round(46 * force), new THREE.Color(1.6, 0.75, 0.25).lerp(tint, 0.35));
    this.heat.value = Math.min(1, this.heat.value + 0.07 * force);
    this.flash.position.set(c.x, c.y, 0.5); this.flash.color.copy(tint); this.flash.intensity = 14 * force;
    this.shake = Math.min(1, this.shake + 0.45 * force);
    // The billet parts along the line of the swing.
    const src = this.billets.find((b) => b.hand === note.hand)!;
    for (const e of [-1, 1]) {
      const m = new THREE.Mesh(src.body.geometry, (src.body.material as THREE.MeshStandardMaterial).clone());
      const px = -vy * e, py = vx * e;
      m.position.set(c.x + px * 0.1, c.y + py * 0.1, 0); m.scale.set(vx ? 1 : 0.46, vx ? 0.46 : 1, 1);
      this.scene.add(m);
      this.shards.push({ m, v: new THREE.Vector3(px * 1.7 + vx * 2.2 * force, py * 1.7 + vy * 2.2 * force + 0.8, 1.2), w: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, e * 5), t: 0.55 });
    }
  }
  private burst(x: number, y: number, vx: number, vy: number, n: number, c: THREE.Color): void {
    for (let i = 0; i < n; i++) {
      const j = (this.nextSpark = (this.nextSpark + 1) % SPARKS), a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 2.6;
      this.sparkPos.set([x, y, 0.05], j * 3); this.sparkVel.set([Math.cos(a) * s + vx * 2.6 * Math.random(), Math.sin(a) * s + vy * 2.6 * Math.random() + 0.8, Math.random() * 1.6], j * 3);
      this.sparkTint.set([c.r, c.g, c.b], j * 3); this.sparkLife[j] = 0.3 + Math.random() * 0.45;
    }
  }

  // ---------------------------------------------------------------- frame

  /** Between heats, `run` is null and the smithy just burns. */
  update(dt: number, run: ForgeRun | null, t: number): void {
    this.time += dt;
    const T = this.time;
    this.fire.intensity = 42 * (1 + Math.sin(T * 11) * 0.06 + Math.sin(T * 23.7) * 0.04 + Math.sin(T * 5.3) * 0.05);
    this.flash.intensity *= Math.exp(-14 * dt);
    this.shake = Math.max(0, this.shake - dt * 3.5);
    if (!run) this.heat.value += (0.3 + Math.sin(T * 1.3) * 0.05 - this.heat.value) * (1 - Math.exp(-dt));
    (this.motes.material as THREE.ShaderMaterial).uniforms.px.value = window.innerHeight * Math.min(window.devicePixelRatio, 1.5);
    this.aim();
    this.drawBillets(run, t);
    this.drawBars(run, t);
    for (const h of this.hammers) this.moveHammer(h, dt);

    for (let i = 0; i < SPARKS; i++) {
      if (this.sparkLife[i] <= 0) continue;
      const l = (this.sparkLife[i] -= dt), k = l <= 0 ? 0 : Math.min(1, l * 4), j = i * 3;
      this.sparkVel[j + 1] -= 6.5 * dt;
      for (let a = 0; a < 3; a++) { this.sparkPos[j + a] += this.sparkVel[j + a] * dt; this.sparkCol[j + a] = this.sparkTint[j + a] * k * 1.6; }
    }
    this.sparks.geometry.attributes.position.needsUpdate = this.sparks.geometry.attributes.color.needsUpdate = true;

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i], m = s.m.material as THREE.MeshStandardMaterial;
      s.t -= dt; s.v.y -= 7 * dt; s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
      m.emissiveIntensity = Math.max(0, s.t) * 2; s.m.scale.multiplyScalar(Math.exp(-2.2 * dt));
      if (s.t <= 0) { s.m.removeFromParent(); m.dispose(); this.shards.splice(i, 1); }
    }
  }

  private drawBillets(run: ForgeRun | null, t: number): void {
    for (const b of this.billets) b.root.visible = b.mark.visible = b.ring.visible = false;
    if (!run) return;
    const used = [0, 0];
    for (const n of run.notes) {
      const left = n.t - t;
      if (left > FORGE.approach) break;
      if (left < -0.3 || (n.verdict && n.verdict !== 'missed')) continue;
      const b = this.billets[used[n.hand]++ * 2 + n.hand];
      if (!b) continue;
      const c = cellAt(n.col, n.row), far = Math.min(1, left / FORGE.approach), z = -left * SPEED;
      // Out of the coals low and in the middle, spreading to their places well before they arrive.
      const spread = 1 - THREE.MathUtils.smoothstep(far, 0.45, 1) * 0.75;
      b.root.visible = true;
      b.root.position.set(c.x * spread, 1.05 + (c.y - 1.05) * spread, z);
      b.root.rotation.z = TURN[n.dir]; b.root.scale.setScalar(THREE.MathUtils.smoothstep(1 - far, 0, 0.1));
      (b.body.material as THREE.MeshStandardMaterial).emissiveIntensity = n.verdict ? 0.05 : 0.55;
      (b.face.material as THREE.MeshBasicMaterial).color.setScalar(n.verdict ? 0.25 : 1.5);
      if (left > 0.75 || left < 0) continue;
      // Where it will land, and a ring that closes on the beat.
      const k = left / 0.75;
      for (const m of [b.mark, b.ring]) { m.visible = true; m.position.set(c.x, c.y, 0.01); }
      (b.mark.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
      (b.ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8; b.ring.scale.setScalar(1 + k * 1.25);
    }
  }
  private drawBars(run: ForgeRun | null, t: number): void {
    const beat = run?.song.beat ?? 1, first = Math.ceil(t / beat);
    this.bars.forEach((m, i) => {
      const n = first + i, left = n * beat - t;
      m.visible = !!run && left < FORGE.approach && n * beat <= run.song.length;
      if (!m.visible) return;
      m.position.set(0, 0.385, -left * SPEED - 0.62);
      (m.material as THREE.MeshBasicMaterial).opacity = (n % 4 ? 0.22 : 0.7) * Math.min(1, (FORGE.approach - left) * 4);
    });
  }
  private moveHammer(h: Hammer, dt: number): void {
    const p = h.root.position, was = p.clone();
    if (h.swing) {
      h.swing.t += dt;
      const k = Math.min(1, h.swing.t / 0.1);
      p.lerpVectors(h.swing.from, h.swing.to, 1 - (1 - k) * (1 - k));
      if (h.swing.t > 0.16) h.swing = null;
    } else {
      h.led -= dt;
      p.lerp(h.led > 0 ? h.at : h.rest, 1 - Math.exp(-(h.led > 0 ? 60 : 9) * dt));
    }
    // Lean into the swing; at rest, lie outwards.
    const vx = dt > 0 ? (p.x - was.x) / dt : 0, vy = dt > 0 ? (p.y - was.y) / dt : 0, side = Math.sign(h.rest.x);
    h.lean += (Math.max(-1, Math.min(1, -vx * 0.09)) - side * 0.35 - h.lean) * (1 - Math.exp(-22 * dt));
    h.root.rotation.set(Math.max(-0.7, Math.min(0.9, vy * -0.05)) - 0.25, 0, h.lean);
    const fast = Math.hypot(vx, vy) > 2.5;
    if (fast) h.pts.unshift(p.clone()); else h.pts.splice(-2, 2);
    h.pts.length = Math.min(h.pts.length, 10);
    const pos = h.trail.geometry.attributes.position as THREE.BufferAttribute, col = h.trail.geometry.attributes.color as THREE.BufferAttribute, tint = side > 0 ? HOT : COLD, n = h.pts.length;
    h.trail.visible = n > 1;
    if (n > 1) for (let i = 0; i < 10; i++) {
      const a = h.pts[Math.min(i, n - 1)], b = h.pts[Math.min(i + 1, n - 1)] ?? a, q = h.pts[Math.max(0, Math.min(i, n - 1) - 1)];
      let nx = -(q.y - b.y), ny = q.x - b.x; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const f = Math.max(0, 1 - i / n), w = 0.075 * f;
      for (const s of [0, 1]) { const e = s ? w : -w; pos.setXYZ(i * 2 + s, a.x + nx * e, a.y + ny * e, a.z); col.setXYZ(i * 2 + s, tint.r * f, tint.g * f, tint.b * f); }
    }
    pos.needsUpdate = col.needsUpdate = true;
  }
  /** Clear away whatever the last heat left in the air. */
  reset(): void {
    for (const s of this.shards) { s.m.removeFromParent(); (s.m.material as THREE.Material).dispose(); }
    this.shards = []; this.sparkLife.fill(0); this.sparkCol.fill(0); this.heat.value = 0.3;
    for (const h of this.hammers) { h.swing = null; h.led = 0; h.root.position.copy(h.rest); }
  }
}
