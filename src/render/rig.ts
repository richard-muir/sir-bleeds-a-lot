import type * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Fighter, Limb } from '../sim/types';
import { library, type Build, type PartMesh } from './assets';
import { copyPose, layerUpper, mix, newPose, sample, turnHips, type Clip, type Pose } from './clips';
import { dress, Figure, type Worn } from './figure';
import { BOSS_LOOK, BREAKS, KNIGHT_FACE, KNIGHT_WEAR, rollPerson } from './folk';
import { BLOOD_LEVELS, material } from './materials';
import { Ragdoll, type RapierNS } from './ragdoll';

// One fighter on screen: a skeleton, the figure skinned to it, whatever is in the hands, and the
// animation. The simulation is the clock: each move's wind-up, strike and recovery are mapped onto the
// matching stretches of its authored clip, so the blade lands on the tick the sim says it does. On top
// of the clips go a few live touches: legs that follow the direction of travel, a flinch spring, eyes
// on the enemy, and the off hand held to the haft.

export const LIMB_LEN: Record<Limb, number> = { head: 0.24, armL: 0.62, armR: 0.62, legL: 0.9, legR: 0.9 };
/** Per limb: the joint it comes off at, the bone at its far end, its body segments, its stump. */
const CUT: Record<Limb, { joint: string; end: string; segs: string[]; stump: string }> = {
  head: { joint: 'Head', end: '', segs: ['Head'], stump: 'Neck' },
  armL: { joint: 'LeftArm', end: 'LeftHand', segs: ['LeftUpperArm', 'LeftForeArm'], stump: 'LeftShoulder' },
  armR: { joint: 'RightArm', end: 'RightHand', segs: ['RightUpperArm', 'RightForeArm'], stump: 'RightShoulder' },
  legL: { joint: 'LeftUpLeg', end: 'LeftFoot', segs: ['LeftThigh', 'LeftShin'], stump: 'LeftHip' },
  legR: { joint: 'RightUpLeg', end: 'RightFoot', segs: ['RightThigh', 'RightShin'], stump: 'RightHip' },
};

/** Sim move id -> clip. Peasant moves depend on what they are holding, so they are looked up by tool. */
export const MOVE_CLIP: Record<string, string> = {
  l1: 'Light1', l2: 'Light2', l3: 'Light3', heavy: 'Heavy', sweep: 'Sweep', breaker: 'ArmourBreaker', sprintAtk: 'RunAttack',
  dodgeAtk: 'DodgeAttack', riposte: 'Riposte', bash: 'ShieldBash', charge: 'ShieldCharge',
  // Boss knights share the clips, slowed to match their longer wind-ups.
  stab1: 'Riposte', stab2: 'Light2', stab3: 'ArmourBreaker', pin: 'ArmourBreaker', lunge: 'RunAttack', dagger: 'ShieldBash', betrayal: 'Riposte',
  maul1: 'Light1', maul2: 'Light2', smash: 'Heavy', slam: 'ShieldCharge',
};
const TOOL_ATTACK = { Fork: 'Fork_Thrust', Axe: 'Axe_Chop', Club: 'Club_Swing' };

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Critically damped spring toward a target. Exact for any dt, so a long frame never overshoots. */
function spring(x: number, v: number, target: number, w: number, dt: number): [number, number] {
  const y = x - target, e = Math.exp(-w * dt), tmp = (v + w * y) * dt;
  return [target + (y + tmp) * e, (v - w * tmp) * e];
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), DOWN = new THREE.Vector3(0, -1, 0);
let scratch: Pose[] | null = null;

export class Rig {
  root = new THREE.Group();
  bones: Record<string, THREE.Bone> = {};
  weapon: THREE.Object3D | null = null;
  shield: THREE.Object3D | null = null;
  /** Distance from grip to tip along the weapon's own +Y. */
  tip = 1;
  scale: number;
  /** Set by the renderer each frame: a world point to turn the head toward. */
  lookAt: THREE.Vector3 | null = null;
  ragdoll: Ragdoll | null = null;
  /** Distance to the camera, for picking the level of detail. */
  distance = 0;

