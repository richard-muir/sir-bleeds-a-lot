import { describe, expect, it } from 'vitest';
import { FORGE, SONGS } from '../src/data/forge';
import { WEAPONS } from '../src/data/gear';
import { MOVESETS } from '../src/data/moves';
import { WAVES } from '../src/data/waves';
import { cellAt, finishHeat, forgedMoveset, forgeLevel, ForgeRun, forgingFor, makeChart, noWork, unspent, VEC, writeOut } from '../src/sim/forge';
import { World } from '../src/sim/world';

const heat = (wave = 0) => { const f = forgingFor(wave); return new ForgeRun(f.song, f.difficulty, wave + 1); };
const waves = WAVES.slice(0, -1).map((_, i) => i);
/** Play a whole heat with the keys, every strike this many seconds off the beat. */
const play = (r: ForgeRun, off = 0) => { for (const n of r.notes) { r.update(n.t + off - 1e-6); r.press(n.hand, n.dir, n.t + off); } r.update(r.song.length); return r.result(); };

describe('forge tunes', () => {
  it('are written in whole bars', () => { for (const s of SONGS) expect(writeOut(s).steps.length).toBe(s.form.length * 32); });
  it('every wave that can be followed by a forging has one, and it gets busier', () => {
    const rate = waves.map((w) => { const r = heat(w); return r.notes.length / r.song.length; });
    expect(rate[0]).toBeLessThan(1.6);
    expect(rate.at(-1)!).toBeGreaterThan(rate[0] * 1.4);
    expect(Math.max(...rate)).toBeLessThan(4.5);
  });
});

describe('forge billets', () => {
  it('are the same every time, in order, on the eighth, with time to see the first', () => {
    for (const w of waves) {
      const { song, difficulty } = forgingFor(w), s = writeOut(song), a = makeChart(s, difficulty, 5);
      expect(makeChart(s, difficulty, 5)).toEqual(a);
      expect(a[0].t).toBeGreaterThanOrEqual(FORGE.approach);
      a.forEach((n, i) => { if (i) expect(n.t).toBeGreaterThanOrEqual(a[i - 1].t); const e = (n.t / s.beat) * 2; expect(Math.abs(e - Math.round(e))).toBeLessThan(1e-6); });
      expect(a.at(-1)!.t).toBeLessThan(s.length - 0.3);
    }
  });
  it('one mouse can strike everything: pairs share a swing and lie along it', () => {
    let pairs = 0;
    for (const w of waves) {
      const ns = heat(w).notes;
      for (let i = 1; i < ns.length; i++) {
        const [a, b] = [ns[i - 1], ns[i]];
        if (b.t - a.t > 1e-6) continue;
        pairs++;
        expect(a.dir).toBe(b.dir); expect(a.hand).not.toBe(b.hand);
        const p = cellAt(a.col, a.row), q = cellAt(b.col, b.row), [vx, vy] = VEC[a.dir];
        expect(Math.abs((q.x - p.x) * vy - (q.y - p.y) * vx)).toBeLessThan(1e-6);
        expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThan(0.1);
        const r = new ForgeRun(forgingFor(w).song, forgingFor(w).difficulty, w + 1), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        r.sweep(mx - vx, my - vy, mx + vx, my + vy, 9, a.t);
        expect(r.update(a.t).filter((x) => x.verdict !== 'missed')).toHaveLength(2);
      }
    }
    expect(pairs).toBeGreaterThan(5);
  });
  it('one hand is never asked for two billets faster than a quarter of a second', () => {
    for (const w of waves) for (const hand of [0, 1]) { const ns = heat(w).notes.filter((n) => n.hand === hand); for (let i = 1; i < ns.length; i++) expect(ns[i].t - ns[i - 1].t).toBeGreaterThan(0.24); }
  });
});

