// Keeps the frame rate up on whatever machine this turns out to be. It watches how long frames really
// take and walks up and down a ladder of settings, most of which only change how many pixels are drawn.
// It knows nothing about three.js, so it can be tested with made-up frame times.

export interface Rung {
  /** Share of the preset's full resolution, per side. */
  scale: number;
  /** Redraw the shadows every this many frames. */
  shadowEvery: number;
  bloom: boolean;
}
export const LADDER: readonly Rung[] = [
  { scale: 1, shadowEvery: 1, bloom: true },
  { scale: 0.85, shadowEvery: 1, bloom: true },
  { scale: 0.74, shadowEvery: 2, bloom: true },
  { scale: 0.64, shadowEvery: 2, bloom: true },
  { scale: 0.55, shadowEvery: 2, bloom: false },
];

/** Frames slower than this (ms) mean step down; a steady run faster than FAST means there may be room to step up. */
const SLOW = 20.5, FAST = 17.6;
const WINDOW = 40, SETTLE = 12, PATIENCE = 6000, LONGEST = 240_000;

export class Governor {
  private times: number[] = [];
  private skip = 60; // start-up is always rough
  private good = 0;
  private patience = PATIENCE;
  /** Set after a step up: how long it has held, so a step that fails is undone and not soon tried again. */
  private trial = -1;
  /** Frame time when this slide began, and the rung it began on. */
  private slide: { ms: number; from: number } | null = null;
  private stuck = false;

  constructor(public level = 0) { this.level = Math.max(0, Math.min(LADDER.length - 1, Math.floor(level) || 0)); }
  get rung(): Rung { return LADDER[this.level]; }

  /** Something other than drawing is about to disturb the timing (a new wave, a pause): look away for a moment. */
  blink(frames = 30): void { this.times.length = 0; this.skip = Math.max(this.skip, frames); }

  /** Feed the time since the last frame. Returns true when the rung has changed. */
  frame(ms: number): boolean {
    if (ms > 400) { this.blink(); return false; } // the tab was hidden or the machine slept
    if (this.skip > 0) { this.skip--; return false; }
    this.times.push(ms);
    if (this.times.length < WINDOW) return false;
    // The median, so a single hitch does not cost resolution.
    const t = this.times.sort((a, b) => a - b)[WINDOW >> 1], span = this.times.reduce((a, b) => a + b, 0);
    this.times.length = 0;
    if (this.stuck) return false;

    if (t > SLOW) {
      this.good = 0;
      if (this.trial >= 0) this.patience = Math.min(LONGEST, this.patience * 3);
      this.trial = -1;
      this.slide ??= { ms: t, from: this.level };
      if (this.level < LADDER.length - 1) return this.go(this.level + (t > 34 ? 2 : 1));
      // At the bottom and no quicker for it: pixels are not what is slow (a browser saving battery at
      // 30 fps, say). Give the picture back and stop trying.
      if (this.slide.from < this.level && t > this.slide.ms * 0.88) { this.stuck = true; return this.go(this.slide.from); }
      return false;
    }
    this.slide = null;
    if (this.trial >= 0 && (this.trial += span) > PATIENCE) { this.trial = -1; this.patience = PATIENCE; }
    this.good = t < FAST ? this.good + span : 0;
    if (this.level > 0 && this.good > this.patience) { this.good = 0; this.trial = 0; return this.go(this.level - 1); }
    return false;
  }
  private go(level: number): boolean {
    const to = Math.max(0, Math.min(LADDER.length - 1, level)), changed = to !== this.level;
    this.level = to; this.skip = SETTLE;
    return changed;
  }
}
