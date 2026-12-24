import * as THREE from 'three';

// Painted surfaces, made on the graphics card at start-up: nothing to download, and no third-party
// art. Each surface is a height field with a colour; the normal map is worked out from the height.
// Colour maps carry roughness in their alpha channel to save a texture lookup.

const NOISE = /* glsl */ `
  float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  // Value noise that repeats every "per" cells, so the textures tile.
  float vn(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h1(mod(i, per)), h1(mod(i + vec2(1,0), per)), f.x), mix(h1(mod(i + vec2(0,1), per)), h1(mod(i + vec2(1,1), per)), f.x), f.y); }
  float fbm(vec2 uv, vec2 per){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(uv * per, per); per *= 2.0; a *= 0.5; } return s / 0.97; }
  // Cells: x = distance to the nearest edge, y = random id, z = distance to the centre.
  vec3 cells(vec2 uv, vec2 per, float jit){ vec2 p = uv * per, i = floor(p), f = p - i; float d1 = 9.0, d2 = 9.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, per); vec2 r = g + 0.5 + (h2(c) - 0.5) * jit - f; float d = length(r); if (d < d1) { d2 = d1; d1 = d; id = h1(c + 7.0); } else if (d < d2) d2 = d; }
    return vec3(d2 - d1, id, d1); }
`;

