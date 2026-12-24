import * as THREE from 'three';

// Animation clips, resampled once to a flat 30 fps table, plus the pose maths to sample, blend and layer
// them. The simulation decides *when* things happen; the rig asks for "clip X at time T" to match, so
// clips are sampled by time rather than played by a mixer.

const FPS = 30;
interface Manifest { duration: number; loop: boolean; speed?: number; hit?: [number, number]; charge?: number; cancel?: number }
export interface Clip extends Manifest {
  frames: number;
  q: Float32Array; // frames x bones x 4, local rotations
  hips: Float32Array; // frames x 3
  socket: Float32Array; // frames x 3, the shield on the forearm
  /** Where in the cycle (0..1) the left leg is furthest forward, so walks and runs blend in step. */
  stride: number;
}
export interface Pose { q: Float32Array; hips: Float32Array; socket: Float32Array }

let N = 0;
/** Bones the legs own when an upper-body clip is layered over locomotion. */
let LOWER: boolean[] = [];
let HIPS = 0, SPINE = 0;

export const newPose = (): Pose => ({ q: new Float32Array(N * 4), hips: new Float32Array(3), socket: new Float32Array(3) });
export function copyPose(from: Pose, to: Pose): void { to.q.set(from.q); to.hips.set(from.hips); to.socket.set(from.socket); }

export function bakeClips(src: THREE.AnimationClip[], manifest: Record<string, Manifest>, bones: string[], parent: number[], restQ: THREE.Quaternion[], restP: THREE.Vector3[]): Record<string, Clip> {
  N = bones.length;
  LOWER = bones.map((b) => /^Hips$|Leg$|Foot$|ToeBase$/.test(b));
  HIPS = bones.indexOf('Hips'); SPINE = bones.indexOf('Spine');
  const socketBone = bones.indexOf('ShieldSocket'), upLeg = bones.indexOf('LeftUpLeg');
  const out: Record<string, Clip> = {};
  for (const c of src) {
    const meta = manifest[c.name];
    if (!meta) continue;
    const frames = Math.round(meta.duration * FPS) + 1;
    const clip: Clip = { ...meta, frames, q: new Float32Array(frames * N * 4), hips: new Float32Array(frames * 3), socket: new Float32Array(frames * 3), stride: 0 };
    for (let f = 0; f < frames; f++) {
      for (let b = 0; b < N; b++) restQ[b].toArray(clip.q, (f * N + b) * 4);
      restP[HIPS].toArray(clip.hips, f * 3); restP[socketBone].toArray(clip.socket, f * 3);
    }
    for (const t of c.tracks) {
      const dot = t.name.lastIndexOf('.'), b = bones.indexOf(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
      if (b < 0) continue;
      const it = (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
      for (let f = 0; f < frames; f++) {
        const v = it.evaluate((f / (frames - 1)) * meta.duration) as ArrayLike<number>;
        if (prop === 'quaternion') for (let i = 0; i < 4; i++) clip.q[(f * N + b) * 4 + i] = v[i];
        else if (prop === 'position' && (b === HIPS || b === socketBone)) for (let i = 0; i < 3; i++) (b === HIPS ? clip.hips : clip.socket)[f * 3 + i] = v[i];
      }
    }
    if (meta.loop && meta.speed) {
      const q = new THREE.Quaternion(), l = new THREE.Quaternion(), knee = restP[bones.indexOf('LeftLeg')], v = new THREE.Vector3();
      let best = -9;
      for (let f = 0; f < frames; f++) {
        q.fromArray(clip.q, (f * N + parent[upLeg]) * 4).multiply(l.fromArray(clip.q, (f * N + upLeg) * 4));
        const z = v.copy(knee).applyQuaternion(q).z;
        if (z > best) { best = z; clip.stride = f / (frames - 1); }
      }
    }
    out[c.name] = clip;
  }
  return out;
}

export function sample(c: Clip, t: number, out: Pose): Pose {
  if (c.loop) { t %= c.duration; if (t < 0) t += c.duration; } else t = Math.max(0, Math.min(c.duration, t));
  const x = (t / c.duration) * (c.frames - 1), f0 = Math.min(c.frames - 1, Math.floor(x)), f1 = Math.min(c.frames - 1, f0 + 1), k = x - f0;
  nlerp(c.q, f0 * N * 4, c.q, f1 * N * 4, k, out.q);
  for (let i = 0; i < 3; i++) {
    out.hips[i] = c.hips[f0 * 3 + i] * (1 - k) + c.hips[f1 * 3 + i] * k;
    out.socket[i] = c.socket[f0 * 3 + i] * (1 - k) + c.socket[f1 * 3 + i] * k;
  }
  return out;
}
function nlerp(a: Float32Array, ao: number, b: Float32Array, bo: number, k: number, out: Float32Array): void {
  for (let i = 0; i < N * 4; i += 4) {
    const ax = a[ao + i], ay = a[ao + i + 1], az = a[ao + i + 2], aw = a[ao + i + 3], bx = b[bo + i], by = b[bo + i + 1], bz = b[bo + i + 2], bw = b[bo + i + 3];
    const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -k : k, r = 1 - k;
    const x = ax * r + bx * s, y = ay * r + by * s, z = az * r + bz * s, w = aw * r + bw * s, n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    out[i] = x * n; out[i + 1] = y * n; out[i + 2] = z * n; out[i + 3] = w * n;
  }
}
/** Blend `to` into `into` by k. */
export function mix(into: Pose, to: Pose, k: number): void {
  if (k <= 0) return;
  nlerp(into.q, 0, to.q, 0, k, into.q);
  for (let i = 0; i < 3; i++) { into.hips[i] += (to.hips[i] - into.hips[i]) * k; into.socket[i] += (to.socket[i] - into.socket[i]) * k; }
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
/**
 * Keep `into`'s hips and legs, and put `upper`'s torso, arms and head on them. The chest keeps the
 * direction it had in `upper`, however the hips below are turned.
 */
export function layerUpper(into: Pose, upper: Pose): void {
  qa.fromArray(upper.q, HIPS * 4).multiply(qb.fromArray(upper.q, SPINE * 4));
  for (let b = 0; b < N; b++) if (!LOWER[b]) for (let i = 0; i < 4; i++) into.q[b * 4 + i] = upper.q[b * 4 + i];
  qc.fromArray(into.q, HIPS * 4).invert().multiply(qa).toArray(into.q, SPINE * 4);
  into.socket.set(upper.socket);
}
/** Turn the hips and legs toward the direction of travel while the chest mostly keeps facing forward. */
export function turnHips(p: Pose, yaw: number, chestFollows: number): void {
  if (Math.abs(yaw) < 1e-3) return;
  const Y = turnHips.axis;
  qa.fromArray(p.q, HIPS * 4); // old hips
  qc.setFromAxisAngle(Y, yaw * chestFollows).multiply(qa).multiply(qb.fromArray(p.q, SPINE * 4)); // wanted chest base
  qa.premultiply(qb.setFromAxisAngle(Y, yaw)).toArray(p.q, HIPS * 4);
  qa.invert().multiply(qc).toArray(p.q, SPINE * 4);
}
turnHips.axis = new THREE.Vector3(0, 1, 0);
