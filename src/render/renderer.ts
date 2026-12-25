import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { TUNING } from '../data/tuning';
import { angleDiff, DEG } from '../sim/rng';
import type { Fighter, Limb, SimEvent, Zone } from '../sim/types';
import type { World } from '../sim/world';
import { Arena } from './arena';
import { BOSS_LOOK } from './folk';
import { SUN } from './scenery/air';
import { Gore, type GoreLevel } from './gore';
import { Governor } from './governor';
import { PRESETS, type Preset, type Quality } from './quality';
import { LIMB_LEN, Rig } from './rig';
import { Smithy } from './smithy';

const ZONE_Y: Record<Zone, number> = { head: 1.62, torso: 1.2, armL: 1.25, armR: 1.25, legL: 0.55, legR: 0.55 };
const MAX_CORPSES = 30;
/** What the camera must not pass through or behind: the well and its roof, the cart, the gibbet and its cage. */
const CAM_BLOCKERS = [{ x: 0, z: 0, r: 1.7, top: 3.05 }, { x: -7.5, z: 6, r: 1.9, top: 1.5 }, { x: 8, z: -6.5, r: 0.35, top: 5.1 }, { x: 9.8, z: -6.5, r: 0.5, top: 3.8 }];

interface View { rig: Rig; f: Fighter; x: number; z: number; yaw: number; px: number; pz: number; vx: number; vz: number; kit?: string; sink: number; hitX: number; hitZ: number; hitHeavy: boolean }
interface Spurt { view: View; limb: Limb; t: number }
interface Glint { s: THREE.Sprite; t: number }
const MAX_GLINTS = 12;

