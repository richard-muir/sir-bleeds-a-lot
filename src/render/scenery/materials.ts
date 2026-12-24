import * as THREE from 'three';
import type { Mat } from './kit';
import type { SurfaceMaps, TextureForge } from './textures';

/** Lay weather over a scenery material: mud splashed up from the ground, rain-dark tops, soot-dark feet. */
function weathered(m: THREE.MeshStandardMaterial, noise: THREE.Texture, opts: { alphaRough: boolean; sway?: THREE.IUniform<number> }): THREE.MeshStandardMaterial {
  const tex = { value: noise };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = tex;
    if (opts.sway) sh.uniforms.uTime = opts.sway;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vWN;${opts.sway ? ' attribute float sway; uniform float uTime;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${opts.sway ? 'float gust = sin(uTime * 1.7 + position.x * 0.35 + position.z * 0.22) * 0.6 + sin(uTime * 4.3 + position.x * 1.9 + position.z * 1.3) * 0.4; transformed.x += sway * (0.35 + gust); transformed.z += sway * gust * 0.45;' : ''}
        vW = position; vWN = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float nA = texture2D(uNoise, (vW.xz + vW.yy) * 0.11).r, nB = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * 0.3) * 0.45).b;
        diffuseColor.rgb *= 0.72 + 0.56 * nA;
        ${opts.sway ? '' : `float splash = smoothstep(0.75, 0.0, vW.y + (nB - 0.5) * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.044, 0.028), splash * 0.62);
        diffuseColor.rgb *= mix(1.0, 0.55, smoothstep(0.35, 0.0, vW.y));`}`)
      .replace('#include <normal_fragment_begin>', opts.sway ? '#include <normal_fragment_begin>\nnormal = normalize(vNormal);' : '#include <normal_fragment_begin>') // blades are lit the same from both sides
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness${opts.alphaRough ? ' * sampledDiffuseColor.a' : ''};
        roughnessFactor *= mix(1.0, 0.72, smoothstep(0.5, 1.0, vWN.y));`);
  };
  m.customProgramCacheKey = () => `weathered${opts.alphaRough}${!!opts.sway}`;
  return m;
}

export function sceneryMaterials(forge: TextureForge, size: number, noise: THREE.Texture, time: THREE.IUniform<number>): Record<Mat, THREE.Material> {
  const surf = (n: 'wood' | 'stone' | 'daub' | 'thatch' | 'shingle') => {
    const s: SurfaceMaps = forge.surface(n, size);
    return weathered(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, vertexColors: true, roughness: 1, side: n === 'daub' || n === 'thatch' ? THREE.DoubleSide : THREE.FrontSide }), noise, { alphaRough: true });
  };
  return {
    wood: surf('wood'), stone: surf('stone'), daub: surf('daub'), thatch: surf('thatch'), shingle: surf('shingle'),
    plain: weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), noise, { alphaRough: false }),
    foliage: weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), noise, { alphaRough: false, sway: time }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.2, 3.2, 3.2) }),
  };
}
