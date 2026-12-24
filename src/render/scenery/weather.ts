import * as THREE from 'three';
import { landHeight } from './ground';
import type { Dice } from './kit';
import { AIR_GLSL } from './air';

// Everything that drifts: rain, smoke, mist, flames, sparks, ash and crows. Each is one draw call, and
// each is moved entirely on the graphics card from a clock, so none of it costs the processor anything.

export interface FireSpec { x: number; y: number; z: number; size: number; /** Can it light the scene? Torches only glow. */ lights: boolean; smoke: number }

const inst = (g: THREE.InstancedBufferGeometry, name: string, data: number[], n: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), n));
function quads(count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1);
  g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv); g.instanceCount = count;
  return g;
}
function mesh(g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; return o; }

export function flames(fires: FireSpec[], cloud: THREE.Texture, time: THREE.IUniform<number>): THREE.Mesh {
  const g = quads(fires.length * 2), a: number[] = [], b: number[] = [];
  // Two tongues to a fire, a little apart, so it has some body as you walk round it.
  fires.forEach((f, i) => { for (let k = 0; k < 2; k++) { a.push(f.x + (k ? 0.16 : -0.1) * f.size, f.y, f.z + (k ? -0.12 : 0.1) * f.size); b.push(f.size * (k ? 0.75 : 1), i * 1.71 + k * 0.63); } });
  inst(g, 'at', a, 3); inst(g, 'info', b, 2);
  return mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { cloud: { value: cloud }, time },
    vertexShader: `attribute vec3 at; attribute vec2 info; varying vec2 q; varying float seed;
      void main(){ q = uv; seed = info.y; vec3 r = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 p = at + r * position.x * 1.25 * info.x + vec3(0.0, (position.y + 0.42) * 2.1 * info.x, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D cloud; uniform float time; varying vec2 q; varying float seed;
      void main(){
        float n = texture2D(cloud, vec2(q.x * 0.22 + seed, q.y * 0.20 - time * 0.42)).r, n2 = texture2D(cloud, vec2(q.x * 0.5 - seed, q.y * 0.42 - time * 0.80)).b;
        float x = (q.x - 0.5) * 2.0 + (n - 0.5) * 1.1 * q.y, w = mix(0.86, 0.12, pow(q.y, 0.9)) * smoothstep(0.0, 0.10, q.y);
        float f = (1.0 - abs(x) / max(w, 0.01)) - q.y * 0.55 + (n * 0.75 + n2 * 0.75 - 0.72) * (0.6 + q.y * 1.3);
        f = clamp(f * 1.15, 0.0, 1.0) * smoothstep(1.0, 0.7, q.y) * smoothstep(1.0, 0.8, abs(q.x - 0.5) * 2.0);
        vec3 c = mix(vec3(0.85, 0.07, 0.01), vec3(1.5, 0.42, 0.05), smoothstep(0.1, 0.6, f)); c = mix(c, vec3(1.9, 1.05, 0.30), smoothstep(0.65, 1.0, f));
        gl_FragColor = vec4(c * f, 1.0);
      }`,
  }), 6);
}

