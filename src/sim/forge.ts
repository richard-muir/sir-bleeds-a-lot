import { FORGE, SONGS } from '../data/forge';
import { WAVES } from '../data/waves';
import { Rng } from './rng';
import type { MoveDef, Moveset, WeaponDef } from './types';

// The Smithy: what forging does to a weapon, and the rules of the rhythm game that earns it.
// Like the rest of src/sim this knows nothing of the screen, the speakers or the keyboard. It is
// handed strikes with a time on them, so the same strikes always give the same result.

// ---------------------------------------------------------------- the weapon

export type ForgeTrack = 'edge' | 'balance' | 'spine';
/** Everything the smith has done to one weapon. Saved as it stands. */
export interface ForgeWork {
  /** Work put in so far; decides the forge level. */
  work: number;
  edge: number; balance: number; spine: number;
  /** Extra damage from a fresh edge. Lasts until the next fight is won. */
  keen: number;
}
export const noWork = (): ForgeWork => ({ work: 0, edge: 0, balance: 0, spine: 0, keen: 0 });

/** Forge level, and how far along the next one is. */
export function forgeLevel(w: ForgeWork): { level: number; into: number; need: number } {
  let left = w.work, level = 0;
  for (const need of FORGE.levels) { if (left < need) return { level, into: left, need }; left -= need; level++; }
  return { level, into: 0, need: 0 };
}
/** Levels earned but not yet spent on an improvement. */
export const unspent = (w: ForgeWork): number => forgeLevel(w).level - w.edge - w.balance - w.spine;

export function forgedWeapon(def: WeaponDef, w: ForgeWork): WeaponDef {
  return { ...def, damage: def.damage * (1 + FORGE.gain.damage * w.edge) * (1 + w.keen) };
}
/** The same moves, as they feel with a better sword. Bashes and charges are done with the shield, so they do not change. */
export function forgedMoveset(ms: Moveset, w: ForgeWork): Moveset {
  if (!w.balance && !w.spine) return ms;
  const G = FORGE.gain, moves: Record<string, MoveDef> = {};
  for (const [id, m] of Object.entries(ms.moves)) {
    moves[id] = m.reach !== undefined ? m : {
      ...m, windup: m.windup * (1 - G.windup * w.balance), recovery: m.recovery * (1 - G.recovery * w.balance), stamina: m.stamina * (1 - G.stamina * w.balance),
      poise: m.poise * (1 + G.poise * w.spine), wear: (m.wear ?? 1) * (1 + G.wear * w.spine),
    };
  }
  return { ...ms, moves };
}

// ---------------------------------------------------------------- the tune

export interface SongDef { id: string; title: string; bpm: number; /** Order of the phrases, by letter. */ form: string; phrases: Record<string, string> }
export interface SongStep { /** Seconds from the start of the song. */ t: number; bar: number; step: number; phrase: string; /** Bar within the phrase. */ line: number; freq: number }
export interface Song { def: SongDef; beat: number; /** Eighth notes, rests included (freq 0). */ steps: SongStep[]; length: number }

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function pitch(note: string): number {
  const m = /^([A-G])(\d)$/.exec(note);
  if (!m) throw new Error(`Not a note: "${note}"`);
  return 440 * 2 ** ((SEMITONE[m[1]] - 9) / 12 + (+m[2] - 4));
}
/** Write a song out in full. It opens with one bar of nothing but the count. */
export function writeOut(def: SongDef): Song {
  const beat = 60 / def.bpm, steps: SongStep[] = [];
  let bar = 1;
  for (const phrase of def.form) {
    def.phrases[phrase].split('|').forEach((text, line) => {
      const tokens = text.trim().split(/\s+/);
      if (tokens.length !== 8) throw new Error(`${def.title}, phrase ${phrase}, bar ${line + 1} has ${tokens.length} eighths`);
      tokens.forEach((n, step) => steps.push({ t: (bar * 4 + step / 2) * beat, bar, step, phrase, line, freq: n === '.' ? 0 : pitch(n) }));
      bar++;
    });
  }
  return { def, beat, steps, length: bar * 4 * beat };
}

// ---------------------------------------------------------------- the billets

export type Dir = 'up' | 'down' | 'left' | 'right';
export type Hand = 0 | 1;
export const LEFT: Hand = 0, RIGHT: Hand = 1;
export type Verdict = 'true' | 'good' | 'glancing' | 'bad' | 'missed';
export interface ForgeNote { id: number; t: number; hand: Hand; dir: Dir; col: number; row: number; freq: number; verdict: Verdict | null }

