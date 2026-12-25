// What each quality preset turns on, and the guess at which one suits this machine.

export type Quality = 'low' | 'medium' | 'high';
export interface Preset {
  /** Ceiling on device pixels per CSS pixel. The governor can go below it. */
  pixelRatio: number;
  /** Shadow map size; 0 for no shadows. */
  shadows: number;
  /** Redraw the shadows every this many frames. */
  shadowEvery: number;
  /** Bloom, colour grade, light shafts. */
  post: boolean;
  /** Fire lights. Every one is paid for on every pixel. */
  lights: number;
  textures: number;
  /** More grass, smoke, rain and rubble, and ripples in the puddles. */
  lush: boolean;
  /** How many peasants at once may use the close-up model. */
  detailed: number;
}
export const PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1, shadows: 0, shadowEvery: 1, post: false, lights: 2, textures: 512, lush: false, detailed: 0 },
  medium: { pixelRatio: 1, shadows: 1024, shadowEvery: 2, post: true, lights: 2, textures: 512, lush: false, detailed: 3 },
  high: { pixelRatio: 1.5, shadows: 2048, shadowEvery: 1, post: true, lights: 4, textures: 1024, lush: true, detailed: 6 },
};

/** Drawing on the processor: the browser is not using a graphics card at all. */
export const isSoftware = (gpu: string): boolean => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu);

/** Pick a preset from the graphics card's name. Built-in graphics get medium; so does a name we cannot place. */
export function presetFor(gpu: string): Quality {
  if (isSoftware(gpu) || /intel.*\bhd graphics|intel.*uhd graphics 6\d\d/i.test(gpu)) return 'low';
  if (/nvidia|geforce|quadro|\brtx\b|radeon.*\b(rx|pro)\b|\barc\b.*\b[ab]\d{3}|apple m\d/i.test(gpu)) return 'high';
  return 'medium';
}

let name: string | null = null;
export function gpuName(): string {
  if (name !== null) return name;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    name = gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { name = ''; }
  return name;
}
/** "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x9A49) Direct3D11 ...)" -> "Intel Iris Xe Graphics" */
export function shortGpuName(gpu: string): string {
  const m = /^ANGLE \([^,]*, (.*)\)$/.exec(gpu);
  return (m ? m[1] : gpu).replace(/^ANGLE Metal Renderer: /, '').replace(/\((R|TM)\)/gi, '').replace(/\s*\(0x.*$|\s+Direct3D.*$|,\s.*$/i, '').replace(/\s+/g, ' ').trim();
}
