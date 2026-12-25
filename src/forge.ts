import type { GameAudio } from './audio/audio';
import { SongPlayer } from './audio/song';
import { KITS, WEAPONS } from './data/gear';
import { WAVES } from './data/waves';
import { Strikes } from './input/strikes';
import type { GameRenderer } from './render/renderer';
import { cellAt, finishHeat, ForgeRun, forgingFor } from './sim/forge';
import type { World } from './sim/world';
import { ForgeUI } from './ui/forge';

// A visit to the smithy between fights: the bench, one heat at the anvil, the verdict, and out again.
// The rules are in sim/forge.ts, the room in render/smithy.ts, the tune in audio/song.ts.

export interface ForgeExits {
  /** The work on the weapon changed: save it. */
  worked(): void;
  /** He left without finishing a heat. */
  back(): void;
  /** On to the next fight. */
  next(): void;
}

export class Forge {
  private ui = new ForgeUI();
  private strikes = new Strikes();
  private player: SongPlayer;
  private world!: World;
  private run: ForgeRun | null = null;
  private paused = false;
  /** Where the mouse was when its path was last looked at, on the striking plane. */
  private from: { x: number; y: number; stamp: number } | null = null;

  constructor(private renderer: GameRenderer, private audio: GameAudio, private exits: ForgeExits) {
    this.player = new SongPlayer(audio);
    this.strikes.onPress = (hand, dir, stamp) => {
      const run = this.run!, t = this.player.timeOf(stamp);
      const near = run.notes.find((n) => !n.verdict && n.hand === hand && Math.abs(n.t - t) < 0.2) ?? null;
      run.press(hand, dir, t);
      renderer.smithy.swing(hand, dir, near);
    };
    this.strikes.onMove = (px, py, stamp) => {
      const p = renderer.smithy.onPlane(px, py), run = this.run!, a = this.from;
      const want = run.notes.find((n) => !n.verdict);
      if (want) renderer.smithy.lead(want.hand, p.x, p.y);
      if (!a) { this.from = { ...p, stamp }; return; }
      // A fast mouse reports every millisecond, a pixel at a time, which has no direction to speak of. Look at it in strides.
      const dt = stamp - a.stamp;
      if (dt < 8) return;
      run.sweep(a.x, a.y, p.x, p.y, Math.hypot(p.x - a.x, p.y - a.y) / (Math.min(dt, 30) / 1000), this.player.timeOf(stamp));
      this.from = { ...p, stamp };
    };
  }

  private get weapon(): string { return WEAPONS[KITS[this.world.kitId].weapon].name; }

  open(world: World): void {
    this.world = world; this.run = null;
    this.audio.start(); this.audio.setMusic('menu');
    this.renderer.smithy.reset();
    this.ui.bench(forgingFor(world.wave.index).song, this.weapon, world.forge, () => this.light(), () => this.leave());
  }
  private leave(): void { this.stop(); this.ui.hide(); this.exits.back(); }
  private stop(): void {
    this.run = null; this.paused = false; this.strikes.enabled = false; this.from = null;
    this.player.stop(); document.body.classList.remove('striking');
  }

  private light(): void {
    const { song, difficulty } = forgingFor(this.world.wave.index);
    this.audio.setMusic('forge');
    this.run = new ForgeRun(song, difficulty, this.world.wave.index + 1);
    this.ui.begin(); this.paused = false; this.from = null;
    this.player.start(this.run.song, performance.now());
    this.strikes.enabled = true; document.body.classList.add('striking');
  }
  /** Esc, or the window losing sight of the player. */
  pause(on = !this.paused): void {
    if (!this.run || on === this.paused) return;
    this.paused = on; this.strikes.enabled = !on; this.from = null;
    document.body.classList.toggle('striking', !on);
    this.player.pause(on, performance.now());
    if (on) this.ui.pause(() => this.pause(false), () => this.leave()); else this.ui.unpause();
  }
  enter(): void { this.ui.enter(); }

  private finish(): void {
    const r = this.run!.result(), w = this.world;
    this.stop(); this.audio.setMusic('menu');
    w.setForge(finishHeat(w.forge, r)); w.forged = true;
    this.exits.worked();
    const show = () => this.ui.result(r, this.weapon, w.forge, `Next: ${WAVES[w.wave.index + 1].title}`,
      (track) => { w.setForge({ ...w.forge, [track]: w.forge[track] + 1 }); this.exits.worked(); show(); },
      () => { this.ui.hide(); this.exits.next(); });
    show();
  }

  frame(dt: number): void {
    const run = this.run, t = run ? this.player.update(performance.now()) : 0;
    if (run && !this.paused) {
      this.strikes.poll(performance.now());
      for (const { note, verdict } of run.update(t)) {
        this.renderer.smithy.verdict(note, verdict); this.player.strike(verdict, note.freq);
        const c = cellAt(note.col, note.row), p = this.renderer.smithy.toScreen(c.x, c.y);
        this.ui.pop(verdict, p.x, p.y);
      }
      this.ui.tally(run.combo, run.standing, t / run.song.length);
      this.ui.countIn(t < run.song.beat * 4 ? 4 - Math.floor(Math.max(0, t) / run.song.beat) : 0);
      if (run.done(t)) { this.finish(); return; }
    }
    this.renderer.smithy.update(this.paused ? 0 : dt, run, t);
    this.renderer.forgeFrame(dt);
  }
  /** For tests: the heat in progress and its clock. */
  get debug(): { run: ForgeRun | null; time: number } { return { run: this.run, time: this.player.timeOf(performance.now()) }; }
}
