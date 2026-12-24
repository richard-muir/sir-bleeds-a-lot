import * as THREE from 'three';
import { library } from './assets';

// The models bring their own painted PBR materials. This adds what a fight does to them: blood that
// builds up in blotches, and mud climbing the legs. Each material has a few blood levels, all sharing
// one shader, so a drenched mob costs no more than a clean one.

export const BLOOD_LEVELS = 5;
const METAL = new Set(['plate', 'helms', 'mail_tile', 'ArmingSword', 'boss', 'Estoc', 'WarHammer', 'RondelDagger']);
const cache = new Map<string, THREE.MeshStandardMaterial>();
let noise: THREE.DataTexture | null = null;

/** Tiling value noise, a few octaves deep. */
function noiseTexture(): THREE.DataTexture {
  const S = 128, d = new Uint8Array(S * S * 4);
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const sum = new Float32Array(S * S);
  for (const [cells, amp] of [[8, 0.5], [16, 0.27], [32, 0.15], [64, 0.08]]) {
    const g = Array.from({ length: cells * cells }, rnd), sm = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / S) * cells, v = (y / S) * cells, i = Math.floor(u), j = Math.floor(v), a = sm(u - i), b = sm(v - j);
      const at = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
      sum[y * S + x] += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  for (let i = 0; i < S * S; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.max(0, Math.min(255, (sum[i] - 0.2) * 425)); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** `tinted` materials multiply by vertex colour (clothes, skin and hair take their dye that way). */
export function material(name: string, level = 0, tinted = true): THREE.MeshStandardMaterial {
  const key = `${name}|${level}|${tinted}`;
  let m = cache.get(key);
  if (m) return m;
  const base = library().materials[name];
  if (!base) throw new Error(`No material called ${name}`);
  noise ??= noiseTexture();
  m = base.clone();
  m.vertexColors = tinted;
  m.side = THREE.DoubleSide;
  m.userData = { base: name, tinted };
  // Bare steel under three fires blows out to white. Keep it worked and dull enough to read as armour,
  // and the whole cast a stop darker than their studio paint, to sit in the gloom.
  const metal = METAL.has(name);
  m.envMapIntensity = metal ? 0.45 : 0.75;
  m.color.multiplyScalar(metal ? 0.75 : 0.8);
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 4;
  const blood = { value: (level / (BLOOD_LEVELS - 1)) * 0.82 }, tex = { value: noise };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBlood = blood; sh.uniforms.uNoise = tex;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform float uBlood; uniform sampler2D uNoise; float gBlood;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float n1 = texture2D(uNoise, vBind.xy * 0.9 + vBind.z * 0.55).r, n2 = texture2D(uNoise, vBind.xy * vec2(3.1, 2.2) - vBind.z * 1.7).r, n3 = texture2D(uNoise, vBind.xy * vec2(9.0, 5.0) + vBind.z * 6.0).r;
          gBlood = uBlood > 0.0 ? smoothstep(0.98 - uBlood * 0.58, 1.12 - uBlood * 0.58, n1 * 0.52 + n2 * 0.36 + n3 * 0.24) : 0.0;
          #ifdef USE_SKINNING
            float mud = smoothstep(0.62, 0.0, vBind.y + (n1 - 0.5) * 0.5) * (0.35 + 0.6 * n2);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.036, 0.022), mud * 0.8);
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.004, 0.006) * (0.4 + 0.8 * n2), gBlood * 0.92);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, 0.5), 0.3, gBlood);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gBlood;');
  };
  m.customProgramCacheKey = () => 'bloodied';
  cache.set(key, m);
  return m;
}
