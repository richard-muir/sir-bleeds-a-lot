import { describe, expect, it } from 'vitest';
import { Governor, LADDER } from '../src/render/governor';
import { presetFor, shortGpuName } from '../src/render/quality';

/** Run for some seconds on a machine whose frame time depends on the rung; returns every rung visited. */
function play(g: Governor, seconds: number, cost: (level: number) => number): number[] {
  const seen = [g.level];
  for (let t = 0; t < seconds * 1000;) { const ms = cost(g.level); t += ms; if (g.frame(ms)) seen.push(g.level); }
  return seen;
}
const vsync = (ms: number) => Math.max(16.7, ms);

describe('frame-rate governor', () => {
  it('leaves a fast machine alone', () => {
    expect(play(new Governor(), 60, () => 16.7)).toEqual([0]);
  });
  it('steps down until the game runs at 60, then holds', () => {
    const g = new Governor(), cost = (l: number) => vsync(30 * LADDER[l].scale ** 2);
    play(g, 10, cost);
    expect(cost(g.level)).toBeLessThan(20.5);
    // It may try the sharper picture again, but less and less often.
    expect(play(g, 300, cost).length).toBeLessThan(14);
    expect(cost(g.level)).toBeLessThan(33);
  });
  it('sharpens again when the load lifts', () => {
    const g = new Governor(4);
    play(g, 60, () => 16.7);
    expect(g.level).toBe(0);
  });
  it('gives the picture back when fewer pixels do not help', () => {
    const g = new Governor();
    play(g, 30, () => 33.3);
    expect(g.level).toBe(0);
  });
  it('ignores a single hitch and a sleeping tab', () => {
    const g = new Governor();
    for (let i = 0; i < 600; i++) expect(g.frame(i % 50 === 0 ? 120 : i === 301 ? 90_000 : 16.7)).toBe(false);
  });
});

describe('preset guess', () => {
  it('knows built-in graphics from a graphics card', () => {
    expect(presetFor('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(presetFor('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(presetFor('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('low');
    expect(presetFor('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(presetFor('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe('high');
    expect(presetFor('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe('low');
    expect(presetFor('')).toBe('medium');
  });
  it('shortens names for the settings screen', () => {
    expect(shortGpuName('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('Intel Iris Xe Graphics');
    expect(shortGpuName('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe('Apple M2');
  });
});
