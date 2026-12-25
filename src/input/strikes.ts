import { LEFT, RIGHT, type Dir, type Hand } from '../sim/forge';

// The forge's controls. Like input.ts, this turns devices into intentions and knows nothing of the rules:
// a key, stick or button is one hand swinging one way; the mouse (or a finger) is a path across the screen.

const KEYS: Record<string, [Hand, Dir]> = {
  KeyW: [LEFT, 'up'], KeyS: [LEFT, 'down'], KeyA: [LEFT, 'left'], KeyD: [LEFT, 'right'],
  ArrowUp: [RIGHT, 'up'], ArrowDown: [RIGHT, 'down'], ArrowLeft: [RIGHT, 'left'], ArrowRight: [RIGHT, 'right'],
};
// Standard mapping: the left pad and stick are the left hand, the face buttons and right stick the right.
const PAD: [number, Hand, Dir][] = [[12, LEFT, 'up'], [13, LEFT, 'down'], [14, LEFT, 'left'], [15, LEFT, 'right'], [3, RIGHT, 'up'], [0, RIGHT, 'down'], [2, RIGHT, 'left'], [1, RIGHT, 'right']];

export class Strikes {
  enabled = false;
  onPress: (hand: Hand, dir: Dir, stamp: number) => void = () => {};
  onMove: (x: number, y: number, stamp: number) => void = () => {};
  private down = new Set<number>();
  private flicked = [false, false];

  constructor() {
    window.addEventListener('keydown', (e) => {
      const k = KEYS[e.code];
      if (!this.enabled || !k) return;
      e.preventDefault();
      if (!e.repeat) this.onPress(k[0], k[1], e.timeStamp);
    });
    const move = (e: PointerEvent) => { if (this.enabled) for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) this.onMove(p.clientX, p.clientY, p.timeStamp || e.timeStamp); };
    window.addEventListener('pointermove', move);
  }

  /** Gamepads have no events: look once a frame. */
  poll(stamp: number): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    if (!pad || !this.enabled) return;
    for (const [i, hand, dir] of PAD) {
      const on = !!pad.buttons[i]?.pressed;
      if (on && !this.down.has(i)) this.onPress(hand, dir, stamp);
      if (on) this.down.add(i); else this.down.delete(i);
    }
    for (const hand of [LEFT, RIGHT]) {
      const x = pad.axes[hand * 2] ?? 0, y = pad.axes[hand * 2 + 1] ?? 0, far = Math.hypot(x, y);
      if (far > 0.7 && !this.flicked[hand]) { this.flicked[hand] = true; this.onPress(hand, Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up', stamp); }
      else if (far < 0.4) this.flicked[hand] = false;
    }
  }
}
