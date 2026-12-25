import { pitch, type Song, type Verdict } from '../sim/forge';
import type { GameAudio } from './audio';

// Plays the forge's tune and keeps its time. The sound card's clock is the truth: billets, strikes and
// music are all placed by `time()`, so nothing can drift apart however the frame rate behaves.

const TRIADS: [bass: string, notes: string][] = [['D', 'DFA'], ['C', 'CEG'], ['F', 'FAC'], ['G', 'GBD'], ['A', 'ACE']];
/** How far ahead of the clock to schedule. Longer than any hitch a browser is likely to have. */
const AHEAD = 1;

export class SongPlayer {
  private bus: GainNode | null = null;
  private song: Song | null = null;
  /** When the song starts: on the sound card's clock, or on the page's if there is no sound. */
  private at = 0;
  private sounding = false;
  private next = 0;
  private now = 0;
  private stamp = 0;
  private roots: number[] = [];
  private paused = false;

  constructor(private audio: GameAudio) {}

  start(song: Song, stamp: number): void {
    this.stop();
    const c = this.audio.ctx, lead = 0.35;
    this.song = song; this.next = 0; this.paused = false;
    this.sounding = !!c && c.state === 'running';
    this.at = this.sounding ? c!.currentTime + lead : stamp / 1000 + lead;
    this.now = -lead; this.stamp = stamp;
    if (!this.sounding) return;
    this.bus = c!.createGain(); this.bus.gain.value = 2.2; this.bus.connect(this.audio.musicBus);
    for (let i = 0; i < 4; i++) this.tap(i === 3, lead + i * song.beat);
    this.roots = this.harmonise(song);
  }
  stop(): void {
    this.bus?.disconnect(); this.bus = null; this.song = null;
    if (this.paused) { this.paused = false; void this.audio.ctx?.resume(); }
  }
  /** Freezing the sound card freezes the tune and the clock together. */
  pause(on: boolean, stamp: number): void {
    if (on === this.paused || !this.song) return;
    this.paused = on;
    if (this.sounding) { if (on) void this.audio.ctx!.suspend(); else void this.audio.ctx!.resume(); }
    else if (!on) this.at += (stamp - this.stamp) / 1000;
    this.stamp = stamp;
  }

  /** Once a frame: move the clock, and put the next second of music in the queue. */
  update(stamp: number): number {
    const dt = Math.max(0, (stamp - this.stamp) / 1000);
    this.stamp = stamp;
    if (!this.song || this.paused) return this.now;
    if (!this.sounding) return (this.now = stamp / 1000 - this.at);
    const c = this.audio.ctx!;
    if (c.state !== 'running') return this.now;
    // What is being heard now, not what was last handed over. The card's clock moves in small jumps, so ease on to it.
    const heard = c.currentTime - this.at - (c.outputLatency || c.baseLatency || 0), guess = this.now + dt, off = heard - guess;
    this.now = Math.abs(off) > 0.08 ? heard : guess + off * 0.08;
    const until = c.currentTime - this.at + AHEAD;
    for (; this.next < this.song.steps.length && this.song.steps[this.next].t < until; this.next++) this.play(this.next);
    return this.now;
  }
  /** The song's time when an input event happened, which is usually a little before the frame that sees it. */
  timeOf(stamp: number): number { return this.now + (this.paused ? 0 : Math.max(-0.25, Math.min(0.25, (stamp - this.stamp) / 1000))); }

  // ---------------------------------------------------------------- the band

  /** A bass note for each bar: the root of whichever chord holds most of the tune. */
  private harmonise(song: Song): number[] {
    const roots: number[] = [];
    for (let b = 1; b <= song.steps[song.steps.length - 1].bar; b++) {
      const notes = song.steps.filter((s) => s.bar === b && s.freq);
      const score = (t: string) => notes.reduce((n, s) => n + ([...t].some((x) => { const r = s.freq / pitch(`${x}4`), o = Math.log2(r); return Math.abs(o - Math.round(o)) < 0.01; }) ? (s.step % 4 ? 1 : 2) : 0), 0);
      const best = TRIADS.reduce((p, q) => (score(q[1]) > score(p[1]) ? q : p));
      roots[b] = pitch(`${best[0]}2`);
    }
    return roots;
  }
  private play(i: number): void {
    const a = this.audio, song = this.song!, s = song.steps[i], out = this.bus!, at = this.at + s.t - a.ctx!.currentTime;
    if (at < -0.05) return;
    const phrase = Math.floor((s.bar - 1) / 4), full = phrase > 0, last = phrase === song.def.form.length - 1;
    if (s.step === 0 || s.step === 4) { a.tone('sine', 98, 46, 0.6, 0.003, 0.24, out, at); a.burst('lowpass', 520, 150, 1, 0.26, 0.002, 0.1, out, at); }
    if (s.step === 2 || s.step === 6) a.burst('bandpass', 1900, 1500, 2, 0.2, 0.002, 0.08, out, at);
    if (full && s.step % 2) a.burst('highpass', 6000, 5200, 1, 0.035, 0.002, 0.04, out, at);
    const root = this.roots[s.bar], bar = song.beat * 4;
    if (s.step === 0) { a.tone('sawtooth', root, root, 0.06, 0.03, bar * 0.9, out, at); a.tone('sine', root, root, 0.2, 0.02, bar * 0.8, out, at); a.tone('sawtooth', root * 1.5, root * 1.5, 0.03, 0.03, bar * 0.9, out, at); }
    if (s.step === 4 || s.step === 7) a.tone('sine', root, root, 0.13, 0.01, 0.3, out, at);
    if (s.freq) { a.pluck(s.freq, 0.24, out, at); if (phrase >= 2) a.reed(s.freq * (last ? 2 : 1), out, at); }
  }
  /** The count: a hammer on the bare anvil. */
  private tap(up: boolean, at: number): void { for (const [m, g] of [[1, 0.16], [2.76, 0.09], [5.4, 0.04]]) this.audio.tone('triangle', (up ? 1174.7 : 880) * m, (up ? 1174.7 : 880) * m, g, 0.001, 0.22, this.audio.sfx, at); }

  // ---------------------------------------------------------------- the hammer

  /** A strike rings the note of the tune it fell on, so good work can be heard. */
  strike(v: Verdict, freq: number): void {
    const a = this.audio;
    if (!a.ctx || a.ctx.state !== 'running') return;
    if (v === 'missed') { a.burst('bandpass', 900, 260, 1, 0.12, 0.02, 0.2); return; }
    if (v === 'bad') { a.tone('sine', 130, 60, 0.4, 0.002, 0.12); a.burst('lowpass', 900, 300, 1, 0.3, 0.002, 0.07); return; }
    const f = (freq || pitch('D5')) * 2, clean = v === 'true' ? 1 : v === 'good' ? 0.75 : 0.5;
    for (const [m, g, d] of [[1, 0.2, 0.7], [2.76, 0.12, 0.35], [5.4, 0.06, 0.16]]) a.tone('triangle', f * m, f * m * 0.998, g * clean, 0.001, d * clean);
    a.burst('highpass', 3200, 5200, 0.8, 0.2, 0.001, 0.05);
    a.tone('sine', 170, 62, 0.5, 0.002, 0.11);
  }
}
