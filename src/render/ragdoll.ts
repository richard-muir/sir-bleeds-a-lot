import type * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Limb } from '../sim/types';
import { library } from './assets';

// A ragdoll for a dead fighter. It is cosmetic: it lives in the gore system's physics world and
// never touches the deterministic sim. Bodies start exactly where the animation left the bones.
//
// Only rotations are copied back to the bones (plus the pelvis position). Bones keep their rest
// offsets, so the figure can never visibly come apart at a joint, whatever the solver does.

export type RapierNS = typeof import("@dimforge/rapier3d-compat").default;
export const GROUP_GROUND = (0x1 << 16) | 0x7;
export const GROUP_DEBRIS = (0x2 << 16) | 0x7;
/** Ragdoll parts hit the ground and loose debris, never each other: no self-collision explosions. */
export const GROUP_RAGDOLL = (0x4 << 16) | 0x3;

type Key = 'pelvis' | 'torso' | 'head' | 'upperL' | 'foreL' | 'upperR' | 'foreR' | 'thighL' | 'shinL' | 'thighR' | 'shinR';
interface Part { key: Key; bone: string; parent: Key | null; limb: Limb | null; end?: string; r: number; box?: [number, number, number] }
const PARTS: Part[] = [
  { key: 'pelvis', bone: 'Hips', parent: null, limb: null, r: 0, box: [0.15, 0.1, 0.11] },
  { key: 'torso', bone: 'Spine2', parent: 'pelvis', limb: null, r: 0, box: [0.17, 0.17, 0.115] },
  { key: 'head', bone: 'Head', parent: 'torso', limb: 'head', r: 0.115 },
  { key: 'upperL', bone: 'LeftArm', parent: 'torso', limb: 'armL', end: 'LeftForeArm', r: 0.05 },
  { key: 'foreL', bone: 'LeftForeArm', parent: 'upperL', limb: 'armL', end: 'LeftFingers1', r: 0.045 },
  { key: 'upperR', bone: 'RightArm', parent: 'torso', limb: 'armR', end: 'RightForeArm', r: 0.05 },
  { key: 'foreR', bone: 'RightForeArm', parent: 'upperR', limb: 'armR', end: 'RightFingers1', r: 0.045 },
  { key: 'thighL', bone: 'LeftUpLeg', parent: 'pelvis', limb: 'legL', end: 'LeftLeg', r: 0.075 },
  { key: 'shinL', bone: 'LeftLeg', parent: 'thighL', limb: 'legL', end: 'LeftFoot', r: 0.055 },
  { key: 'thighR', bone: 'RightUpLeg', parent: 'pelvis', limb: 'legR', end: 'RightLeg', r: 0.075 },
  { key: 'shinR', bone: 'RightLeg', parent: 'thighR', limb: 'legR', end: 'RightFoot', r: 0.055 },
];
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Bones point every which way, so each body uses a tidier frame: the turn from the rest pose. In it the
 * axes are the character's own (X left, Y up, Z forward) and everything can be measured from the rest
 * pose. A bone's world rotation is its body's rotation times the bone's rest rotation.
 */
export class Ragdoll {
  age = 0;
  frozen = false;
  private bodies = new Map<Key, RAPIER.RigidBody>();
  private joints: RAPIER.ImpulseJoint[] = [];
  private q = new Map<Key, THREE.Quaternion>();
  private restQ: THREE.Quaternion[];