/** Final grade: desaturated earth tones where blood stays saturated, vignette, grain, hurt flash. Also the tone map, to save a pass. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, hurt: { value: 0 }, vig: { value: 0.55 }, low: { value: 0 }, focus: { value: 0 }, colour: { value: 0.42 }, sun: { value: new THREE.Vector3() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, hurt, vig, low, focus, colour; uniform vec3 sun; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float ab = (hurt * 0.006 + focus * 0.003) * dot(c, c) * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, vUv + c * ab).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - c * ab).b);
      // Shafts of light: smear the bright sky away from the sun. Only when it is in view.
      if (sun.z > 0.01) {
        vec2 to = (sun.xy - vUv) * 0.075; vec2 p = vUv + to * h(vUv * 531.0 + time); float shaft = 0.0;
        for (int i = 0; i < 10; i++) { vec3 s = texture2D(tDiffuse, p).rgb; shaft += clamp(dot(s, vec3(0.4, 0.4, 0.2)) - 0.30, 0.0, 0.8) * (1.0 - float(i) * 0.07); p += to; }
        col += vec3(1.0, 0.62, 0.34) * shaft * 0.055 * sun.z * smoothstep(1.1, 0.1, length((sun.xy - vUv) * vec2(1.6, 1.0)));
      }
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // How "blood red" is this pixel? Keep those, drain the rest.
      float red = smoothstep(0.06, 0.3, col.r - max(col.g, col.b) * 1.25);
      float fire = smoothstep(0.5, 1.0, l) * step(col.b, col.r);
      float keep = max(red, fire * 0.8);
      col = mix(mix(vec3(l), col, colour), col * vec3(1.04, 0.92, 0.92), keep);
      col = mix(col, col * vec3(1.02, 0.99, 0.93), 0.6);
      col = (col - 0.18) * 1.06 + 0.18;
      float r = length(c * vec2(1.0, 0.82));
      col *= 1.0 - smoothstep(0.32, 0.95, r) * (vig + focus * 0.35);
      col = mix(col, vec3(0.32, 0.0, 0.0), smoothstep(0.25, 0.8, r) * (hurt * 0.55 + low * (0.25 + 0.1 * sin(time * 5.0))));
      col += (h(vUv * 800.0 + time) - 0.5) * (0.004 + 0.05 * min(l, 0.4));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

function glintTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,240,210,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 1.5;
  x.beginPath(); x.moveTo(0, 32); x.lineTo(64, 32); x.moveTo(32, 0); x.lineTo(32, 64); x.stroke();
  return new THREE.CanvasTexture(c);
}

export interface FrameOpts { yaw: number; pitch: number; lock: number; debugHitboxes: boolean; paused: boolean; menu: boolean; cam?: { pos: [number, number, number]; look: [number, number, number]; fov?: number } }

export class GameRenderer {
  three: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  readonly governor: Governor;
  private preset: Preset;
  private frames = 0;
  private arena: Arena;
  private view: RenderPass | null = null;
  private smithyRoom: Smithy | null = null;
  gore: Gore;
  private views = new Map<number, View>();
  private corpses: View[] = [];
  private spurts: Spurt[] = [];
  private glints: Glint[] = [];
  private glintPool: THREE.Sprite[] = [];
  private glintTex = glintTexture();
  private ring: THREE.Mesh;
  private lockRing: THREE.Mesh;
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[] = [];
  private debug = new THREE.Group();
  private focus = new THREE.Vector3(0, 1.4, -5);
  private boom = 4.5;
  private camYaw = 0;
  private trauma = 0;
  private hurt = 0;
  private fin = 0;
  private time = 0;
  private sunAt = new THREE.Vector3();
  private menuAngle = 0;
  private flash: THREE.PointLight;
  /** A different village every visit. */
  private crowdSeed = (Math.random() * 1e9) | 0;

  constructor(canvas: HTMLCanvasElement, quality: Quality, rung = 0) {
    const preset = (this.preset = PRESETS[quality]);
    this.governor = new Governor(rung);
    this.three = new THREE.WebGLRenderer({ canvas, antialias: !preset.post, // with post-processing the canvas only ever receives one flat quad
      powerPreference: 'high-performance' });
    this.three.shadowMap.enabled = preset.shadows > 0;
    this.three.shadowMap.autoUpdate = false;
    this.three.shadowMap.type = THREE.PCFShadowMap;
    this.three.toneMapping = THREE.ACESFilmicToneMapping;
    this.three.toneMappingExposure = 1.15;
    this.arena = new Arena(this.scene, preset, this.three);
    this.gore = new Gore(this.scene);

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 28), new THREE.MeshBasicMaterial({ color: 0xd8d2c0, transparent: true, opacity: 0.3, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false;
    this.lockRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 4), new THREE.MeshBasicMaterial({ color: 0xb01018, transparent: true, opacity: 0.85, depthWrite: false }));
    this.lockRing.rotation.x = -Math.PI / 2; this.lockRing.visible = false;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 2 * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(14 * 2 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < 13; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false;
    this.flash = new THREE.PointLight(0xfff0d0, 0, 8, 2);
    this.scene.add(this.ring, this.lockRing, this.trail, this.debug, this.flash);

    if (preset.post) {
      const c = (this.composer = new EffectComposer(this.three));
      c.addPass((this.view = new RenderPass(this.scene, this.camera)));
      c.addPass((this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 1.25)));
      c.addPass((this.grade = new ShaderPass(GradeShader)));
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Physics loads in the background: the title screen should not wait on most of the download. */
  init(): Promise<void> { this.gore.init().catch((e) => console.warn('Physics unavailable; limbs will not fly.', e)); return Promise.resolve(); }
  setGore(level: GoreLevel): void { this.gore.level = level; }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio, this.preset.pixelRatio) * this.governor.rung.scale;
    this.three.setPixelRatio(ratio); this.three.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio); this.composer?.setSize(w, h);
    if (this.bloom) this.bloom.enabled = this.governor.rung.bloom;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.smithyRoom?.resize(w / h);
  }

  /** Tell the renderer how long the last frame really took, so it can trade sharpness for speed. */
  pace(ms: number): boolean {
    if (!this.governor.frame(ms)) return false;
    this.resize();
    return true;
  }

  /**
   * Draw one of everybody and everything while the loading screen is still up, so that their shaders are
   * ready. Otherwise each is compiled the first time it is seen, which is a visible hitch mid-fight.
   */
  async warmUp(): Promise<void> {
    const looks = ['knight', 'mob', 'mob', 'farmhand', 'woodcutter', 'foreman', ...Object.keys(BOSS_LOOK)];
    const rigs = looks.map((look, i) => {
      const r = new Rig(look, look === 'knight' ? 'ArmingSword' : null, { seed: i * 7919, shield: look === 'knight' ? 'HeaterShield' : undefined });
      r.root.position.set((i - looks.length / 2) * 0.8, 0, 0); r.setDetail(0, i % 2 === 0);
      this.scene.add(r.root);
      return r;
    });
    const glint = this.takeGlint(), limb = rigs[1].detachLimb('armL'); // a loose limb is drawn differently from one still attached
    this.scene.add(glint); if (limb) this.scene.add(limb);
    const marks = [this.ring, this.lockRing, this.trail], shown = marks.map((m) => m.visible);
    for (const m of marks) m.visible = true;
    this.camera.position.set(0, 1.5, 9); this.camera.lookAt(0, 1, 0); this.camera.updateMatrixWorld();
    // Shaders differ between drawing to the screen and to a buffer, so compile for the one that will be used.
    if (this.composer) this.three.setRenderTarget(this.composer.readBuffer);
    try { await this.three.compileAsync(this.scene, this.camera); } finally { this.three.setRenderTarget(null); }
    this.draw(0);
    marks.forEach((m, i) => { m.visible = shown[i]; });
    glint.removeFromParent(); this.glintPool.push(glint);
    limb?.removeFromParent(); limb?.traverse((o) => { if (o.userData.owned) (o as THREE.Mesh).geometry.dispose(); });
    for (const r of rigs) r.dispose();
  }

  private draw(dt: number): void {
    this.three.shadowMap.needsUpdate = this.frames++ % Math.max(this.preset.shadowEvery, this.governor.rung.shadowEvery) === 0;
    if (this.composer) this.composer.render(dt); else this.three.render(this.scene, this.camera);
  }

  // ---------------------------------------------------------------- views

  private makeView(f: Fighter, kit?: string): View {
    const knight = f.def.look === 'knight', shield = f.shield ? BOSS_LOOK[f.def.look]?.shield ?? 'HeaterShield' : undefined;
    const rig = new Rig(f.elite ? 'foreman' : f.def.look, f.weapon?.model ?? null, { scale: knight ? 1.04 : f.elite ? 1.1 : 1, kit, shield, seed: (f.id * 2654435761 + this.crowdSeed) >>> 0 });
    this.scene.add(rig.root);
    const v: View = { rig, f, x: f.x, z: f.z, yaw: f.facing, px: f.x, pz: f.z, vx: 0, vz: 0, kit, sink: 0, hitX: 0, hitZ: 1, hitHeavy: false };
    rig.root.position.set(f.x, 0, f.z); rig.root.rotation.y = f.facing;
    return v;
  }

  /** The close-up model goes to the nearest few, and to at most one newcomer a frame: building one takes a while. */
  private pickDetail(): void {
    const near: { rig: Rig; d: number; key: number }[] = [];
    for (const { rig, x, z, f } of this.views.values()) {
      if (rig.alwaysFull || rig.ragdoll || f.state === 'gone') continue;
      const d = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
      near.push({ rig, d, key: d - (rig.full ? 1 : 0) }); // whoever has it keeps it unless clearly further off
    }
    near.sort((a, b) => a.key - b.key);
    let built = false;
    near.forEach(({ rig, d }, i) => {
      const allow = i < this.preset.detailed && (rig.hasFull || !built), had = rig.hasFull;
      rig.setDetail(d, allow);
      if (!had && rig.hasFull) built = true;
    });
  }

  private syncViews(world: World, dt: number, lock: number): void {
    const live = new Set<number>();
    for (const f of world.fighters) {
      live.add(f.id);
      let v = this.views.get(f.id);
      if (v && v.rig.ragdoll && f.state !== 'dead') { v.rig.dispose(); this.views.delete(f.id); v = undefined; } // back from the dead (retry)
      if (v && f === world.knight && (v.kit !== world.kitId || (f.weapon && !v.rig.weapon && f.limbs.armR.state === 'ok') || (f.limbs.head.state === 'ok' && !v.rig.hasLimb('head')) || this.knightNeedsLimbs(v, f))) {
        // New kit, or the barber-surgeon has been: rebuild the knight.
        v.rig.dispose(); this.views.delete(f.id); v = undefined;
      }
      if (!v) { v = this.makeView(f, f === world.knight ? world.kitId : undefined); this.views.set(f.id, v); }
      v.rig.root.visible = f.state !== 'gone';
      const k = 1 - Math.exp(-28 * dt);
      v.px = v.x; v.pz = v.z;
      v.x += (f.x - v.x) * k; v.z += (f.z - v.z) * k;
      v.yaw += angleDiff(f.facing, v.yaw) * (1 - Math.exp(-22 * dt));
      v.rig.root.position.set(v.x, 0, v.z);
      v.rig.root.rotation.y = v.yaw;
      if (dt > 0) { v.vx = (v.x - v.px) / dt; v.vz = (v.z - v.pz) / dt; }
      // Ground velocity in the fighter's own frame drives the stride: forward, backward or sideways.
      const walking = f.state === 'idle' || f.state === 'block';
      const c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
      const fwd = walking ? v.vx * sn + v.vz * c : 0, side = walking ? v.vx * c - v.vz * sn : 0;
      // Eyes on the enemy: peasants watch the knight, the knight watches his target.
      const tid = f.team === 1 ? (f.ai?.mode === 'flee' || f.ai?.mode === 'cower' ? 0 : world.knight.id) : lock || f.softTarget;
      const tv = tid ? this.views.get(tid) : undefined;
      v.rig.lookAt = tv ? (v.rig.lookAt ?? new THREE.Vector3()).set(tv.x, 1.6 * tv.rig.scale, tv.z) : null;
      v.rig.update(f, dt, fwd, side);
      v.rig.setBlood(f.blood);
    }
    this.pickDetail();
    for (const [id, v] of this.views) {
      if (live.has(id)) continue;
      this.views.delete(id);
      if (v.f.state === 'dead') { this.corpses.push(v); } else v.rig.dispose();
    }
    while (this.corpses.length > MAX_CORPSES) this.corpses.shift()!.rig.dispose();
    for (const c of this.corpses) c.rig.update(c.f, dt);
  }
  private knightNeedsLimbs(v: View, f: Fighter): boolean {
    for (const l of ['armL', 'armR', 'legL', 'legR'] as Limb[]) if (f.limbs[l].state === 'ok' && !v.rig.hasLimb(l)) return true;
    return false;
  }

  clearField(): void {
    for (const c of this.corpses) c.rig.dispose();
    this.corpses = [];
    this.gore.clear();
  }

  // ---------------------------------------------------------------- events

  handle(e: SimEvent, world: World): void {
    const v = 'id' in e ? this.views.get(e.id) : undefined;
    switch (e.t) {
      case 'hit': {
        const y = ZONE_Y[e.zone] * (v?.rig.scale ?? 1);
        const cut = e.type === 'cut' ? 1 : e.type === 'pierce' ? 0.7 : 0.45;
        this.gore.spray(e.x, y, e.z, e.dirX, e.dirZ, Math.min(46, 6 + e.dmg * 0.7) * cut, e.heavy ? 6 : 4);
        if (e.killed) { this.gore.spray(e.x, y, e.z, e.dirX, e.dirZ, 30, 3); this.gore.decal(e.x + e.dirX * 0.4, e.z + e.dirZ * 0.4, 0.7, 1.3); }
        else if (Math.random() < 0.6) this.gore.decal(e.x + e.dirX * 0.8, e.z + e.dirZ * 0.8, 0.4 + Math.random() * 0.5);
        const knight = e.id === world.knight.id || e.by === world.knight.id;
        if (knight) this.trauma = Math.min(1, this.trauma + (e.heavy ? 0.5 : 0.28) + (e.killed ? 0.12 : 0));
        if (e.id === world.knight.id) this.hurt = Math.min(1, this.hurt + 0.35 + e.dmg / 40);
        if (v) { v.hitX = e.dirX; v.hitZ = e.dirZ; v.hitHeavy = e.heavy; if (!e.killed) v.rig.flinch(e.dirX, e.dirZ, (e.heavy ? 1.3 : 0.8) * Math.min(1.4, 0.5 + e.dmg / 25)); }
        break;
      }
      case 'sever': if (v) this.sever(v, e.limb, e.dirX, e.dirZ, e.force); break;
      case 'drop':
        if (v && e.what === 'weapon' && v.rig.weapon?.parent) this.flingItem(v, 'weapon', 0, 0);
        if (v && e.what === 'shield' && v.rig.shield?.parent) this.flingItem(v, 'shield', 0, 0);
        break;
      case 'armourBreak':
        if (v) {
          const helm = v.rig.breakArmour(e.piece);
          if (helm) this.gore.fling(helm, -0.28, 0.13, new THREE.Vector3((Math.random() - 0.5) * 3, 4, (Math.random() - 0.5) * 3));
          this.trauma = Math.min(1, this.trauma + 0.3);
        }
        break;
      case 'bark': v?.rig.shout(1.4); if (v && v.f.state === 'idle' && !v.f.ai?.hasToken && v.f.ai?.mode === 'ring' && Math.random() < 0.6) v.rig.play('Jeer'); break;
      case 'wave': if (e.phase === 'cleared' || e.phase === 'victory') this.views.get(world.knight.id)?.rig.play('Victory'); break;
      case 'windup':
        // A red glint means the shield will not help.
        if (v && v.f.team === 1 && (v.rig.weapon || v.f.def.boss)) { const m = v.f.move, red = m?.unblockable || m?.guardBreak; this.glint(v, red ? 1.7 : v.f.def.boss ? 1 : 0.7, red ? 0xff3020 : 0xfff2d8); }
        break;
      case 'parry': {
        const a = this.views.get(e.by);
        if (v) { this.glint(v, 1.6, 0xffffff, true); v.rig.play('Parry'); }
        if (a && v) { this.flash.position.set((a.x + v.x) / 2, 1.3, (a.z + v.z) / 2); this.flash.intensity = 40; }
        this.trauma = Math.min(1, this.trauma + 0.35);
        break;
      }
      case 'block': {
        const a = this.views.get(e.by);
        if (v) this.glint(v, 0.9, 0xffe0b0, true);
        if (v && a) { const d = Math.hypot(v.x - a.x, v.z - a.z) || 1; v.rig.flinch((v.x - a.x) / d, (v.z - a.z) / d, e.broke ? 0.9 : 0.4); if (!e.broke) v.rig.play('BlockHit'); }
        this.trauma = Math.min(1, this.trauma + (e.broke ? 0.45 : 0.2));
        break;
      }
      case 'death':
        if (v && v.f.team === 1 && v.rig.weapon?.parent && Math.random() < 0.7) this.flingItem(v, 'weapon', 0, 0);
        if (v) this.ragdoll(v);
        break;
      case 'knockdown': this.trauma = Math.min(1, this.trauma + 0.12); break;
    }
  }

  private flingItem(v: View, what: 'weapon' | 'shield', dx: number, dz: number): void {
    const o = v.rig[what];
    if (!o) return;
    v.rig[what] = null;
    this.gore.fling(o, what === 'weapon' ? -v.rig.tip : 0.1, what === 'weapon' ? 0.045 : 0.12, new THREE.Vector3(dx * 2 + (Math.random() - 0.5) * 2, 2 + Math.random() * 2, dz * 2 + (Math.random() - 0.5) * 2));
  }

  private sever(v: View, limb: Limb, dirX: number, dirZ: number, force: number): void {
    const gory = this.gore.level !== 'off', g = v.rig.detachLimb(limb, gory);
    if (!g) return;
    if (limb === 'armR') this.flingItem(v, 'weapon', dirX, dirZ);
    if (limb === 'armL') this.flingItem(v, 'shield', dirX, dirZ);
    const up = limb === 'head' ? 5.5 : 3.5;
    const vel = new THREE.Vector3(dirX * 3.5 * force + (Math.random() - 0.5) * 2.5, up + Math.random() * 2, dirZ * 3.5 * force + (Math.random() - 0.5) * 2.5);
    if (!gory) return;
    this.gore.fling(g, (limb === 'head' ? -1 : 1) * LIMB_LEN[limb] * v.rig.scale, limb === 'head' ? 0.11 : 0.06, vel, 1);
    this.spurts.push({ view: v, limb, t: limb === 'head' ? 2.2 : 3.2 });
    this.trauma = Math.min(1, this.trauma + 0.2);
  }

  /** The body goes limp and falls the way the blow sent it. Falls back to the death pose until physics has loaded. */
  private ragdoll(v: View): void {
    const R = this.gore.R, w = this.gore.physics;
    if (!R || !w || v.rig.ragdoll) return;
    const push = (v.hitHeavy ? 4.2 : 2.8) * (v.f.elite || v.f.def.boss ? 0.6 : 1);
    const r = v.rig.startRagdoll(R, w, new THREE.Vector3(v.vx * 0.8, 0, v.vz * 0.8), new THREE.Vector3(v.hitX * push, 1.2, v.hitZ * push));
    this.gore.addRagdoll(r);
  }

  /**
   * Glints are kept and reused. Throwing the last one away would also throw away its shader, to be compiled
   * again at the next parry.
   */
  private takeGlint(): THREE.Sprite {
    return this.glintPool.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glintTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false, transparent: true }));
  }
  private dropGlint(i: number): void {
    const { s } = this.glints.splice(i, 1)[0];
    s.removeFromParent(); this.glintPool.push(s);
  }

  private glint(v: View, size: number, color: number, atHand = false): void {
    if (this.glints.length >= MAX_GLINTS) this.dropGlint(0);
    const s = this.takeGlint();
    s.material.color.set(color); s.material.opacity = 1; s.material.rotation = 0;
    const onShield = atHand && !!v.rig.shield;
    const p = new THREE.Vector3(0, onShield ? 0 : v.rig.tip * (atHand ? 0.35 : 0.8), 0);
    (onShield ? v.rig.shield! : v.rig.weapon ?? v.rig.bones.RightHand).localToWorld(p);
    s.position.copy(p); s.scale.setScalar(size);
    this.scene.add(s);
    this.glints.push({ s, t: 0.32 });
  }

  // ---------------------------------------------------------------- frame

  frame(world: World, dt: number, simDt: number, o: FrameOpts): void {
    this.time += dt;
    this.syncViews(world, simDt, o.lock);
    const kv = this.views.get(world.knight.id)!;
    const k = world.knight;

    // Arterial sprays pulse from fresh stumps.
    const tmp = new THREE.Vector3();
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i];
      s.t -= simDt;
      if (s.t <= 0) { this.spurts.splice(i, 1); continue; }
      const pulse = Math.sin(s.t * 14) > 0.2;
      if (pulse && Math.random() < 0.8) {
        s.view.rig.stumpPosition(s.limb, tmp);
        const out = s.limb === 'armL' ? 1 : s.limb === 'armR' ? -1 : 0, yaw = s.view.yaw;
        this.gore.spray(tmp.x, tmp.y, tmp.z, Math.cos(yaw) * out * 0.6, -Math.sin(yaw) * out * 0.6, s.limb === 'head' ? 4 : 2, s.limb === 'head' ? 2.5 : 3.5);
      }
    }
    this.gore.update(simDt);
    for (let i = this.glints.length - 1; i >= 0; i--) {
      const g = this.glints[i];
      g.t -= dt;
      g.s.material.opacity = Math.max(0, g.t / 0.32);
      g.s.material.rotation += dt * 3;
      if (g.t <= 0) this.dropGlint(i);
    }
    this.flash.intensity *= Math.exp(-18 * dt);

    // Soft-target mark at their feet; lock-on mark when hard-locked.
    const st = this.views.get(k.softTarget), lt = this.views.get(o.lock);
    this.ring.visible = !!st && !lt && world.wave.phase === 'fight' && !o.menu;
    if (st) { this.ring.position.set(st.x, 0.03, st.z); this.ring.scale.setScalar(st.rig.scale); }
    this.lockRing.visible = !!lt && world.wave.phase !== 'intro';
    if (lt) { this.lockRing.position.set(lt.x, 0.035, lt.z); this.lockRing.rotation.z += dt * 1.5; }

    this.updateTrail(kv, k);
    this.updateDebug(world, o.debugHitboxes);
    this.updateCamera(world, kv, dt, o);
    this.arena.update(dt, this.camera.position, this.three.getPixelRatio());

    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    if (this.grade) {
      const u = this.grade.uniforms;
      u.time.value = this.time; u.hurt.value = this.hurt; u.focus.value = this.fin;
      u.low.value = k.hp < k.maxHp * 0.3 && k.state !== 'dead' ? 1 : 0;
      // Closed helms narrow the view.
      u.vig.value = world.kitId === 'plate' ? 0.9 : 0.55;
      // Where the sun is on screen, and how squarely the camera faces it.
      const facing = this.camera.getWorldDirection(this.sunAt).dot(SUN);
      this.sunAt.copy(SUN).multiplyScalar(100).add(this.camera.position).project(this.camera);
      (u.sun.value as THREE.Vector3).set(this.sunAt.x * 0.5 + 0.5, this.sunAt.y * 0.5 + 0.5, THREE.MathUtils.smoothstep(facing, 0.35, 0.8));
    }
    this.draw(dt);
  }

  /** The room behind the forge. Built the first time somebody goes in. */
  get smithy(): Smithy {
    if (!this.smithyRoom) { this.smithyRoom = new Smithy(this.arena, this.scene.environment, this.preset.lush); this.smithyRoom.resize(window.innerWidth / window.innerHeight); }
    return this.smithyRoom;
  }
  /** Draw the smithy instead of the battlefield. */
  forgeFrame(dt: number): void {
    const s = this.smithy;
    this.time += dt; this.arena.time.value += dt;
    if (!this.composer) { this.three.render(s.scene, s.camera); return; }
    const u = this.grade!.uniforms;
    u.time.value = this.time; u.hurt.value = u.focus.value = u.low.value = 0; u.vig.value = 0.45; u.colour.value = 0.9; (u.sun.value as THREE.Vector3).set(0, 0, 0);
    this.view!.scene = s.scene; this.view!.camera = s.camera;
    this.composer.render(dt);
    this.view!.scene = this.scene; this.view!.camera = this.camera; u.colour.value = 0.42;
  }

  private updateTrail(kv: View, k: Fighter): void {
    const blade = kv.rig.weapon;
    const swinging = k.state === 'attack' && k.phase === 'active' && !!blade?.parent && !k.move?.reach;
    const N = 14;
    if (swinging && blade) {
      const a = blade.localToWorld(new THREE.Vector3(0, kv.rig.tip * 0.35, 0)), b = blade.localToWorld(new THREE.Vector3(0, kv.rig.tip, 0));
      this.trailPts.unshift(a, b);
    } else if (this.trailPts.length) this.trailPts.splice(-2, 2);
    this.trailPts.length = Math.min(this.trailPts.length, N * 2);
    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute, col = this.trail.geometry.attributes.color as THREE.BufferAttribute;
    const n = this.trailPts.length / 2;
    for (let i = 0; i < N; i++) {
      const j = Math.min(i, n - 1), f = n > 1 ? Math.max(0, 1 - i / n) * 0.3 : 0;
      for (let s = 0; s < 2; s++) {
        const p = n > 0 ? this.trailPts[j * 2 + s] : this.focus;
        pos.setXYZ(i * 2 + s, p.x, p.y, p.z);
        col.setXYZ(i * 2 + s, f * (s ? 1 : 0.3), f * (s ? 0.95 : 0.28), f * (s ? 0.85 : 0.25));
      }
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.trail.visible = n > 1;
  }

  private updateDebug(world: World, on: boolean): void {
    for (const c of [...this.debug.children]) { c.removeFromParent(); (c as THREE.Line).geometry.dispose(); }
    if (!on) return;
    const line = (pts: THREE.Vector3[], color: number) => this.debug.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, depthTest: false, fog: false })));
    for (const f of world.fighters) {
      if (f.state === 'gone') continue;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) pts.push(new THREE.Vector3(f.x + Math.sin((i / 20) * 6.283) * f.def.radius, 0.06, f.z + Math.cos((i / 20) * 6.283) * f.def.radius));
      line(pts, f.state === 'dead' ? 0x444444 : f.invuln ? 0x44aaff : f.ai?.hasToken ? 0xff4444 : 0x44ff66);
      if (f.state === 'attack' && f.move) {
        const r = world.reachOf(f, f.move), half = (f.move.arc / 2) * DEG, arc: THREE.Vector3[] = [new THREE.Vector3(f.x, 0.08, f.z)];
        for (let i = 0; i <= 14; i++) { const a = f.facing - half + (i / 14) * half * 2; arc.push(new THREE.Vector3(f.x + Math.sin(a) * r, 0.08, f.z + Math.cos(a) * r)); }
        arc.push(arc[0]);
        line(arc, f.phase === 'active' ? 0xff2222 : f.phase === 'windup' ? 0xffcc22 : 0x666666);
      }
    }
    for (const ob of world.obstacles) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) pts.push(new THREE.Vector3(ob.x + Math.sin((i / 20) * 6.283) * ob.r, 0.06, ob.z + Math.cos((i / 20) * 6.283) * ob.r));
      line(pts, 0x8888ff);
    }
  }

  // ---------------------------------------------------------------- camera

  /** Over-the-shoulder camera: damped follow, crowd pull-back, palisade avoidance, shake, lock-on framing. */
  private updateCamera(world: World, kv: View, dt: number, o: FrameOpts): void {
    const k = world.knight;
    const R = TUNING.arenaRadius;
    if (o.cam) { // fixed camera for the model gallery
      this.camera.position.set(...o.cam.pos); this.camera.lookAt(...o.cam.look);
      if (o.cam.fov && this.camera.fov !== o.cam.fov) { this.camera.fov = o.cam.fov; this.camera.updateProjectionMatrix(); }
      return;
    }
    if (o.menu) { // slow orbit behind the title screen
      this.menuAngle += dt * 0.07;
      const a = this.menuAngle + 2.6;
      this.camera.position.set(kv.x + Math.sin(a) * 3.4, 1.25, kv.z + Math.cos(a) * 3.4);
      this.camera.lookAt(kv.x - Math.cos(a) * 0.9, 1.3, kv.z + Math.sin(a) * 0.9);
      this.camYaw = o.yaw;
      return;
    }
    const fk = 1 - Math.exp(-11 * dt);
    this.focus.x += (kv.x - this.focus.x) * fk; this.focus.z += (kv.z - this.focus.z) * fk;
    const downY = k.state === 'down' || k.state === 'dead' ? 0.7 : k.crippled ? 1.0 : 1.5;
    this.focus.y += (downY - this.focus.y) * (1 - Math.exp(-5 * dt));
    this.fin += ((k.state === 'finishing' ? 1 : 0) - this.fin) * (1 - Math.exp(-(k.state === 'finishing' ? 3.5 : 6) * dt));

    let crowd = 0;
    for (const f of world.fighters) if (f.team === 1 && f.state !== 'dead' && f.state !== 'gone' && Math.hypot(f.x - k.x, f.z - k.z) < 7) crowd++;
    const yaw = o.yaw + this.fin * 0.75, pitch = o.pitch * (1 - this.fin * 0.5);
    this.camYaw = yaw;
    let dist = (4.5 + Math.min(1.9, crowd * 0.13)) * (1 - this.fin * 0.38);
    const fx = Math.sin(yaw) * Math.cos(pitch), fy = -Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw); // camera right
    const shoulder = 0.6 * (1 - this.fin);
    const at = (d: number, out: THREE.Vector3) => out.set(this.focus.x - fx * d + rx * shoulder, this.focus.y - fy * d + 0.25, this.focus.z - fz * d + rz * shoulder);
    const p = new THREE.Vector3();
    // Stay inside the palisade and above the mud, and never let the well, the cart or the gibbet
    // come between the camera and the knight: shorten the boom to just in front of them.
    const inside = (q: THREE.Vector3) => Math.hypot(q.x, q.z) > R + 0.2 || q.y < 0.35 || CAM_BLOCKERS.some((b) => q.y < b.top && Math.hypot(q.x - b.x, q.z - b.z) < b.r);
    const q = new THREE.Vector3();
    for (let k = 1; k <= 12; k++) {
      at((dist * k) / 12, q);
      if (inside(q)) { dist = Math.max(0.9, (dist * (k - 1)) / 12 - 0.1); break; }
    }
    // Pull in fast, let out slowly, so the camera never pops back through a post.
    this.boom = dist < this.boom ? dist + (this.boom - dist) * Math.exp(-25 * dt) : dist + (this.boom - dist) * Math.exp(-2.5 * dt);
    at(this.boom, p);
    p.y = Math.max(0.35, p.y);
    this.camera.position.copy(p);
    this.camera.lookAt(this.focus.x + fx * 4 + rx * shoulder, this.focus.y + fy * 4 + 0.15, this.focus.z + fz * 4 + rz * shoulder);
    // Shake: trauma squared, so small hits barely register and big ones land.
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const s = this.trauma * this.trauma, t = this.time * 38;
    this.camera.rotation.x += Math.sin(t * 1.1) * 0.02 * s; this.camera.rotation.y += Math.sin(t * 1.37 + 2) * 0.02 * s; this.camera.rotation.z += Math.sin(t * 0.93 + 4) * 0.025 * s;
    this.stage(world, dt);
    const fov = 58 + (k.sprinting ? 4 : 0) - this.fin * 10;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-6 * dt)); this.camera.updateProjectionMatrix(); }
  }

  private staged = 0;
  /** A boss's entrance: the camera goes to meet him, then swings back behind the knight. */
  private stage(world: World, dt: number): void {
    const b = world.boss, v = b && this.views.get(b.id), T = TUNING.boss.introTime;
    const on = !!v && world.wave.phase === 'intro' && world.wave.t < T - 0.9;
    this.staged = on && world.wave.t < 0.3 ? 1 : this.staged + ((on ? 1 : 0) - this.staged) * (1 - Math.exp(-4.5 * dt));
    if (!v || this.staged < 0.002) return;
    const s = v.rig.scale, t = world.wave.t, yaw = v.yaw + 0.62 - t * 0.09, d = (3.3 - t * 0.16) * s;
    const eye = new THREE.Vector3(v.x + Math.sin(yaw) * d, 0.95 * s, v.z + Math.cos(yaw) * d);
    // The name card fills the left of the screen, so he stands to the right of it.
    const side = this.camera.aspect > 1.1 ? 0.62 * s : 0;
    const look = new THREE.Vector3(v.x - Math.cos(yaw) * side, 1.2 * s, v.z + Math.sin(yaw) * side);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, look, this.camera.up));
    const k = this.staged * this.staged * (3 - 2 * this.staged);
    this.camera.position.lerp(eye, k); this.camera.quaternion.slerp(q, k);
  }

  /** World point to screen pixels, for HUD elements pinned to things in the world. */
  toScreen(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, behind: v.z > 1 };
  }
  rigOf(id: number): Rig | undefined { return this.views.get(id)?.rig; }
  viewPos(id: number): { x: number; z: number; scale: number } | null {
    const v = this.views.get(id);
    return v ? { x: v.x, z: v.z, scale: v.rig.scale } : null;
  }
  get yaw(): number { return this.camYaw; }
}