/** Each body fills in: col (linear colour), h (height, metres-ish), r (roughness). */
const SURFACES = {
  mud: /* glsl */ `
    float a = fbm(uv, vec2(5)), b = fbm(uv + 0.37, vec2(17)), c = fbm(uv, vec2(60));
    vec3 st = cells(uv + (b - 0.5) * 0.02, vec2(34), 0.9);
    float pebble = step(0.88, st.y) * smoothstep(0.42, 0.18, st.z);
    float straw = 0.0;
    for (int i = 0; i < 3; i++) { float fi = float(i); vec2 p = uv * (9.0 + fi * 3.0), id = floor(p); vec2 k = h2(mod(id, 9.0 + fi * 3.0) + fi * 19.0); vec2 q = fract(p) - 0.5; float t = k.x * 6.283; q = mat2(cos(t), -sin(t), sin(t), cos(t)) * q; straw = max(straw, step(0.78, k.y) * smoothstep(0.018, 0.008, abs(q.y + sin(q.x * 6.0) * 0.02)) * smoothstep(0.30, 0.25, abs(q.x))); }
    h = a * 0.55 + b * 0.35 + c * 0.14 + pebble * 0.16 + straw * 0.05;
    col = mix(vec3(0.050, 0.034, 0.021), vec3(0.150, 0.110, 0.070), smoothstep(0.30, 0.72, a * 0.45 + b * 0.55));
    col *= 0.72 + 0.56 * c;
    col = mix(col, vec3(0.17, 0.16, 0.145) * (0.6 + st.y * 0.5), pebble * 0.55);
    col = mix(col, vec3(0.30, 0.23, 0.115), straw * 0.5);
    r = mix(0.62, 0.97, smoothstep(0.35, 0.65, a * 0.4 + b * 0.6));`,
  grass: /* glsl */ `
    float a = fbm(uv, vec2(6)), b = fbm(uv * 1.0, vec2(90, 22)), c = fbm(uv + 0.5, vec2(24, 100));
    float bl = max(b, c);
    h = a * 0.3 + bl * 0.6;
    col = mix(vec3(0.045, 0.043, 0.024), vec3(0.185, 0.160, 0.085), smoothstep(0.42, 0.80, bl));
    col = mix(col, vec3(0.095, 0.105, 0.05) * (0.5 + bl), smoothstep(0.5, 0.75, a) * 0.55);
    r = 0.95;`,
  cobble: /* glsl */ `
    float w = fbm(uv, vec2(12));
    vec3 c = cells(uv + (w - 0.5) * 0.025, vec2(13), 0.75);
    float s = smoothstep(0.04, 0.38, c.x), g = fbm(uv, vec2(70));
    h = sqrt(s) * 0.9 + g * 0.08 * s + c.y * 0.12 * s;
    col = mix(vec3(0.036, 0.027, 0.018), mix(vec3(0.13, 0.125, 0.115), vec3(0.20, 0.18, 0.15), c.y) * (0.65 + 0.6 * g), smoothstep(0.03, 0.2, c.x));
    col = mix(col, vec3(0.06, 0.07, 0.035), smoothstep(0.55, 0.75, w) * 0.4);
    r = mix(0.95, 0.62, s);`,
  wood: /* glsl */ `
    float warp = fbm(uv, vec2(3, 2));
    vec2 q = vec2(uv.x + (warp - 0.5) * 0.05, uv.y);
    float gr = fbm(q, vec2(46, 3)), fine = fbm(q, vec2(150, 7)), stain = fbm(uv + 0.21, vec2(4, 3));
    float crack = smoothstep(0.35, 0.22, fbm(q + 0.6, vec2(34, 2)));
    vec2 kp = uv * vec2(4, 3), ki = floor(kp); vec2 kc = (fract(kp) - 0.5 - (h2(ki) - 0.5) * 0.5) * vec2(1.0, 0.7);
    float kn = step(0.6, h1(ki + 3.0)) * smoothstep(0.13, 0.04, length(kc));
    h = gr * 0.5 + fine * 0.25 - crack * 0.7 - kn * 0.12;
    col = mix(vec3(0.16, 0.115, 0.075), vec3(0.40, 0.32, 0.235), smoothstep(0.25, 0.75, gr * 0.6 + fine * 0.4));
    col *= mix(1.15, 0.55, smoothstep(0.35, 0.75, stain));
    col = mix(col, vec3(0.05, 0.036, 0.026), max(crack * 0.85, kn * 0.6));
    r = 0.78 + 0.2 * gr;`,
  stone: /* glsl */ `
    float w = fbm(uv, vec2(7));
    vec2 p = uv + (vec2(w, fbm(uv + 0.4, vec2(7))) - 0.5) * 0.045;
    vec3 c = cells(p, vec2(6, 10), 0.72);
    float s = smoothstep(0.03, 0.17, c.x), g = fbm(uv, vec2(50)), g2 = fbm(uv + 0.3, vec2(20));
    h = s * 0.75 + (g * 0.22 + g2 * 0.35 + c.y * 0.25) * s;
    col = mix(vec3(0.16, 0.155, 0.145), vec3(0.36, 0.33, 0.28), c.y) * (0.55 + 0.45 * g + 0.4 * g2);
    col = mix(vec3(0.085, 0.075, 0.062) * (0.6 + g), col, s);
    col = mix(col, vec3(0.10, 0.115, 0.055), smoothstep(0.52, 0.70, fbm(uv + 0.77, vec2(9))) * 0.55);
    col = mix(col, vec3(0.42, 0.41, 0.36), smoothstep(0.66, 0.74, fbm(uv + 0.13, vec2(26))) * 0.35 * s);
    r = 0.9 - 0.12 * g;`,
  daub: /* glsl */ `
    float a = fbm(uv, vec2(5)), b = fbm(uv + 0.3, vec2(22)), g = fbm(uv, vec2(90));
    vec3 c = cells(uv + (b - 0.5) * 0.04, vec2(8, 9), 0.95);
    float crack = smoothstep(0.035, 0.0, c.x) * smoothstep(0.42, 0.60, a);
    float bare = smoothstep(0.60, 0.66, fbm(uv + 0.61, vec2(6)) * 0.75 + b * 0.25);
    float wat = abs(sin(uv.y * 6.28318 * 26.0 + step(0.5, fract(uv.x * 9.0)) * 3.14159)) * (0.7 + 0.3 * g);
    float streak = fbm(uv, vec2(34, 2));
    h = mix(0.6 + a * 0.2 + b * 0.12 + g * 0.05 - crack * 0.4, 0.1 + wat * 0.28, bare);
    col = vec3(0.47, 0.42, 0.34) * (0.55 + 0.45 * a + 0.3 * b) * mix(1.1, 0.5, smoothstep(0.45, 0.75, streak));
    col = mix(col, vec3(0.09, 0.07, 0.05), crack * 0.8);
    col = mix(col, vec3(0.16, 0.115, 0.07) * (0.35 + wat), bare);
    r = 0.95;`,
  thatch: /* glsl */ `
    float w = fbm(uv, vec2(6)), row = fract(uv.y * 5.0 + (w - 0.5) * 0.35);
    vec2 q = vec2(uv.x + (w - 0.5) * 0.04, uv.y);
    float s = fbm(q, vec2(120, 6)), s2 = fbm(q + 0.3, vec2(48, 4));
    h = s * 0.45 + s2 * 0.35 + row * 0.5;
    col = mix(vec3(0.075, 0.058, 0.036), vec3(0.44, 0.36, 0.22), smoothstep(0.28, 0.78, s * 0.6 + s2 * 0.4));
    col *= mix(0.45, 1.1, smoothstep(0.0, 0.35, row));
    col = mix(col, vec3(0.09, 0.105, 0.045), smoothstep(0.50, 0.70, fbm(uv + 0.5, vec2(5))) * 0.65);
    r = 0.97;`,
  shingle: /* glsl */ `
    vec2 p = uv * vec2(12, 9); float ro = floor(p.y); p.x += mod(ro, 2.0) * 0.5; vec2 id = vec2(mod(floor(p.x), 12.0), ro), f = fract(p);
    float k = h1(id), g = fbm(uv, vec2(110, 9)), a = fbm(uv + 0.2, vec2(6)), miss = step(0.94, h1(id + 31.0));
    float gap = smoothstep(0.0, 0.05, f.x) * smoothstep(1.0, 0.95, f.x) * smoothstep(0.0, 0.05 + 0.10 * k, f.y);
    h = gap * (0.35 + (1.0 - f.y) * 0.4 + g * 0.2 + k * 0.12) * (1.0 - miss);
    col = mix(vec3(0.12, 0.10, 0.085), vec3(0.30, 0.27, 0.235), k * 0.6 + g * 0.4) * (0.6 + 0.6 * a);
    col = mix(col, vec3(0.085, 0.10, 0.045), smoothstep(0.52, 0.72, a) * 0.5);
    col *= mix(0.16, 1.0, gap) * (1.0 - miss * 0.85);
    r = 0.9;`,
  // Clouds and smoke: soft billows in red, wisps in green, fine grain in blue.
  cloud: /* glsl */ `
    float a = fbm(uv, vec2(4)); vec2 q = uv + (vec2(a, fbm(uv + 0.5, vec2(4))) - 0.5) * 0.18;
    float bil = 0.0, am = 0.5; vec2 per = vec2(5); for (int i = 0; i < 5; i++) { bil += am * (1.0 - abs(vn(q * per, per) * 2.0 - 1.0)); per *= 2.0; am *= 0.5; }
    col = vec3(smoothstep(0.15, 0.85, fbm(q, vec2(5))), bil, fbm(uv, vec2(24))); h = 0.0; r = 1.0;`,
} as const;
export type Surface = keyof typeof SURFACES;
/** How deep the relief reads, per surface. */
const RELIEF: Record<Surface, number> = { mud: 5, grass: 4, cobble: 7, wood: 3, stone: 8, daub: 5, thatch: 5, shingle: 7, cloud: 0 };