  private list: THREE.Bone[];
  private build: Build;
  private skeleton: THREE.Skeleton;
  private figures: (Figure | null)[] = [null, null];
  private make: (lod: 0 | 1) => Figure;
  private lod: 0 | 1;
  private gone = new Set<string>();
  private lost = new Set<Limb>();
  private hidden = new Set<string>();
  /** Uses the knights' clips and full detail: the player, and boss knights. */
  private knight: boolean;
  /** Pieces of him that only show once the helm is off. */
  private under: string[] = [];
  private speaks: boolean;
  private larder: THREE.Object3D[] = [];
  private meal: THREE.Object3D | null = null;
  private sunk = 0;
  private set: 'Fork' | 'Axe' | 'Club' | 'Knight';
  private hand2 = 0;
  private lean = 0;
  private blood = 0;
  private settled = false;

  private pose = newPose();
  private from = newPose();
  private fade = 1;
  private fadeFor = 0.1;
  private tag = '';
  private phase = Math.random();
  private idleT = Math.random() * 2;
  private legYaw = 0;
  private backwards = false;
  private vf = 0; private vs = 0;
  private shot: { clip: string; t: number; rate: number } | null = null;
  private shoutT = 0;
  /** Additive hit reaction: an underdamped spring on the spine (x: pitch, z: roll). */
  private fl = { x: 0, vx: 0, z: 0, vz: 0 };
  private gaze = { yaw: 0, vy: 0, pitch: 0, vp: 0 };

  constructor(public look: string, weapon: string | null, opts: { scale?: number; kit?: string; shield?: string; seed?: number; lods?: boolean } = {}) {
    const L = library();
    const boss = BOSS_LOOK[look];
    this.knight = look === 'knight' || !!boss;
    this.speaks = look !== 'knight';
    const stumps = Object.values(CUT).map((c) => `Stump_${c.stump}_Body`), limbs = Object.values(CUT).map((c) => `Stump_${c.stump}_Limb`);
    for (const s of [...stumps, ...limbs]) this.hidden.add(s);
    let worn: (lod: 0 | 1) => Worn[], morphs: Record<string, number>;
    const wounds = (wear: Map<string, string>) => { for (const s of [...stumps, ...limbs]) wear.set(s, '#ffffff'); return wear; };
    if (boss) {
      this.build = L.build(boss.build);
      this.scale = boss.scale;
      this.under = Object.keys(boss.hair);
      for (const k of this.under) this.hidden.add(k);
      const wear = wounds(new Map(Object.entries(boss.wear))), face = new Map([...Object.entries(boss.face), ...Object.entries(boss.hair)]);
      const own = [...L.knight.filter((p) => !(p.item === 'Body' && p.seg === 'Head')), ...L.bosses];
      worn = () => [...dress(own, wear), ...dress(L.folk[0], face)];
      morphs = { Tucked: 1 };
    } else if (this.knight) {
      this.build = L.build('Knight');
      this.scale = opts.scale ?? 1;
      this.under = [...KNIGHT_FACE.keys()];
      for (const k of this.under) this.hidden.add(k);
      const wear = wounds(new Map((KNIGHT_WEAR[opts.kit ?? 'mail'] ?? KNIGHT_WEAR.mail).map((i) => [i, '#ffffff'])));
      // The bare head under the helm is a placeholder; a real face is borrowed from the village.
      const own = L.knight.filter((p: PartMesh) => !(p.item === 'Body' && p.seg === 'Head'));
      worn = () => [...dress(own, wear), ...dress(L.folk[0], KNIGHT_FACE)];
      morphs = { Tucked: 1 };
    } else {
      const who = rollPerson(look, opts.seed ?? 0);
      this.build = L.build(who.build);
      this.scale = (opts.scale ?? 1) * who.height;
      this.lean = THREE.MathUtils.degToRad(who.lean);
      wounds(who.wear);
      morphs = { ...who.morphs, Belly: Math.max(0, this.build.belly + who.morphs.Belly), Bust: this.build.bust, Hump: this.build.hump };
      const mail = who.wear.has('Torso_MailHauberk') ? dress(L.knight, new Map([['Torso_MailHauberk', '#ffffff']])) : [];
      worn = (lod) => [...dress(L.folk[lod], who.wear), ...mail];
    }

    this.list = L.bones.map((name, i) => { const b = new THREE.Bone(); b.name = name; b.position.copy(this.build.local[i]); b.quaternion.copy(L.restLocalQ[i]); this.bones[name] = b; return b; });
    this.list.forEach((b, i) => { (L.parent[i] < 0 ? this.root : this.list[L.parent[i]]).add(b); });
    this.skeleton = new THREE.Skeleton(this.list, this.build.inverse);
    this.make = (lod) => new Figure(worn(lod), this.build, this.skeleton, morphs, this.gone, this.hidden);
    this.lod = this.knight ? 0 : 1;
    this.show(this.lod);

    this.set = this.knight ? 'Knight' : 'Club';
    if (weapon) {
      this.weapon = this.prop(weapon, this.bones.RightHandSocket);
      const info = L.toolInfo[weapon];
      if (info) { this.set = info.clips; this.hand2 = info.hand2 ?? 0; }
    }
    if (opts.shield) this.shield = this.prop(opts.shield, this.bones.ShieldSocket);
    if (boss?.offhand) this.shield = this.prop(boss.offhand, this.bones.LeftHandSocket);
    if (boss?.larder) this.stock(boss.larder);
    this.root.scale.setScalar(this.scale);
  }

