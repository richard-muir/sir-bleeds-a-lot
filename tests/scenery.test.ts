import { describe, expect, it } from 'vitest';
import { layOut } from '../src/render/arena';
import { landHeight } from '../src/render/scenery/ground';
import type { Kit } from '../src/render/scenery/kit';
import { GATES, World } from '../src/sim/world';

// The scenery is only for show: the simulation knows about the well, the cart, the gibbet and the
// palisade and nothing else. So nothing else may stand where a fighter could walk through it.
const plan = layOut(true);
function* corners(k: Kit): Generator<[number, number, number, string]> {
  for (const { mat, geo } of k.pieces) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) yield [p.getX(i), p.getY(i), p.getZ(i), mat]; }
}

describe('battlefield', () => {
  it('has nothing tall and solid in open ground', () => {
    const w = new World(1), bad: string[] = [];
    for (const kit of [plan.square, plan.village]) for (const [x, y, z, mat] of corners(kit)) {
      if (mat === 'foliage' || y < 0.35 || y > 2.3 || Math.hypot(x, z) > w.radius - 0.7) continue;
      const known = w.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 1.4), fire = plan.fires.some((f) => Math.hypot(x - f.x, z - f.z) < 1.1);
      if (!known && !fire) bad.push(`${mat} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
  it('leaves the way through every gate clear', () => {
    for (const g of GATES) for (const kit of [plan.square, plan.village]) for (const [x, y, z, mat] of corners(kit)) {
      const along = x * Math.sin(g) + z * Math.cos(g), across = x * Math.cos(g) - z * Math.sin(g);
      if (mat !== 'foliage' && along > 15.5 && along < 20 && Math.abs(across) < 1.2 && y > 0.35 && y < 2.3) throw new Error(`gate ${g} blocked by ${mat} at ${x}, ${y}, ${z}`);
    }
  });
  it('is flat wherever anyone fights', () => { for (let a = 0; a < 6.28; a += 0.1) for (let r = 0; r <= 20; r += 2) expect(Math.abs(landHeight(Math.sin(a) * r, Math.cos(a) * r))).toBe(0); });
  it('is sound geometry within its triangle budget, and the same every time', () => {
    let n = 0, sum = 0;
    for (const kit of [plan.square, plan.village, plan.cage]) for (const [x, y, z] of corners(kit)) { n++; sum += x + y + z; }
    expect(Number.isFinite(sum)).toBe(true);
    expect(n / 3).toBeLessThan(170_000);
    let again = 0;
    const p2 = layOut(true); for (const kit of [p2.square, p2.village, p2.cage]) for (const [x, y, z] of corners(kit)) again += x + y + z;
    expect(again).toBe(sum);
  });
});