export const VEC: Record<Dir, [number, number]> = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const ACROSS: Record<Dir, [Dir, Dir]> = { up: ['left', 'right'], down: ['left', 'right'], left: ['down', 'up'], right: ['down', 'up'] };

/** Where a billet crosses the striking plane. */
export function cellAt(col: number, row: number): { x: number; y: number } {
  return { x: (col - 1.5) * FORGE.cell.w, y: FORGE.cell.floor + row * FORGE.cell.h };
}
/** The tune for the tale just fought, and how busy it is: 0 after the first wave, 1 after the last. */
export function forgingFor(wave: number): { song: SongDef; difficulty: number } {
  const tale = [...new Set(WAVES.map((w) => w.tale))].indexOf(WAVES[wave].tale);
  return { song: SONGS[Math.min(tale, SONGS.length - 1)], difficulty: wave / Math.max(1, WAVES.length - 2) };
}

/**
 * Lay billets on a tune. They fall on the beat first and on the melody as it gets harder. A phrase that
 * comes round again brings the same billets, so a player can learn it. Hands take turns, and anything
 * quick swings back the way it came, so that one mouse can do what two hands can.
 */
export function makeChart(song: Song, difficulty: number, seed: number): ForgeNote[] {
  const d = Math.max(0, Math.min(1, difficulty)), notes: ForgeNote[] = [], half = song.beat / 2;
  const phrases = new Map<string, Omit<ForgeNote, 'id'>[]>();
  const layPhrase = (phrase: string): Omit<ForgeNote, 'id'>[] => {
    const rng = new Rng(seed * 97 + phrase.charCodeAt(0)), out: Omit<ForgeNote, 'id'>[] = [];
    const first = song.steps.find((s) => s.phrase === phrase)!.bar;
    let hand: Hand = RIGHT, dir: Dir = 'up', last = -8;
    for (const s of song.steps.filter((x) => x.phrase === phrase && x.bar >= first && x.bar < first + 4)) {
      const at = s.line * 8 + s.step;
      if (s.line === 3 && s.step > 4) continue; // breathe
      const strong = s.step % 4 === 0, beat = s.step % 2 === 0;
      const chance = strong ? 1 : beat ? 0.3 + 0.6 * d + (s.freq ? 0.15 : 0) : s.freq ? 0.75 * d - 0.08 : 0;
      if (!rng.chance(chance)) continue;
      const gap = at - last;
      const back: Dir = OPPOSITE[dir], [p, q]: [Dir, Dir] = ACROSS[dir];
      dir = gap <= 1 || rng.chance(0.5) ? back : gap >= 4 && rng.chance(0.4) ? dir : rng.chance(0.5) ? p : q;
      hand = hand === RIGHT ? LEFT : RIGHT;
      const row = dir === 'down' ? rng.int(2) : dir === 'up' ? 1 + rng.int(2) : 1;
      // Quick pairs stay in the middle, side by side.
      const inner = gap <= 1 || d < 0.15 || rng.chance(0.5);
      const col = hand === LEFT ? (inner ? 1 : 0) : inner ? 2 : 3;
      const t = at * half;
      out.push({ t, hand, dir, col, row, freq: s.freq, verdict: null });
      // Two at once, in a line along the swing, so a single sweep takes both.
      if (strong && s.step === 0 && gap >= 2 && d > 0.2 && rng.chance(0.25 + 0.4 * d)) {
        const n = out[out.length - 1], side = dir === 'left' || dir === 'right';
        n.col = side ? (hand === LEFT ? 1 : 2) : n.col;
        const other: Hand = hand === LEFT ? RIGHT : LEFT;
        out.push({ ...n, hand: other, col: side ? (other === LEFT ? 1 : 2) : n.col, row: side ? n.row : n.row === 0 ? 1 : n.row - 1 });
      }
      last = at;
    }
    return out;
  };
  [...song.def.form].forEach((phrase, i) => {
    if (!phrases.has(phrase)) phrases.set(phrase, layPhrase(phrase));
    const start = (1 + i * 4) * 4 * song.beat;
    for (const n of phrases.get(phrase)!) notes.push({ ...n, id: notes.length, t: start + n.t });
  });
  return notes;
}

// ---------------------------------------------------------------- the forging

export interface ForgeResult { quality: number; grade: (typeof FORGE.grades)[number]; bestCombo: number; counts: Record<Verdict, number>; total: number }