/** Smoke columns over the fires, and mist lying in the low ground. */
export function smoke(fires: FireSpec[], cloud: THREE.Texture, time: THREE.IUniform<number>, d: Dice, high: boolean): THREE.Mesh {
  const a: number[] = [], b: number[] = [];
  const put = (x: number, y: number, z: number, kind: number, size: number, speed: number, alpha: number) => { a.push(x, y, z, d.next()); b.push(kind, size, speed, alpha); };
  for (const f of fires) for (let i = 0, n = Math.round(f.smoke * (high ? 1 : 0.5)); i < n; i++) { put(f.x, f.y + 0.9 * f.size, f.z, 0, 1.3 + f.size * d.range(0.7, 1.3), d.range(0.045, 0.065), 0.42); a[a.length - 1] = (i + d.next() * 0.5) / n; }
  for (let i = 0, n = high ? 34 : 12; i < n; i++) { const t = d.next() * 6.283, r = d.range(9, 40), x = Math.sin(t) * r, z = Math.cos(t) * r; put(x, landHeight(x, z) + 0.7, z, 1, d.range(6, 12), d.range(0.02, 0.04), 0.17); }
  const g = quads(b.length / 4);
  inst(g, 'at', a, 4); inst(g, 'info', b, 4);
  return mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { cloud: { value: cloud }, time },
    vertexShader: `attribute vec4 at, info; uniform float time; varying vec2 q; varying float al, warm, seed; varying vec3 wd;
      void main(){
        float life = fract(at.w + time * info.z); seed = at.w * 17.0; q = uv; vec3 c = at.xyz; vec2 s;
        if (info.x < 0.5) { // rising, leaning downwind, spreading
          c += vec3(life * life * 9.0 + sin(seed + life * 6.0) * 0.5 * life, life * 17.0, life * life * 4.0 + cos(seed * 1.7 + life * 5.0) * 0.5 * life);
          s = vec2(info.y * (0.45 + life * 3.2)); al = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.4) * info.w; warm = smoothstep(0.16, 0.0, life);
        } else { c.x += (life - 0.5) * 9.0; c.z += (life - 0.5) * 4.0; s = vec2(info.y, info.y * 0.26); al = sin(life * 3.14159) * info.w; warm = -1.0; }
        float an = info.x < 0.5 ? seed + life * 1.4 * sign(fract(seed) - 0.5) : 0.0; vec2 k = mat2(cos(an), sin(an), -sin(an), cos(an)) * position.xy;
        vec4 mv = viewMatrix * vec4(c, 1.0); mv.xy += k * s;
        al *= smoothstep(1.2, 5.0, -mv.z); // never a wall of grey in the player's face
        wd = c - cameraPosition; gl_Position = projectionMatrix * mv;
        if (al < 0.004) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      }`,
    fragmentShader: `uniform sampler2D cloud; varying vec2 q; varying float al, warm, seed; varying vec3 wd; ${AIR_GLSL}
      void main(){ float r = length(q - 0.5) * 2.0; vec4 t = texture2D(cloud, q * 0.42 + seed * 0.37); float a = smoothstep(1.0, 0.15, r + (t.r - 0.5) * 0.7) * smoothstep(1.0, 0.8, r) * (0.45 + t.g * 0.7);
        vec3 air = airColor(normalize(wd)); vec3 c = warm < -0.5 ? air * 1.15 : mix(vec3(0.022, 0.022, 0.024), air, 0.35 + 0.35 * t.r); c = mix(c, vec3(0.85, 0.26, 0.05), max(warm, 0.0) * 0.55);
        gl_FragColor = vec4(c, a * al); }`,
  }), 5);
}

/** Sparks climbing from the fires, and flakes of ash coming down everywhere. */
export function motes(fires: FireSpec[], time: THREE.IUniform<number>, d: Dice, high: boolean): THREE.Points {
  const a: number[] = [], b: number[] = [], big = fires.filter((f) => f.lights);
  for (let i = 0; i < (high ? 130 : 50); i++) { const f = big[i % big.length]; a.push(f.x, f.y + 0.3, f.z); b.push(0, d.next(), d.range(0.18, 0.34), f.size); }
  for (let i = 0; i < (high ? 260 : 70); i++) { a.push(d.next() * 30, d.next() * 11, d.next() * 30); b.push(1, d.next(), d.range(0.5, 1.1), 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(b, 4));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time, px: { value: 1 } },
    vertexShader: `attribute vec4 info; uniform float time, px; varying vec4 c;
      void main(){ vec3 p = position; float s = info.y * 40.0;
        if (info.x < 0.5) { float l = fract(info.y + time * info.z); p += vec3(l * 2.6 + sin(s + time * 2.3) * 0.5 * l, l * 5.5 * info.w, l * 1.1 + cos(s * 1.7 + time * 1.9) * 0.5 * l); float k = (1.0 - l) * (0.6 + 0.4 * sin(time * 17.0 + s)); c = vec4(vec3(3.2, 0.95, 0.16) * k, 0.0); }
        else { vec3 w = vec3(0.7, -info.z, 0.3) * time + vec3(sin(time * 0.9 + s), 0.0, cos(time * 0.7 + s)) * 0.4; vec3 b = vec3(30.0, 11.0, 30.0), o = vec3(cameraPosition.x - 15.0, 0.0, cameraPosition.z - 15.0); p = o + mod(p + w - o, b); c = vec4(vec3(0.16, 0.155, 0.15), 1.0) * 0.55; }
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = min(px * (info.x < 0.5 ? 0.030 : 0.026) / -mv.z, 9.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec4 c; void main(){ float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = c * smoothstep(0.5, 0.2, r); }',
  }));
  o.frustumCulled = false; o.renderOrder = 7;
  return o;
}

export function rain(time: THREE.IUniform<number>, d: Dice, n: number): THREE.LineSegments {
  const p: number[] = [], e: number[] = [];
  for (let i = 0; i < n; i++) { const x = d.next() * 32, y = d.next() * 14, z = d.next() * 32, l = d.range(0.35, 0.7); p.push(x, y, z, x, y, z); e.push(0, l, 1, l); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('end', new THREE.Float32BufferAttribute(e, 2));
  const o = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time },
    vertexShader: `attribute vec2 end; uniform float time; varying float a;
      void main(){ vec3 v = vec3(2.1, -21.0, 1.0), b = vec3(32.0, 14.0, 32.0), o = vec3(cameraPosition.x - 16.0, 0.0, cameraPosition.z - 16.0);
        vec3 p = o + mod(position + v * time - o, b) - v / 21.0 * end.x * end.y; vec4 mv = viewMatrix * vec4(p, 1.0);
        a = (0.05 + 0.15 * end.x) * smoothstep(0.4, 2.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(0.42, 0.45, 0.50, a); }',
  }));
  o.frustumCulled = false; o.renderOrder = 8;
  return o;
}

