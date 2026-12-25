import { FORGE, GRADE_LINES, TRACKS, VERDICTS } from '../data/forge';
import { forgeLevel, unspent, type ForgeResult, type ForgeTrack, type ForgeWork, type SongDef, type Verdict } from '../sim/forge';

// Everything the smithy says in words: the bench before a heat, the gauge during it, the verdict after.

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** The state of the weapon: five studs for its levels, and a bar towards the next. */
export function forgeStatus(name: string, w: ForgeWork): string {
  const l = forgeLevel(w), marks = TRACKS.filter((t) => w[t.id]).map((t) => `${t.name.toLowerCase()} ${'I'.repeat(w[t.id]).replace('IIIII', 'V').replace('IIII', 'IV')}`);
  return `<div class="work"><div class="studs" role="img" aria-label="Forge level ${l.level} of ${FORGE.levels.length}">${FORGE.levels.map((_, i) => `<i class="${i < l.level ? 'on' : ''}"></i>`).join('')}</div>
    <div class="bar"><i style="transform:scaleX(${l.need ? l.into / l.need : 1})"></i></div>
    <p>${name}, forge level ${l.level} of ${FORGE.levels.length}${l.need ? ` · ${l.need - l.into} more work to the next` : ' · there is nothing left to improve'}${marks.length ? `<br>${marks.join(' · ')}` : ''}</p></div>`;
}

export class ForgeUI {
  private root = document.createElement('div');
  private screen = document.createElement('div');
  private hud = document.createElement('div');
  private combo!: HTMLElement; private gauge!: HTMLElement; private song!: HTMLElement; private pops!: HTMLElement; private count!: HTMLElement; private grade!: HTMLElement;

  constructor() {
    this.root.className = 'forge hidden';
    this.hud.innerHTML = `<div class="song"><i></i></div><div class="count"></div>
      <div class="gauge"><span></span><div class="bar"><i></i>${FORGE.grades.filter((g) => g.from).map((g) => `<b style="left:${g.from * 100}%"></b>`).join('')}</div></div>
      <div class="chain"><b>0</b><span>in a row</span></div><div class="pops"></div>`;
    const q = (s: string) => this.hud.querySelector(s) as HTMLElement;
    this.combo = q('.chain'); this.gauge = q('.gauge .bar i'); this.grade = q('.gauge span'); this.song = q('.song i'); this.pops = q('.pops'); this.count = q('.count');
    this.root.append(this.hud, this.screen);
    document.getElementById('ui')!.append(this.root);
    this.hide();
  }

  private show(html: string, on: Record<string, () => void>): void {
    this.root.classList.remove('hidden');
    this.screen.className = 'screen dim'; this.screen.innerHTML = html;
    for (const [sel, fn] of Object.entries(on)) this.screen.querySelector(sel)?.addEventListener('click', fn);
  }
  hide(): void { this.root.classList.add('hidden'); }

  bench(song: SongDef, name: string, w: ForgeWork, go: () => void, back: () => void): void {
    this.hud.className = 'hidden';
    this.show(`<div class="panel"><p class="kicker">The Smithy</p><h3>${song.title}</h3>
      <p class="sub" style="margin:0 auto">Strike each billet as it reaches the anvil, on the beat, the way its mark points. The better the work, the better the sword.</p>
      ${forgeStatus(name, w)}
      <dl class="controls two"><dt>Mouse</dt><dd>Swing through every billet, along its mark</dd><dt>or both hands</dt><dd><b class="cold">WASD</b> strikes the blue, <b class="hot">arrow keys</b> the orange</dd><dt>Gamepad</dt><dd>Left stick for the blue, right stick for the orange</dd></dl>
      <div class="btns"><button class="btn primary" id="heat">Strike the iron</button><button class="btn" id="back">Not today</button></div></div>`, { '#heat': go, '#back': back });
  }
  begin(): void {
    this.screen.className = 'hidden'; this.screen.innerHTML = ''; this.hud.className = 'heat'; this.pops.innerHTML = '';
    this.tally(0, 1, 0);
  }
  pause(resume: () => void, leave: () => void): void {
    this.show(`<div class="panel"><h3>The iron is cooling</h3><p class="sub" style="margin:0 auto 14px">Leave now and this heat is wasted. You may start another.</p>
      <div class="btns"><button class="btn primary" id="res">Resume</button><button class="btn" id="leave">Leave the anvil</button></div></div>`, { '#res': resume, '#leave': leave });
  }
  unpause(): void { this.screen.className = 'hidden'; this.screen.innerHTML = ''; }

  tally(combo: number, standing: number, progress: number): void {
    this.combo.classList.toggle('on', combo >= 4); this.combo.firstElementChild!.textContent = String(combo);
    this.gauge.style.transform = `scaleX(${standing})`; this.song.style.transform = `scaleX(${Math.max(0, Math.min(1, progress))})`;
    this.grade.textContent = FORGE.grades.find((g) => standing >= g.from)!.name;
  }
  countIn(n: number): void { const s = n > 0 ? String(n) : ''; if (this.count.textContent !== s) this.count.textContent = s; }
  pop(v: Verdict, x: number, y: number): void {
    const d = document.createElement('div'); d.className = `pop ${v}`; d.textContent = VERDICTS[v];
    d.style.left = `${x}px`; d.style.top = `${y}px`;
    this.pops.append(d); setTimeout(() => d.remove(), 600);
  }

  result(r: ForgeResult, name: string, w: ForgeWork, next: string, choose: (t: ForgeTrack) => void, on: () => void): void {
    this.hud.className = 'hidden';
    const n = r.counts, spoiled = n.bad + n.missed, pick = unspent(w) > 0;
    this.show(`<div class="panel"><p class="kicker">${pct(r.quality)} true</p><h3>${r.grade.name}</h3><p class="sub" style="margin:0 auto">${GRADE_LINES[r.grade.id]}</p>
      <ul class="tally"><li><span>Struck true ${n.true} · Good ${n.good} · Glancing ${n.glancing} · Spoiled ${spoiled}</span></li><li><span>Longest run</span><b>${r.bestCombo}</b></li>
        <li><span>Fresh edge, for the next fight</span><b>+${pct(w.keen)} damage</b></li><li><span>Work put into the sword</span><b>+${r.grade.work}</b></li></ul>
      ${forgeStatus(name, w)}
      ${pick ? `<p class="kicker" style="margin-top:14px">A new forge level: choose one</p><div class="tracks">${TRACKS.map((t) => `<button class="btn" data-track="${t.id}"><b>${t.name}</b><span>${t.effect}</span><small>${t.note}</small></button>`).join('')}</div>`
      : `<div class="btns"><button class="btn primary" id="on">${next}</button></div>`}</div>`, { '#on': on });
    for (const b of this.screen.querySelectorAll<HTMLElement>('[data-track]')) b.addEventListener('click', () => choose(b.dataset.track as ForgeTrack));
  }
  /** Enter does whatever the red button does. */
  enter(): void { (this.screen.querySelector('.btn.primary') as HTMLElement | null)?.click(); }
}