describe('striking', () => {
  it('on the beat is masterwork, late is worse, and nothing at all is crude', () => {
    const best = play(heat(9));
    expect(best.quality).toBeCloseTo(1); expect(best.grade.id).toBe('masterwork'); expect(best.bestCombo).toBe(best.total);
    expect(play(heat(9), 0.09).grade.id).toBe('fine');
    const idle = heat(9); idle.update(idle.song.length);
    expect(idle.result().grade.id).toBe('crude'); expect(idle.result().counts.missed).toBe(idle.notes.length);
  });
  it('the wrong way spoils a billet; an empty swing costs nothing', () => {
    const r = heat(), n = r.notes[0], wrong = n.dir === 'up' ? 'down' : 'up';
    r.press(n.hand, n.dir, n.t - 1); expect(r.update(n.t - 1)).toEqual([]);
    r.press(n.hand, wrong, n.t); expect(r.update(n.t)[0].verdict).toBe('bad');
  });
  it('the mouse must go through the billet, the right way, at a swing and in time', () => {
    const at = (o: { dx?: number; back?: boolean; speed?: number; off?: number }) => {
      const r = heat(), n = r.notes[0], c = cellAt(n.col, n.row), [vx, vy] = VEC[n.dir], s = o.back ? -1 : 1, x = c.x + (o.dx ?? 0) * vy, y = c.y + (o.dx ?? 0) * vx;
      r.sweep(x - vx * s, y - vy * s, x + vx * s, y + vy * s, o.speed ?? 8, n.t + (o.off ?? 0));
      return r.update(n.t + (o.off ?? 0))[0]?.verdict;
    };
    expect(at({})).toBe('true'); expect(at({ off: -0.09 })).toBe('good'); expect(at({ dx: 0.8 })).toBeUndefined();
    expect(at({ speed: 1 })).toBeUndefined(); expect(at({ back: true })).toBe('bad');
    expect(at({ back: true, off: -0.12 })).toBeUndefined(); // drawing back for the swing
    expect(at({ off: -0.3 })).toBeUndefined();
  });
});

describe('what forging does to the sword', () => {
  const crude = { ...play(heat()), grade: FORGE.grades.at(-1)! };
  it('always helps, and stops at five levels', () => {
    let w = noWork();
    for (let i = 0; i < 40; i++) { const was = w.work; w = finishHeat(w, crude); expect(w.work).toBeGreaterThanOrEqual(was); expect(w.keen).toBeGreaterThan(0); }
    expect(forgeLevel(w)).toMatchObject({ level: 5, need: 0 }); expect(unspent(w)).toBe(5);
  });
  it('is felt in the fight: damage, speed, stamina and stagger, but not the shield', () => {
    const w = new World(1), base = MOVESETS.oneHandShield.moves;
    w.setForge({ work: 9, edge: 1, balance: 1, spine: 1, keen: 0.1 });
    expect(w.knight.weapon!.damage).toBeCloseTo(WEAPONS.armingSword.damage * 1.05 * 1.1);
    const m = w.knight.moveset.moves;
    expect(m.l1.windup).toBeLessThan(base.l1.windup); expect(m.l1.stamina).toBeLessThan(base.l1.stamina); expect(m.l1.poise).toBeGreaterThan(base.l1.poise);
    expect(m.bash).toEqual(base.bash); expect(forgedMoveset(MOVESETS.oneHandShield, noWork())).toBe(MOVESETS.oneHandShield);
  });
  it('survives a retry, is spent by a victory, and never reaches a boss with the same sword', () => {
    const w = new World(1), work = { work: 5, edge: 2, balance: 0, spine: 0, keen: 0.12 };
    w.setForge(work); w.retryWave();
    expect(w.knight.weapon!.damage).toBeCloseTo(WEAPONS.armingSword.damage * 1.1 * 1.12);
    w.startWave(4);
    expect(w.boss!.weapon).toBe(WEAPONS.armingSword); expect(w.boss!.moveset).toBe(MOVESETS[w.boss!.def.moveset]);
    w.debugClear();
    expect(w.forge).toEqual({ ...work, keen: 0 }); expect(w.knight.weapon!.damage).toBeCloseTo(WEAPONS.armingSword.damage * 1.1);
  });
});
