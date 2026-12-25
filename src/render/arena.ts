import * as THREE from 'three';
import type { Preset } from './quality';
import { installFog, skyDome, SUN } from './scenery/air';
import { buildGround, landHeight, type Stain } from './scenery/ground';
import { dice, Kit, type Mat } from './scenery/kit';
import { sceneryMaterials } from './scenery/materials';
import { buildSquare, cage, CAGE_AT, SQUARE_FIRES, tufts } from './scenery/square';
import { TextureForge } from './scenery/textures';
import { buildVillage } from './scenery/village';
import { crows, type FireSpec, flames, motes, rain, smoke } from './scenery/weather';

// The village square of Tale 1: churned mud inside a palisade, what is left of a village beyond it,
// a well, a broken cart, a gibbet. A low sun under heavy cloud, rain, and a good deal on fire.
// This file sets the light and puts the pieces together; the pieces are in scenery/.

/** Stands in for the haze wherever a single colour is needed. */
export const FOG_COLOR = 0x5a5d63;

interface Lamp { light: THREE.PointLight; fire: FireSpec | null; level: number }

/** Everything solid, as geometry. Kept apart from the renderer so tests can look at it. */
export function layOut(high: boolean): { square: Kit; village: Kit; cage: Kit; fires: FireSpec[] } {
  const fires: FireSpec[] = [], square = new Kit(dice(1381)), village = new Kit(dice(1350)), cg = new Kit(dice(7));
  buildSquare(square, fires);
  buildVillage(village, fires, high);
  tufts(village, high ? 3400 : 1100, landHeight);
  cage(cg);
  return { square, village, cage: cg, fires };
}

export class Arena {
  group = new THREE.Group();
  sun: THREE.DirectionalLight;
  readonly time: THREE.IUniform<number> = { value: 0 };
  /** Painted surfaces and drifting noise, shared with the smithy. */
  readonly mats: Record<Mat, THREE.Material>;
  readonly cloud: THREE.Texture;
  private fires: FireSpec[];
  private lamps: Lamp[] = [];
  private cage = new THREE.Group();
  private motes: THREE.Points;

  constructor(scene: THREE.Scene, preset: Preset, renderer: THREE.WebGLRenderer) {
    const high = preset.lush, size = preset.textures, d = dice(99);
    installFog();
    scene.add(this.group);
    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0135);

    const forge = new TextureForge(renderer);
    const cloud = (this.cloud = forge.surface('cloud', 512).map);
    const sky = skyDome(cloud, this.time);
    this.group.add(sky);
    // Image-based light from the sky itself, so steel and puddles have something to reflect.
    const envScene = new THREE.Scene(), envGround = new THREE.Mesh(new THREE.CircleGeometry(170, 16), new THREE.MeshBasicMaterial({ color: 0x2a221a }));
    envGround.rotation.x = -Math.PI / 2; envGround.position.y = -2; envScene.add(sky.clone(), envGround);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0, 1, 300).texture;
    scene.environmentIntensity = 1.5;
    pm.dispose();

    this.sun = new THREE.DirectionalLight(0xffc48c, 4.2);
    this.sun.position.copy(SUN).multiplyScalar(40);
    this.sun.castShadow = preset.shadows > 0;
    const sc = this.sun.shadow.camera;
    sc.left = -20; sc.right = 20; sc.top = 14; sc.bottom = -13; sc.near = 5; sc.far = 75;
    this.sun.shadow.mapSize.set(preset.shadows || 1, preset.shadows || 1); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    // A cool fill from the opposite side so figures read against the gloom. No shadows.
    const fill = new THREE.DirectionalLight(0x8ea4c4, 0.9);
    fill.position.set(20, 14, 24);
    this.group.add(new THREE.HemisphereLight(0x9fb0c8, 0x4a3d30, 1.5), this.sun, this.sun.target, fill);

    const plan = layOut(high);
    this.fires = plan.fires;
    const mats = (this.mats = sceneryMaterials(forge, size, cloud, this.time));
    const put = (k: Kit, into: THREE.Object3D, shadows: boolean) => {
      for (const [m, g] of k.merge()) {
        const o = new THREE.Mesh(g, mats[m]);
        o.castShadow = shadows && m !== 'glow' && m !== 'foliage'; o.receiveShadow = shadows && m !== 'glow';
        o.matrixAutoUpdate = false; into.add(o);
      }
    };
    put(plan.square, this.group, true);
    // Beyond the shadow map's reach, and its long shadows would only black out the square.
    put(plan.village, this.group, false);
    this.cage.position.copy(CAGE_AT); put(plan.cage, this.cage, true); this.group.add(this.cage);

    const stains: Stain[] = [[0, 0, 2.0, 0], [-7.5, 6, 2.3, 0], [8, -6.5, 1.1, 0], ...SQUARE_FIRES.map(([x, z]): Stain => [x, z, 2.3, 1]), ...this.fires.filter((f) => f.lights && f.size > 1).map((f): Stain => [f.x, f.z, 6, 1])];
    // The ground's shader is the dearest in the scene and the sky covers half the screen. Drawing both after
    // everything solid means only the parts that end up visible are paid for.
    const ground = buildGround(forge, size, cloud, stains, this.time, high);
    ground.renderOrder = 1;
    this.group.add(ground);
    forge.dispose();

    this.motes = motes(this.fires, this.time, d, high);
    this.group.add(flames(this.fires, cloud, this.time), smoke(this.fires, cloud, this.time, d, high), this.motes, rain(this.time, d, high ? 1500 : 500), crows(this.time, d, high ? 14 : 7));

    // These move to whichever fires are nearest. The number never changes, because changing it recompiles every material.
    for (let i = 0; i < preset.lights; i++) {
      const light = new THREE.PointLight(0xff7a2a, 0, 24, 1.7);
      this.lamps.push({ light, fire: null, level: 0 }); this.group.add(light);
    }
  }

  update(dt: number, cam: THREE.Vector3, pixelRatio: number): void {
    const t = (this.time.value += dt);
    // The nearest fires get the lights. One that loses its light fades out before the light moves on.
    const near = this.fires.filter((f) => f.lights).sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z)).slice(0, this.lamps.length);
    const free = near.filter((f) => !this.lamps.some((l) => l.fire === f));
    for (const l of this.lamps) {
      const keep = l.fire !== null && near.includes(l.fire);
      l.level += ((keep ? 1 : 0) - l.level) * (1 - Math.exp(-5 * dt));
      if (!keep && l.level < 0.03) { l.fire = free.shift() ?? null; if (l.fire) l.light.position.set(l.fire.x, l.fire.y + 0.9 * l.fire.size, l.fire.z); }
      const s = l.light.id * 1.7, n = Math.sin(t * 11 + s) * 0.5 + Math.sin(t * 23.7 + s * 2) * 0.3 + Math.sin(t * 5.3 + s) * 0.2;
      l.light.intensity = l.fire ? 30 * l.fire.size * l.level * (1 + n * 0.2) : 0;
    }
    this.cage.rotation.set(Math.sin(t * 0.63) * 0.03, Math.sin(t * 0.21) * 0.6, Math.sin(t * 0.8) * 0.05);
    const m = this.motes.material as THREE.ShaderMaterial;
    m.uniforms.px.value = window.innerHeight * pixelRatio;
  }
}
