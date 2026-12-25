import * as THREE from 'three';

// The air everything stands in. One description of the haze is shared by the sky and by the fog on
// every material, so far-off things melt into the sky behind them, and the haze glows towards the sun.

/** Where the low sun sits. Its light, its glow and its shafts all use this. */
export const SUN = new THREE.Vector3(-26, 14, -22).normalize();
const s = SUN;

export const AIR_GLSL = /* glsl */ `
  const vec3 SUN_DIR = vec3(${s.x.toFixed(4)}, ${s.y.toFixed(4)}, ${s.z.toFixed(4)});
  vec3 airColor(vec3 d){
    float m = max(dot(d, normalize(vec3(SUN_DIR.x, 0.10, SUN_DIR.z))), 0.0);
    return vec3(0.098, 0.108, 0.122) + vec3(0.46, 0.235, 0.085) * (pow(m, 5.0) * 0.42 + pow(m, 24.0) * 0.75);
  }`;

/** Replace three's plain fog with the haze: thicker near the ground, warm towards the sun. Call before anything is drawn. */
export function installFog(): void {
  const c = THREE.ShaderChunk as unknown as Record<string, string>;
  c.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogView;\n#endif';
  c.fog_vertex = '#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif';
  c.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogView;
    ${AIR_GLSL}
    float hazeAt(vec3 toPoint, float dist){
      float y = max(cameraPosition.y + toPoint.y, 0.0), f = fogDensity * dist;
      return 1.0 - exp(-f * f - dist * 0.0055 * exp(-y * 0.55));
    }
  #endif`;
  c.fog_fragment = `#ifdef USE_FOG
    vec3 toPoint = (vec4(vFogView, 0.0) * viewMatrix).xyz; float fogDist = length(toPoint);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor(toPoint / fogDist), hazeAt(toPoint, fogDist));
  #endif`;
}

export function skyDome(cloud: THREE.Texture, time: THREE.IUniform<number>): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { cloud: { value: cloud }, time },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform sampler2D cloud; uniform float time; ${AIR_GLSL}
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.0);
        // Two decks of cloud on a flattened dome: a heavy one, and torn scraps moving faster beneath it.
        vec2 p = v.xz / (y + 0.16);
        vec3 hi = texture2D(cloud, p * 0.050 + vec2(time * 0.0009, time * 0.0004)).rgb, lo = texture2D(cloud, p * 0.105 + vec2(time * 0.0022, 0.3 + time * 0.0010)).rgb;
        float body = hi.r * 0.62 + lo.r * 0.38, edge = hi.g * 0.5 + lo.g * 0.5;
        float m = max(dot(v, SUN_DIR), 0.0);
        float thin = smoothstep(0.58, 0.30, body);
        vec3 c = mix(vec3(0.030, 0.034, 0.042), vec3(0.165, 0.175, 0.19), thin * 0.75 + edge * 0.18);
        // Light gets through where the cloud is thin, most of all near the sun, and catches the edges.
        c += vec3(0.95, 0.47, 0.17) * (pow(m, 7.0) * (0.10 + thin * 0.75) + pow(m, 60.0) * (0.25 + thin * 1.7));
        c += vec3(0.42, 0.22, 0.10) * pow(m, 3.0) * smoothstep(0.45, 0.85, edge) * 0.35;
        c *= mix(1.0, 0.66, smoothstep(0.25, 0.9, y));
        c = mix(airColor(v), c, smoothstep(0.015, 0.24, v.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), m);
  o.renderOrder = 2; o.frustumCulled = false; // last of the solid things: see arena.ts
  return o;
}
