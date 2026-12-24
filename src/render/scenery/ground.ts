import * as THREE from 'three';
import { TUNING } from '../../data/tuning';
import { GATES } from '../../sim/world';
import type { TextureForge } from './textures';

const R = TUNING.arenaRadius;
/** Half-width in metres of the square covered by the painted plan (puddles, cobbles, scorch marks). */
const PLAN = 32;

const wave = (x: number, z: number) => Math.sin(x * 0.071 + 1.3) * Math.cos(z * 0.063 - 0.4) + 0.5 * Math.sin(x * 0.17 + z * 0.13) + 0.25 * Math.sin(x * 0.31 - z * 0.27);
/** Height of the land. Dead flat inside the palisade (the fight is a flat plane), rising to hills beyond the village. */
export function landHeight(x: number, z: number): number {
  const r = Math.hypot(x, z), near = THREE.MathUtils.smoothstep(r, R + 4, R + 22), far = THREE.MathUtils.smoothstep(r, 48, 120);
  return near * wave(x, z) * 0.55 + far * (9 + wave(x * 0.6, z * 0.6) * 7);
}

/** Dark patches on the plan: x, z, radius, and 1 for a burnt ring or 0 for plain contact shadow. */
export type Stain = [number, number, number, number];

export function buildGround(forge: TextureForge, size: number, noise: THREE.Texture, stains: Stain[], time: THREE.IUniform<number>, rainy: boolean): THREE.Mesh {
  const rings = [0, 6, 12, 17, 20, 23, 26, 30, 35, 41, 48, 56, 66, 78, 92, 108, 126, 150], seg = 72;
  const pos: number[] = [], idx: number[] = [];
  rings.forEach((r, i) => { for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; pos.push(x, landHeight(x, z), z); if (i && s) { const p = i * (seg + 1) + s, q = p - seg - 1; idx.push(q - 1, p - 1, p, q - 1, p, q); } } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i], pos[i + 2]] : [])), 2));

  // The plan. R: standing water, G: grass, B: cobbles, A: light left after soot and contact shadow.
  const gates = GATES.map((a) => `vec2(${Math.sin(a).toFixed(4)}, ${Math.cos(a).toFixed(4)})`);
  const plan = forge.bake(1024, `
    uniform vec4 stains[${stains.length}];
    void main(){
      vec2 p = (vUv0 - 0.5) * ${(PLAN * 2).toFixed(1)}; float r = length(p);
      float a = fbm(vUv0, vec2(9)), b = fbm(vUv0 + 0.3, vec2(31)), c = fbm(vUv0 + 0.7, vec2(80));
      // Trodden, rutted tracks run from each gate to the well.
      float track = 0.0, rut = 0.0;
      vec2 gs[4] = vec2[4](${gates.join(',')});
      for (int i = 0; i < 4; i++) { float along = dot(p, gs[i]), across = dot(p, vec2(-gs[i].y, gs[i].x)) + (a - 0.5) * 3.0 * smoothstep(2.0, 9.0, along);
        float on = smoothstep(1.0, 4.0, along); track = max(track, on * smoothstep(2.6, 1.0, abs(across))); rut = max(rut, on * smoothstep(0.20, 0.06, abs(abs(across) - 0.72))); }
      float cob = smoothstep(4.3, 3.3, r + (b - 0.5) * 2.4) * smoothstep(0.30, 0.42, c + 0.25);
      float hollow = a * 0.62 + b * 0.30 + c * 0.08;
      float water = smoothstep(0.425, 0.355, hollow) * smoothstep(${(R + 12).toFixed(1)}, ${R.toFixed(1)}, r);
      water = max(water, rut * smoothstep(0.52, 0.40, b)) * (1.0 - cob);
      float grass = smoothstep(${(R - 3.6).toFixed(1)}, ${(R + 1.5).toFixed(1)}, r + (b - 0.5) * 7.0) * (1.0 - track) * smoothstep(0.36, 0.52, b * 0.6 + a * 0.4 + smoothstep(${R.toFixed(1)}, ${(R + 14).toFixed(1)}, r) * 0.2);
      float light = 1.0 - rut * 0.4;
      for (int i = 0; i < ${stains.length}; i++) { float d = length(p - stains[i].xy) / stains[i].z; light *= 1.0 - (stains[i].w > 0.5 ? 0.88 : 0.6) * smoothstep(1.0, 0.35, d + (b - 0.5) * (stains[i].w > 0.5 ? 0.9 : 0.3)); if (stains[i].w > 0.5) { water *= smoothstep(0.7, 1.1, d); grass *= smoothstep(0.8, 1.2, d); } }
      gl_FragColor = vec4(water, grass, cob, light);
    }`, { stains: { value: stains.map((s) => new THREE.Vector4(...s)) } }, false, false);

  const mud = forge.surface('mud', size), grass = forge.surface('grass', size / 2), cob = forge.surface('cobble', size / 2);
  const m = new THREE.MeshStandardMaterial({ map: mud.map, normalMap: mud.normal, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPlan: { value: plan }, uGrass: { value: grass.map }, uCob: { value: cob.map }, uCobN: { value: cob.normal }, uNoise: { value: noise }, uTime: time });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; uniform sampler2D uPlan, uGrass, uCob, uCobN, uNoise; uniform float uTime; vec4 gPlan; float gRough;
        // Rings where raindrops land in standing water.
        vec2 ripple(vec2 p, float t){ vec2 i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5); float k = fract(t + h); vec2 o = (vec2(h, fract(h * 57.0)) - 0.5) * 0.4; float d = length(f - o); return normalize(f - o + 1e-4) * sin((d - k * 0.42) * 60.0) * smoothstep(0.09, 0.0, abs(d - k * 0.42)) * (1.0 - k); }`)
      .replace('#include <map_fragment>', `
        vec2 pu = vW.xz / ${(PLAN * 2).toFixed(1)} + 0.5;
        gPlan = max(abs(pu.x - 0.5), abs(pu.y - 0.5)) < 0.498 ? texture2D(uPlan, pu) : vec4(0.0, 1.0, 0.0, 1.0);
        float big = texture2D(uNoise, vW.xz * 0.021).r, mid = texture2D(uNoise, vW.xz * 0.083 + 0.4).r;
        // The same mud at two scales, so the eye cannot find the repeat.
        vec4 md = mix(texture2D(map, vW.xz * 0.31), texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vW.xz * 0.113), 0.42);
        vec4 gr = texture2D(uGrass, vW.xz * 0.36), cb = texture2D(uCob, vW.xz * 0.46);
        float gk = smoothstep(0.35, 0.65, gPlan.g + (gr.g - 0.1) * 1.6), ck = smoothstep(0.35, 0.65, gPlan.b + (cb.g - 0.09) * 2.0);
        vec3 c = mix(md.rgb, gr.rgb, gk); c = mix(c, cb.rgb, ck);
        gRough = mix(mix(md.a, gr.a, gk), cb.a, ck);
        c *= mix(vec3(0.52, 0.47, 0.42), vec3(1.0, 0.95, 0.88), smoothstep(0.25, 0.75, big * 0.55 + mid * 0.45));
        float damp = smoothstep(0.0, 0.6, gPlan.r);
        c *= mix(1.0, 0.34, damp); gRough = mix(gRough, 0.32, smoothstep(0.45, 0.85, gPlan.r));
        c = mix(vec3(0.012, 0.011, 0.010), c, gPlan.a);
        diffuseColor.rgb *= c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
        {
          vec3 n1 = texture2D(normalMap, vW.xz * 0.31).xyz * 2.0 - 1.0, n2 = texture2D(normalMap, mat2(0.8, 0.6, -0.6, 0.8) * vW.xz * 0.113).xyz * 2.0 - 1.0;
          vec2 t = mix(n1.xy / max(n1.z, 0.2) + n2.xy * 0.7, (texture2D(uCobN, vW.xz * 0.46).xyz * 2.0 - 1.0).xy * 1.5, ck);
          float wet = smoothstep(0.35, 0.75, gPlan.r);
          t *= 1.0 - wet;
          ${rainy ? 'if (wet > 0.1 && length(vFogView) < 16.0) t += wet * 0.16 * (ripple(vW.xz * 2.6, uTime * 1.3) + ripple(vW.xz * 3.7 + 4.3, uTime * 1.7 + 0.5));' : ''}
          // The ground lies in the x-z plane, so texture x and y are simply world x and z.
          normal = normalize((viewMatrix * vec4(normalize(vec3(t.x, 1.0, t.y) + (inverseTransformDirection(nonPerturbedNormal, viewMatrix) - vec3(0.0, 1.0, 0.0))), 0.0)).xyz);
        }`);
  };
  // Standing water mirrors the haze low in the sky, most at a glancing angle.
  const wetten = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    wetten(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `
      { vec3 toEye = normalize(vViewPosition), n = inverseTransformDirection(normal, viewMatrix), e = inverseTransformDirection(toEye, viewMatrix); vec3 up = reflect(-e, n); up.y = abs(up.y);
        totalEmissiveRadiance += airColor(normalize(up)) * smoothstep(0.45, 0.85, gPlan.r) * gPlan.a * (0.05 + 0.85 * pow(1.0 - clamp(dot(e, n), 0.0, 1.0), 3.0)); }`);
  };
  m.customProgramCacheKey = () => `ground${rainy}`;
  const o = new THREE.Mesh(g, m);
  o.receiveShadow = true;
  return o;
}