/** One heat at the anvil. Feed it strikes and the time; it says what they were worth. */
export class ForgeRun {
  readonly song: Song;
  readonly notes: ForgeNote[];
  combo = 0;
  bestCombo = 0;
  private earned = 0;
  private counts: Record<Verdict, number> = { true: 0, good: 0, glancing: 0, bad: 0, missed: 0 };
  /** Verdicts since they were last collected. */
  private news: { note: ForgeNote; verdict: Verdict }[] = [];
  /** Notes before this one are settled. */
  private head = 0;

  constructor(song: SongDef, difficulty: number, seed: number) {
    this.song = writeOut(song);
    this.notes = makeChart(this.song, difficulty, seed);
  }

  private settle(note: ForgeNote, verdict: Verdict): void {
    note.verdict = verdict;
    this.counts[verdict]++;
    if (verdict === 'bad' || verdict === 'missed') this.combo = 0;
    else { this.earned += FORGE.worth[verdict]; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo); }
    this.news.push({ note, verdict });
  }
  private strike(note: ForgeNote, t: number): void {
    const off = Math.abs(t - note.t), W = FORGE.windows;
    this.settle(note, off <= W.true ? 'true' : off <= W.good ? 'good' : 'glancing');
  }
  private *near(t: number, within = FORGE.windows.glancing): Generator<ForgeNote> {
    for (let i = this.head; i < this.notes.length && this.notes[i].t <= t + within; i++) if (!this.notes[i].verdict && t - this.notes[i].t <= within) yield this.notes[i];
  }

  /** A key, stick or button: one hand swings one way. The billet that hand is nearest in time to takes it. */
  press(hand: Hand, dir: Dir, t: number): void {
    let best: ForgeNote | null = null, bs = Infinity;
    for (const n of this.near(t)) {
      const s = Math.abs(n.t - t) + (n.dir === dir ? 0 : 0.1);
      if (n.hand === hand && s < bs) { bs = s; best = n; }
    }
    if (!best) return;
    if (best.dir === dir) this.strike(best, t); else this.settle(best, 'bad');
  }

  /** The mouse moved from a to b across the striking plane. Whatever it cut through the middle of, the right way, is struck. */
  sweep(ax: number, ay: number, bx: number, by: number, speed: number, t: number): void {
    const S = FORGE.sweep, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (speed < S.speed || len < 1e-6) return;
    const ux = dx / len, uy = dy / len;
    for (const n of [...this.near(t)]) {
      const c = cellAt(n.col, n.row), along = (c.x - ax) * ux + (c.y - ay) * uy;
      if (along < 0 || along >= len || Math.abs((c.x - ax) * uy - (c.y - ay) * ux) > S.radius) continue;
      const [vx, vy] = VEC[n.dir];
      if (ux * vx + uy * vy >= Math.cos((S.angle * Math.PI) / 180)) this.strike(n, t);
      else if (Math.abs(t - n.t) <= S.spoil) this.settle(n, 'bad');
    }
  }

  /** Move the clock on: billets that got past are missed. Returns what has been settled since the last call. */
  update(t: number): { note: ForgeNote; verdict: Verdict }[] {
    for (let i = this.head; i < this.notes.length && this.notes[i].t < t - FORGE.windows.glancing; i++) if (!this.notes[i].verdict) this.settle(this.notes[i], 'missed');
    while (this.head < this.notes.length && this.notes[this.head].verdict) this.head++;
    return this.news.splice(0);
  }

  get quality(): number { return this.notes.length ? this.earned / this.notes.length : 0; }
  /** Share of the billets so far that went well, for the gauge. */
  get standing(): number { const n = Object.values(this.counts).reduce((a, b) => a + b, 0); return n ? this.earned / n : 1; }
  done(t: number): boolean { return t >= this.song.length; }
  result(): ForgeResult {
    const quality = this.quality;
    return { quality, grade: FORGE.grades.find((g) => quality >= g.from)!, bestCombo: this.bestCombo, counts: { ...this.counts }, total: this.notes.length };
  }
}

/** Put a finished heat into the weapon. Work always counts for something: a bad heat is a small gain, never a loss. */
export function finishHeat(w: ForgeWork, r: ForgeResult): ForgeWork {
  return { ...w, work: Math.min(w.work + r.grade.work, FORGE.levels.reduce((a, b) => a + b, 0)), keen: r.grade.keen };
}