  constructor(private R: RapierNS, private world: RAPIER.World, private root: THREE.Object3D, private bones: Record<string, THREE.Bone>, rest: THREE.Vector3[], scale: number, gone: Set<Limb>, vel: THREE.Vector3, push: THREE.Vector3) {
    const L = library(), at = (n: string) => rest[L.index[n]];
    this.restQ = L.restWorldQ;
    root.updateMatrixWorld(true);
    const C = R.ColliderDesc;
    const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3();
    for (const p of PARTS) {
      if ((p.limb && gone.has(p.limb)) || (p.parent && !this.bodies.has(p.parent))) continue;
      const origin = at(p.bone), local = (v: THREE.Vector3) => v.clone().sub(origin).multiplyScalar(scale);
      bones[p.bone].matrixWorld.decompose(pos, rot, scl);
      rot.multiply(this.restQ[L.index[p.bone]].clone().invert());
      // Blows land on the upper body; the legs mostly just go.
      const k = p.key === 'torso' || p.key === 'head' ? 1 : p.limb?.startsWith('arm') ? 0.75 : p.key === 'pelvis' ? 0.6 : 0.35;
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, Math.max(pos.y, 0.06), pos.z)
        .setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
        .setLinvel(vel.x + push.x * k, vel.y + push.y * k, vel.z + push.z * k)
        .setAngvel(p.key === 'torso' ? { x: push.z * 1.4, y: (Math.random() - 0.5) * 2, z: -push.x * 1.4 } : { x: 0, y: 0, z: 0 })
        .setLinearDamping(0.35).setAngularDamping(p.key === 'head' ? 5 : 2.4));
      const shapes: RAPIER.ColliderDesc[] = [];
      if (p.box) shapes.push(C.cuboid(p.box[0] * scale, p.box[1] * scale, p.box[2] * scale).setTranslation(0, 0.05 * scale, 0));
      else if (p.end) {
        const e = local(at(p.end)), len = e.length(), turn = new THREE.Quaternion().setFromUnitVectors(UP, e.clone().normalize());
        shapes.push(C.capsule(Math.max(0.01, len / 2 - p.r * scale), p.r * scale).setTranslation(e.x / 2, e.y / 2, e.z / 2).setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }));
        if (p.key.startsWith('shin')) shapes.push(C.cuboid(0.045 * scale, 0.035 * scale, 0.1 * scale).setTranslation(e.x, e.y - 0.045 * scale, e.z + 0.06 * scale));
      } else shapes.push(C.ball(p.r * scale).setTranslation(0, 0.12 * scale, 0.01 * scale));
      for (const c of shapes) world.createCollider(c.setDensity(900).setFriction(0.95).setRestitution(0.04).setCollisionGroups(GROUP_RAGDOLL), body);
      this.bodies.set(p.key, body);
      this.q.set(p.key, new THREE.Quaternion());
      if (p.parent) {
        // The waist hinges below the chest bone; every other joint is at the child bone itself.
        const joint = p.key === 'torso' ? at('Spine1') : origin;
        const a1 = joint.clone().sub(at(PARTS.find((x) => x.key === p.parent)!.bone)).multiplyScalar(scale), a2 = local(joint);
        const knee = p.key.startsWith('shin');
        const j = world.createImpulseJoint(knee ? R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, a2), this.bodies.get(p.parent)!, body, true);
        j.setContactsEnabled(false);
        if (knee) (j as RAPIER.RevoluteImpulseJoint).setLimits(0, 2.5);
        this.joints.push(j);
      }
    }
  }

  get sleeping(): boolean {
    for (const body of this.bodies.values()) if (!body.isSleeping()) return false;
    return true;
  }

  /** Copy the physics pose onto the bones. */
  apply(): void {
    if (this.frozen || !this.bodies.size) return;
    const L = library(), rootQ = this.root.getWorldQuaternion(new THREE.Quaternion());
    for (const [k, body] of this.bodies) { const r = body.rotation(); this.q.get(k)!.set(r.x, r.y, r.z, r.w); }
    const t = this.bodies.get('pelvis')!.translation();
    this.root.updateWorldMatrix(true, false);
    this.bones.Hips.position.copy(this.root.worldToLocal(new THREE.Vector3(t.x, t.y, t.z)));
    // Bones are listed parents first, so world rotations can be carried down the chain.
    const pelvis = this.q.get('pelvis')!, torso = this.q.get('torso')!, head = this.q.get('head');
    const drive = new Map<string, THREE.Quaternion>(PARTS.filter((p) => this.q.has(p.key)).map((p) => [p.bone, this.q.get(p.key)!]));
    drive.set('Spine', pelvis.clone().slerp(torso, 0.33)).set('Spine1', pelvis.clone().slerp(torso, 0.67));
    if (head) drive.set('Neck', torso.clone().slerp(head, 0.45));
    const world: THREE.Quaternion[] = [], inv = new THREE.Quaternion();
    L.bones.forEach((n, i) => {
      const b = this.bones[n], pq = L.parent[i] < 0 ? rootQ : world[L.parent[i]], d = drive.get(n);
      if (d) { world[i] = d.clone().multiply(this.restQ[i]); b.quaternion.copy(inv.copy(pq).invert().multiply(world[i])); } else world[i] = pq.clone().multiply(b.quaternion);
    });
  }

  /** Stop simulating and keep the last pose: the body has settled into the mud. */
  freeze(): void {
    if (this.frozen) return;
    this.apply();
    this.frozen = true;
    for (const j of this.joints) this.world.removeImpulseJoint(j, false);
    for (const body of this.bodies.values()) this.world.removeRigidBody(body);
    this.joints = [];
    this.bodies.clear();
  }
}