  private prop(name: string, socket: THREE.Object3D): THREE.Group {
    const g = new THREE.Group(), box = new THREE.Box3();
    for (const src of library().props[name] ?? []) {
      const m = new THREE.Mesh(src.geometry, material((src.material as THREE.Material).name, 0, false));
      m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale); m.updateMatrix();
      m.castShadow = m.receiveShadow = true;
      src.geometry.computeBoundingBox();
      box.union(src.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
      g.add(m);
    }
    // A big man's axe is the same axe.
    g.scale.setScalar(1 / this.scale);
    if (socket === this.bones.RightHandSocket) this.tip = box.max.y;
    socket.add(g);
    return g;
  }

  /** Hang joints of beef from the belt, by the bone, and keep one ready for the hand. */
  private stock(n: number): void {
    this.root.updateWorldMatrix(true, true);
    const hips = this.bones.Hips, at = hips.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < n; i++) {
      const a = [1.75, 2.3, -2.1][i % 3], g = this.prop('Haunch', this.root);
      g.position.set(at.x + Math.sin(a) * 0.31, at.y + 0.06, at.z + Math.cos(a) * 0.27);
      g.rotation.set(Math.PI + Math.cos(a) * 0.15, a, -Math.sin(a) * 0.12);
      hips.attach(g);
      this.larder.push(g);
    }
    this.meal = this.prop('Haunch', this.bones.LeftHandSocket);
    this.meal.visible = false;
  }
  /** Bring the joint in his left hand up to his mouth, and tear at it. */
  private feed(f: Fighter, out: number): void {
    const m = this.meal!, bite = Math.sin(f.stateT * 7), up = smooth(0.25, 0.7, f.stateT) * out;
    m.visible = up > 0.02;
    if (!m.visible) return;
    this.nudge(this.bones.Head, X, (0.12 + 0.1 * bite) * up);
    this.root.updateWorldMatrix(true, true);
    const head = this.bones.Head.getWorldPosition(new THREE.Vector3());
    const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(this.root.quaternion).multiplyScalar(this.scale);
    const mouth = head.clone().add(local(0, 0.075, 0.13)), fist = mouth.clone().add(local(0.2, -0.17 + 0.02 * bite, 0.2));
    this.reach(this.bones.LeftHand.getWorldPosition(new THREE.Vector3()).lerp(fist, up));
    m.parent!.updateWorldMatrix(true, false);
    const dir = mouth.sub(m.parent!.getWorldPosition(this._v)).normalize();
    m.quaternion.copy(m.parent!.getWorldQuaternion(this._p).invert()).multiply(this._q.setFromUnitVectors(Y, dir));
  }

  private show(lod: 0 | 1): void {
    let f = this.figures[lod];
    if (!f) {
      f = this.figures[lod] = this.make(lod);
      f.setBlood(this.blood);
      for (const m of f.meshes) this.root.add(m);
    }
    this.lod = lod;
    this.figures.forEach((x, i) => x?.setVisible(i === lod));
  }
  /** Close up, the full model; across the square, a third of the triangles. */
  setDetail(distance: number, allowFull: boolean): void {
    if (this.knight) return;
    const near = allowFull && distance < (this.lod === 0 ? 7.5 : 6);
    if (near !== (this.lod === 0)) this.show(near ? 0 : 1);
  }
  /** The player and the boss knights have only the full model. */
  get alwaysFull(): boolean { return this.knight; }
  get full(): boolean { return this.lod === 0; }
  /** Has the full model been built yet? */
  get hasFull(): boolean { return !!this.figures[0]; }
  private get figure(): Figure { return this.figures[this.lod]!; }
  private refresh(): void { for (const f of this.figures) f?.relist(); this.figures.forEach((f, i) => f?.setVisible(i === this.lod)); }

  // ---------------------------------------------------------------- damage

  setBlood(v: number): void {
    const lvl = Math.min(BLOOD_LEVELS - 1, Math.floor(v * BLOOD_LEVELS));
    if (lvl === this.blood) return;
    this.blood = lvl;
    for (const f of this.figures) f?.setBlood(lvl);
    for (const g of [this.weapon, this.shield]) g?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = material((m.material as THREE.Material).userData.base, lvl, false); });
  }

  /** A broken armour piece comes away. Helms are returned as loose objects for the gore system to throw. */
  breakArmour(piece: string): THREE.Object3D | null {
    const items = BREAKS[piece];
    if (!items) return null;
    let loose: THREE.Object3D | null = null;
    if (items[0].startsWith('Head_') && !this.lost.has('head')) {
      loose = this.looseHead((item) => items.includes(item));
      for (const k of this.under) this.hidden.delete(k);
    }
    for (const i of items) this.hidden.add(i);
    this.refresh();
    return loose;
  }

  private looseHead(want: (item: string, seg: string) => boolean): THREE.Group {
    this.root.updateWorldMatrix(true, true);
    const head = this.bones.Head, i = library().index.Head;
    const p = head.getWorldPosition(new THREE.Vector3()), q = head.getWorldQuaternion(new THREE.Quaternion()).multiply(library().restWorldQ[i].clone().invert());
    return this.loose(want, p, q);
  }
  private loose(want: (item: string, seg: string) => boolean, p: THREE.Vector3, q: THREE.Quaternion): THREE.Group {
    const g = this.figure.bake(want, new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)));
    g.position.copy(p); g.quaternion.copy(q);
    return g;
  }

  /**
   * Take a limb off. Returns a rigid copy, posed exactly as it was, whose origin is the joint: heads
   * stand up from it, arms and legs hang down (-Y). Null if the limb is already gone.
   */
  detachLimb(limb: Limb, gore = true): THREE.Group | null {
    if (this.lost.has(limb)) return null;
    this.lost.add(limb);
    const c = CUT[limb], cap = `Stump_${c.stump}_Limb`;
    const visible = (item: string, seg: string) => (c.segs.includes(seg) && !item.startsWith('Stump_') && !this.hidden.has(item)) || (gore && item === cap);
    let g: THREE.Group;
    if (limb === 'head') g = this.looseHead(visible);
    else {
      this.root.updateWorldMatrix(true, true);
      const p = this.bones[c.joint].getWorldPosition(new THREE.Vector3()), e = this.bones[c.end].getWorldPosition(new THREE.Vector3());
      g = this.loose(visible, p, new THREE.Quaternion().setFromUnitVectors(DOWN, e.sub(p).normalize()));
    }
    for (const s of c.segs) this.gone.add(s);
    if (gore) this.hidden.delete(`Stump_${c.stump}_Body`);
    this.refresh();
    return g;
  }
  hasLimb(limb: Limb): boolean { return !this.lost.has(limb); }
  stumpPosition(limb: Limb, out: THREE.Vector3): THREE.Vector3 { return this.bones[limb === 'head' ? 'Neck' : CUT[limb].joint].getWorldPosition(out); }

  /** A blow lands: rock the spine and head along the direction of the blow (world space). */
  flinch(dirX: number, dirZ: number, strength: number): void {
    const yaw = this.root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), lx = dirX * c - dirZ * s, lz = dirX * s + dirZ * c;
    this.fl.vx += lz * strength * 6; this.fl.vz -= lx * strength * 6;
    if (strength > 0.6 && !this.shot) this.play(Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'HitRight' : 'HitLeft') : 'HitFront');
  }
  /** A short clip over whatever the arms and chest are doing: a parry, a jeer, a knock. */
  play(clip: string, rate = 1): void { this.shot = { clip, t: 0, rate }; }
  shout(seconds: number): void { this.shoutT = seconds; }

  /** Hand the body to physics. `vel` is how it was moving, `push` the blow that killed it. */
  startRagdoll(R: RapierNS, world: RAPIER.World, vel: THREE.Vector3, push: THREE.Vector3): Ragdoll {
    this.ragdoll?.freeze();
    this.ragdoll = new Ragdoll(R, world, this.root, this.bones, this.build.rest, this.scale, this.lost, vel, push);
    for (const f of this.figures) f?.setBounds(5);
    this.figure.setShout(0.7);
    return this.ragdoll;
  }

  dispose(): void {
    this.ragdoll?.freeze();
    for (const f of this.figures) f?.dispose();
    this.skeleton.dispose();
    this.root.removeFromParent();
  }

  // ---------------------------------------------------------------- animation

  private clip(name: string): Clip { const c = library().clips[name]; if (!c) throw new Error(`No clip called ${name}`); return c; }

  /** Map the sim's progress through a move onto the clip, so wind-up, strike and recovery line up. */
  private moveTime(f: Fighter, c: Clip): number {
    const mv = f.move!, t = f.stateT, [h0, h1] = c.hit!;
    const ready = mv.chargeMax && c.charge ? c.charge : h0;
    if (f.phase === 'windup') return Math.min(1, t / mv.windup) * ready + (f.charge > 0 ? Math.sin(performance.now() * 0.06) * 0.006 * f.charge : 0);
    const a = t - mv.windup;
    if (a < mv.active) return lerp(ready, h1, a / mv.active);
    return h1 + (a - mv.active) * Math.min(1.45, (c.duration - h1) / mv.recovery);
  }

  /** Idle, walk and run, for any direction of travel. */
  private locomotion(f: Fighter, dt: number, out: Pose, s: Pose[]): void {
    const speed = Math.hypot(this.vf, this.vs) / this.scale, prefix = this.set === 'Knight' ? '' : `${this.set}_`;
    this.idleT += dt;
    sample(this.clip(`${prefix}Idle`), this.idleT, out);
    const moving = smooth(0.12, 0.8, speed);
    if (moving <= 0) { this.legYaw *= Math.exp(-10 * dt); return; }
    const flee = f.ai?.mode === 'flee';
    const walk = this.clip(`${prefix}Walk`), run = this.clip(flee ? 'Flee' : 'Run'), running = flee ? 1 : smooth(1.1, 3, speed);
    // Legs turn toward the direction of travel; past sideways they run backwards instead.
    const dir = Math.atan2(this.vs, this.vf);
    this.backwards = Math.abs(dir) > (this.backwards ? 1.5 : 1.85);
    const want = this.backwards ? wrap(dir + Math.PI) : dir;
    this.legYaw += wrap(want - this.legYaw) * (1 - Math.exp(-11 * dt));
    // The stride lengthens with speed, up to a point; after that the feet have to hurry.
    const stride = lerp(walk.duration * walk.speed!, run.duration * run.speed! * clamp(speed / run.speed!, 0.8, 1.3), running);
    this.phase += ((this.backwards ? -1 : 1) * speed * dt) / stride;
    const walkP = sample(walk, (this.phase + walk.stride) * walk.duration, s[0]), runP = sample(run, (this.phase + run.stride) * run.duration, s[1]);
    if (!this.knight && !flee) { // run with the legs, keep both hands on the pitchfork
      const legs = s[2]; copyPose(walkP, legs); mix(legs, runP, running); layerUpper(legs, walkP);
      turnHips(legs, this.legYaw, 0.2); mix(out, legs, moving);
    } else { mix(walkP, runP, running); turnHips(walkP, this.legYaw, 0.2); mix(out, walkP, moving); }
  }

  /** The pose the sim's state calls for right now. Returns a tag; a new tag starts a cross-fade of `fade` seconds. */
  private target(f: Fighter, dt: number, out: Pose, s: Pose[]): { tag: string; fade: number } {
    const t = f.stateT;
    const hold = (name: string, at: number, fade: number, tag = name) => { sample(this.clip(name), at, out); return { tag, fade }; };
    switch (f.state) {
      case 'attack': {
        const name = this.knight ? MOVE_CLIP[f.move!.id] ?? 'Light1' : TOOL_ATTACK[this.set as 'Fork'];
        const c = this.clip(name);
        sample(c, this.moveTime(f, c), out);
        if (f.crippled) this.kneel(out, s[0], t);
        return { tag: `attack${f.move!.id}${this.swings}`, fade: Math.min(0.12, f.move!.windup * 0.6) };
      }
      case 'act':
        if (f.act === 'yield') return hold('KneelHold', t, 0.35, 'yield');
        this.locomotion(f, dt, out, s);
        return { tag: 'move', fade: 0.2 };
      case 'dodge': {
        const fwd = Math.sin(f.facing) * f.dodgeX + Math.cos(f.facing) * f.dodgeZ, left = Math.cos(f.facing) * f.dodgeX - Math.sin(f.facing) * f.dodgeZ;
        const name = Math.abs(fwd) >= Math.abs(left) ? (fwd > 0 ? 'DodgeForward' : 'DodgeBack') : left > 0 ? 'DodgeLeft' : 'DodgeRight';
        return hold(name, (t / f.stateDur) * 0.44, 0.05);
      }
      case 'stagger': {
        const left = f.stateDur - t;
        if (f.stateDur > 0.9 && left < 0.4) return hold('StaggerRecover', 0.5 - left * 1.25, 0.12);
        return t < 0.52 ? hold('StaggerStart', t, 0.06) : hold('StaggerHold', t - 0.52, 0.12);
      }
      case 'down':
        if (f.crippled && f.team === 1 && !f.def.boss) { // drags himself along on his front
          hold('DeathForward', t * 1.5, 0.12);
          return { tag: 'crawl', fade: 0.12 };
        }
        return hold('DeathBack', t * 1.7, 0.08);
      case 'getup': return hold('KneelHold', t, 0.3, 'getup');
      case 'dead': case 'gone': return hold('DeathBack', t, 0.1);
      case 'finished': return hold('KneelHold', t, 0.3);
      case 'finishing': return hold('FinisherOverhead', t < 0.95 ? t * (0.86 / 0.95) : 0.86 + (t - 0.95), 0.14);
    }
    const ai = f.ai;
    if (ai?.mode === 'cower') return hold('Cower', t, 0.2);
    if (f.crippled) { // a knight on one leg fights from his knees
      sample(this.clip('KneelHold'), t, out);
      sample(this.clip(f.state === 'block' ? 'BlockHold' : 'Idle'), t, s[0]);
      layerUpper(out, s[0]);
      return { tag: 'knees', fade: 0.25 };
    }
    this.locomotion(f, dt, out, s);
    if (f.state === 'block') {
      const c = t < 0.14 ? sample(this.clip('BlockStart'), t, s[3]) : sample(this.clip('BlockHold'), t - 0.14, s[3]);
      if (Math.hypot(this.vf, this.vs) > 0.3) layerUpper(out, c); else copyPose(c, out);
      return { tag: 'block', fade: 0.06 };
    }
    return { tag: 'move', fade: ai ? 0.22 : 0.16 };
  }
  /** On his knees from the waist down. */
  private kneel(pose: Pose, spare: Pose, t: number): void {
    copyPose(pose, spare); sample(this.clip('KneelHold'), t, pose); layerUpper(pose, spare);
  }
  private swings = 0;
  private lastStateT = 0;

  /**
   * Advance the animation to this fighter's current state.
   * `fwd` and `side` are the ground velocity in the fighter's own frame (m/s; side is +X, its left).
   */
  update(f: Fighter, dt: number, fwd = 0, side = 0): void {
    if (this.ragdoll) {
      if (this.settled) return;
      this.ragdoll.apply();
      if (this.ragdoll.frozen) { this.root.updateMatrixWorld(true); this.skeleton.update(); this.root.updateMatrixWorld = () => {}; this.skeleton.update = () => {}; this.settled = true; } // nothing moves again
      return;
    }
    if (dt <= 0) return;
    const s = (scratch ??= [newPose(), newPose(), newPose(), newPose(), newPose()]);
    const k = 1 - Math.exp(-14 * dt);
    this.vf += (fwd - this.vf) * k; this.vs += (side - this.vs) * k;
    if (f.state === 'attack' && f.stateT < this.lastStateT) this.swings++; // the same move again is a new swing
    this.lastStateT = f.stateT;

    const out = s[4], want = this.target(f, dt, out, s);
    if (this.shot) {
      const c = this.clip(this.shot.clip);
      this.shot.t += dt * this.shot.rate;
      if (this.shot.t >= c.duration || (f.state !== 'idle' && f.state !== 'block') || this.vf > 4.5) this.shot = null;
      else {
        const w = Math.min(1, this.shot.t / 0.06, (c.duration - this.shot.t) / 0.16);
        copyPose(out, s[0]); layerUpper(s[0], sample(c, this.shot.t, s[1])); mix(out, s[0], w);
      }
    }
    if (want.tag !== this.tag) {
      if (this.tag) { copyPose(this.pose, this.from); this.fade = 0; this.fadeFor = want.fade; }
      this.tag = want.tag;
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / this.fadeFor);
      copyPose(out, s[0]); copyPose(this.from, out); mix(out, s[0], this.fade * this.fade * (3 - 2 * this.fade));
    }
    copyPose(out, this.pose);
    this.applyPose(f, out, dt);
  }

  private _q = new THREE.Quaternion(); private _p = new THREE.Quaternion(); private _r = new THREE.Quaternion(); private _v = new THREE.Vector3();
  /** Turn a bone by a rotation given in character space. */
  private nudge(bone: THREE.Bone, axis: THREE.Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-4) return;
    this._p.identity();
    for (let b = bone.parent; b && b !== this.root; b = b.parent) this._p.premultiply(b.quaternion);
    this._q.setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(this._r.copy(this._p).invert().multiply(this._q).multiply(this._p));
  }

  private applyPose(f: Fighter, p: Pose, dt: number): void {
    const B = this.bones;
    this.list.forEach((b, i) => b.quaternion.fromArray(p.q, i * 4));
    B.Hips.position.set(p.hips[0] * this.build.legs, p.hips[1] * this.build.legs, p.hips[2] * this.build.legs);
    // Nothing left to kneel on: he sits in the mud.
    this.sunk += ((this.lost.has('legL') && this.lost.has('legR') ? 1 : 0) - this.sunk) * (1 - Math.exp(-7 * dt));
    if (this.sunk > 0.001) B.Hips.position.y = lerp(B.Hips.position.y, 0.1 * this.build.legs, this.sunk);
    if (this.knight) B.ShieldSocket.position.fromArray(p.socket);
    for (const a of this.build.posture) this.list[a.bone].quaternion.premultiply(a.q);

    // Hit reaction: an underdamped spring, so a blow rocks the man and he rocks back.
    for (let t = dt; t > 1e-6; t -= 0.008) {
      const h = Math.min(0.008, t), fl = this.fl;
      fl.vx += (-170 * fl.x - 13 * fl.vx) * h; fl.x += fl.vx * h;
      fl.vz += (-170 * fl.z - 13 * fl.vz) * h; fl.z += fl.vz * h;
    }
    const flx = clamp(this.fl.x, -0.5, 0.5), flz = clamp(this.fl.z, -0.45, 0.45);
    this.nudge(B.Spine, X, flx * 0.6 + this.lean); this.nudge(B.Spine, Z, flz * 0.6);
    this.nudge(B.Head, X, flx * 0.5);

    // Eyes on whoever he is watching, within a neck's reach.
    let gy = 0, gp = 0;
    const watching = f.state === 'idle' || f.state === 'block' || (f.state === 'attack' && f.phase === 'windup');
    if (this.lookAt && watching) {
      const l = this.root.worldToLocal(this._v.copy(this.lookAt));
      gy = clamp(Math.atan2(l.x, l.z), -1, 1); gp = clamp(-Math.atan2(l.y - 1.62, Math.hypot(l.x, l.z)), -0.3, 0.4);
    }
    [this.gaze.yaw, this.gaze.vy] = spring(this.gaze.yaw, this.gaze.vy, gy, 9, dt);
    [this.gaze.pitch, this.gaze.vp] = spring(this.gaze.pitch, this.gaze.vp, gp, 9, dt);
    this.nudge(B.Neck, Y, this.gaze.yaw * 0.35); this.nudge(B.Head, Y, this.gaze.yaw * 0.5); this.nudge(B.Head, X, this.gaze.pitch * 0.8);

    if (f.state === 'down' && f.crippled && f.team === 1 && !f.def.boss) { // clawing at the mud
      const c = Math.sin(this.idleT * 3.2); this.idleT += dt;
      this.nudge(B.LeftArm, Y, -0.5 * c); this.nudge(B.RightArm, Y, -0.5 * c); this.nudge(B.Spine, Y, 0.12 * c);
    }
    this.grip();
    if (this.meal) {
      const eating = f.state === 'act' && f.act === 'eat';
      this.larder.forEach((g, i) => { g.visible = i >= f.acts; });
      if (eating && !this.lost.has('armL')) this.feed(f, Math.min(1, (f.stateDur - f.stateT) / 0.3)); else this.meal.visible = false;
    }

    this.shoutT = Math.max(0, this.shoutT - dt);
    const attack = f.team === 1 && f.state === 'attack' && f.phase !== 'recovery';
    if (this.speaks) this.figure.setShout(attack ? 0.8 : this.shoutT > 0 ? 0.35 + 0.35 * Math.sin(this.idleT * 17) : f.state === 'stagger' || f.state === 'finished' ? 0.5 : 0);
  }

  /** Two-handed tools: bend the left arm so that the fist stays on the haft, whatever the body. */
  private grip(): void {
    const w = this.weapon;
    if (!this.hand2 || !w?.parent || this.lost.has('armL') || !/^(Fork|Axe)_|^move|^attack/.test(this.tag) || this.shot?.clip === 'Jeer') return;
    const { LeftHand: h, LeftHandSocket: k } = this.bones;
    this.root.updateWorldMatrix(true, true);
    const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    this.reach(w.localToWorld(new THREE.Vector3(0, this.hand2, 0)).add(at(h)).sub(at(k)));
  }
  /** Two-bone reach: put the left wrist at a world point, keeping the elbow on its side and the hand's own turn. */
  private reach(goal: THREE.Vector3): void {
    const { LeftArm: u, LeftForeArm: fo, LeftHand: h } = this.bones;
    const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
    const sh = at(u), el = at(fo), wr = at(h);
    const l1 = sh.distanceTo(el), l2 = el.distanceTo(wr), dir = goal.sub(sh), d = Math.min(dir.length(), (l1 + l2) * 0.995);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const pole = el.clone().sub(sh); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const hand = h.getWorldQuaternion(new THREE.Quaternion());
    const elbow = sh.clone().addScaledVector(dir, x).addScaledVector(pole, y), wrist = sh.clone().addScaledVector(dir, d);
    const turn = (bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) => {
      this._q.setFromUnitVectors(from.normalize(), to.normalize());
      bone.parent!.getWorldQuaternion(this._p); bone.getWorldQuaternion(this._r);
      bone.quaternion.copy(this._p.invert()).multiply(this._q).multiply(this._r); bone.updateWorldMatrix(false, true);
    };
    turn(u, el.sub(sh), elbow.clone().sub(sh));
    turn(fo, at(h).sub(elbow), wrist.sub(elbow));
    fo.getWorldQuaternion(this._p); h.quaternion.copy(this._p.invert()).multiply(hand);
  }
}