export interface SurfaceMaps { map: THREE.Texture; normal: THREE.Texture | null }

export class TextureForge {
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  constructor(private gl: THREE.WebGLRenderer) {}

  /** Run a fragment shader over a texture. It must write gl_FragColor from varying vec2 uv. */
  bake(size: number, frag: string, uniforms: Record<string, THREE.IUniform> = {}, srgb = false, repeat = true): THREE.Texture {
    const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: Math.min(8, this.gl.capabilities.getMaxAnisotropy()) });
    rt.texture.wrapS = rt.texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    const m = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vUv0; void main(){ vUv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `varying vec2 vUv0; ${NOISE}\n${frag}` });
    this.quad.material = m;
    const old = this.gl.getRenderTarget(), tone = this.gl.toneMapping;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.setRenderTarget(rt); this.gl.render(this.quad, this.cam); this.gl.setRenderTarget(old);
    this.gl.toneMapping = tone;
    m.dispose();
    return rt.texture;
  }

  surface(name: Surface, size: number): SurfaceMaps {
    const fn = `void surf(vec2 uv, out vec3 col, out float h, out float r){ ${SURFACES[name]} }`;
    const map = this.bake(size, `${fn} void main(){ vec3 c; float h, r; surf(vUv0, c, h, r); gl_FragColor = vec4(c, r); }`, {}, name !== 'cloud');
    if (!RELIEF[name]) return { map, normal: null };
    const e = (1 / size).toFixed(6), k = (RELIEF[name] * size / 1024 * 0.5).toFixed(3);
    const normal = this.bake(size, `${fn} void main(){ vec3 c; float h0, hx, hy, r; surf(vUv0, c, h0, r); surf(vUv0 + vec2(${e}, 0), c, hx, r); surf(vUv0 + vec2(0, ${e}), c, hy, r);
      gl_FragColor = vec4(normalize(vec3((h0 - hx) * ${k}, (h0 - hy) * ${k}, 0.25)) * 0.5 + 0.5, 1.0); }`);
    return { map, normal };
  }
  dispose(): void { this.quad.geometry.dispose(); }
}
