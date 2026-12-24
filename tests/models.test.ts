import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KITS, WEAPONS } from '../src/data/gear';
import { MOVESETS } from '../src/data/moves';
import { FIGHTERS } from '../src/data/peasants';
import { BREAKS, KNIGHT_WEAR, rollPerson } from '../src/render/folk';
import { MOVE_CLIP } from '../src/render/rig';

// The seams between the data files and the models: a typo here would only show up mid-fight.
const dir = new URL('../public/models/', import.meta.url);
const read = (f: string) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
const meshNames = (f: string): string[] => {
  const b = fs.readFileSync(new URL(f, dir));
  const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  return g.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined).map((n: { name: string }) => n.name);
};
const items = (f: string) => new Set(meshNames(f).map((n) => n.split('__')[0]));

describe('models match the game data', () => {
  const clips = read('animations.json'), tools = read('peasants.json').tools;
  it('every knight move has a clip with a hit window', () => {
    for (const id of Object.keys(MOVESETS.oneHandShield.moves)) expect(clips[MOVE_CLIP[id]]?.hit, id).toHaveLength(2);
  });
  it('every weapon a peasant can carry has a model', () => {
    const models = new Set(meshNames('farm_tools.glb'));
    for (const f of Object.values(FIGHTERS)) for (const w of f.weapons) { expect(models, w).toContain(WEAPONS[w].model); expect(tools).toHaveProperty(WEAPONS[w].model); }
  });
  it('every kit piece is worn, and comes off when it breaks', () => {
    const knight = items('knight.glb');
    for (const [id, wear] of Object.entries(KNIGHT_WEAR)) {
      for (const w of wear) expect(knight).toContain(w);
      for (const a of KITS[id].armour) for (const part of BREAKS[a] ?? ['nothing']) expect(wear, a).toContain(part);
    }
  });
  it('every peasant rolled can be dressed, and the same seed gives the same person', () => {
    const both = [items('peasants.glb'), items('peasants_lod1.glb')], knight = items('knight.glb');
    // Not every top has a trim, and only some moustaches fit some faces: those are allowed to be missing.
    const optional = /_Trim$|^Beard_/;
    for (const look of ['mob', 'farmhand', 'woodcutter', 'foreman']) for (let s = 0; s < 150; s++) {
      const p = rollPerson(look, s);
      expect(rollPerson(look, s)).toEqual(p);
      for (const i of p.wear.keys()) if (!optional.test(i)) for (const set of both) expect(set.has(i) || knight.has(i), i).toBe(true);
    }
  });
});