/** Crows, circling. They know. */
export function crows(time: THREE.IUniform<number>, d: Dice, n: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  // Body, tail and two wings; the second number in `flap` is how far out along the wing a corner is.
  const t: [number, number, number, number][] = [[0, 0, 0.30, 0], [0.06, 0, -0.05, 0], [-0.06, 0, -0.05, 0], [0, 0, -0.05, 0], [0.08, 0, -0.32, 0], [-0.08, 0, -0.32, 0]];
  for (const s of [1, -1]) t.push([0, 0, 0.12, 0], [s * 0.3, 0, 0.10, 0.45], [0, 0, -0.10, 0], [s * 0.3, 0, 0.10, 0.45], [s * 0.3, 0, -0.12, 0.45], [0, 0, -0.10, 0], [s * 0.3, 0, 0.10, 0.45], [s * 0.66, 0, -0.10, 1], [s * 0.3, 0, -0.12, 0.45]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.flatMap((v) => v.slice(0, 3)), 3)); g.setAttribute('flap', new THREE.Float32BufferAttribute(t.map((v) => v[3]), 1));
  g.instanceCount = n;
  inst(g, 'orbit', Array.from({ length: n }, (_, i) => [d.range(7, 26), d.range(8, 19), d.range(0.10, 0.24) * (i % 3 ? 1 : -1), d.next() * 6.283]).flat(), 4);
  return mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { time },
    vertexShader: `attribute float flap; attribute vec4 orbit; uniform float time;
      void main(){ float a = orbit.w + time * orbit.z, s = sign(orbit.z), glide = smoothstep(-0.2, 0.5, sin(time * 0.6 + orbit.w * 5.0)); vec3 p = position;
        p.y += flap * (sin(time * 9.0 + orbit.w * 9.0) * 0.32 * glide + 0.08); vec3 f = vec3(cos(a) * s, 0.0, -sin(a) * s), r = vec3(f.z, 0.0, -f.x);
        // Bank into the turn.
        vec3 u = normalize(vec3(0.0, 1.0, 0.0) - vec3(sin(a), 0.0, cos(a)) * 0.35); r = normalize(cross(u, f));
        vec3 c = vec3(sin(a) * orbit.x + 3.0, orbit.y + sin(time * 0.5 + orbit.w) * 1.5, cos(a) * orbit.x - 2.0); gl_Position = projectionMatrix * viewMatrix * vec4(c + r * p.x + u * p.y + f * p.z, 1.0); }`,
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.008, 0.008, 0.010, 1.0); }',
  }), 0);
}
