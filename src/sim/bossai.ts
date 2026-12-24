import { TUNING } from '../data/tuning';
import { isHelpless } from './targeting';
import { BTN, type BossPattern, type Command, type Fighter } from './types';
import type { World } from './world';

const PRESS = { light: BTN.LIGHT, heavy: BTN.HEAVY, kick: BTN.KICK, special: BTN.SPECIAL, sprint: BTN.LIGHT } as const;

/**
 * Boss brain. Like the peasants' it only produces Commands, so a boss obeys the same rules as the
 * player: he has to press, release and wait like anyone else. It circles, picks an attack pattern that
 * suits the distance, closes in, plays the combo out, then backs off. Each knight's patterns and habits
 * are data (data/bosses.ts).
 */
export function thinkBoss(w: World, f: Fighter, dt: number): Command {
  const a = f.ai!, b = f.def.boss!, k = w.knight;
  const cmd: Command = { mx: 0, mz: 0, buttons: 0, aimYaw: f.facing, lock: k.id };
  if (f.state === 'dead' || f.state === 'finished') return cmd;
  const dx = k.x - f.x, dz = k.z - f.z, dist = Math.hypot(dx, dz) || 1e-3, nx = dx / dist, nz = dz / dist;
  const walk = (forward: number, side: number) => { cmd.mx = nx * forward - nz * side; cmd.mz = nz * forward + nx * side; };
  cmd.aimYaw = Math.atan2(dx, dz);

  if (w.wave.phase === 'intro') { if (dist > 6 && w.wave.t > 0.8) walk(0.42, 0); return cmd; }
  if (k.state === 'dead') return cmd;
  a.cooldown -= dt; a.barkT -= dt; a.strafeT -= dt; a.guardT -= dt;
  // A press is an edge: let go on alternate ticks.
  const tap = (btn: number) => { if (!(f.prevButtons & btn)) cmd.buttons |= btn; };

  if (isHelpless(f)) {
    if (a.barkT <= 0) { a.barkT = 4; w.bark(f, b.trick === 'stubborn' ? 'last' : 'beaten', true); }
    return cmd;
  }
  if (f.state === 'act') { // on his knees, waiting for someone to come and accept his sword
    if (f.act === 'yield' && f.stateT > 0.7 && (dist < 2.5 || f.hurt > 0)) tap(BTN.LIGHT);
    return cmd;
  }
  if (f.state === 'attack') {
    if (a.charging && f.phase === 'windup') { a.chain.shift(); a.charging = false; } // the follow-up has started
    if (f.phase === 'recovery' && a.chain.length) {
      if (dist > 4.2) a.chain = []; // he is gone: do not swing at the air
      else { walk(1, 0); tap(PRESS[a.chain[0]]); a.charging = true; }
    }
    return cmd;
  }
  a.charging = false;
  if (f.state !== 'idle' && f.state !== 'block') { a.chain = []; a.pattern = null; return cmd; }

  // The trick, once at each threshold.
  const eatOk = b.trick !== 'eat' || f.limbs.armL.state === 'ok';
  if (f.acts < b.acts.length && f.hp <= f.maxHp * b.acts[f.acts] && eatOk && !f.crippled) {
    if (dist < 3 && b.trick === 'eat' && a.fleeT < 1.2) { a.fleeT += dt; walk(-1, 0); return cmd; } // step back from the table first
    a.fleeT = 0; a.pattern = null;
    tap(BTN.ACT);
    return cmd;
  }

  // Reactions to a swing that has just begun. Decided once per swing, never on the frame it lands.
  const swing = k.state === 'attack' && k.phase === 'windup' && k.stateT < 0.05 && dist < 3.2;
  if (swing && a.guardT <= 0) {
    const roll = w.rng.next();
    if (roll < b.guard && f.moveset.guard && (f.shield || f.weapon)) { a.guardT = w.rng.range(0.6, 1.2); a.pattern = null; }
    else if (roll < b.guard + b.dodge && f.moveset.dodge && !f.crippled) { walk(-0.5, a.strafe); tap(BTN.DODGE); a.cooldown = Math.min(a.cooldown, 0.15); return cmd; }
  }
  if (a.guardT > 0) { cmd.buttons |= BTN.BLOCK; walk(0, a.strafe * 0.4); return cmd; }

  if (a.barkT <= 0) { a.barkT = w.rng.range(...TUNING.boss.tauntGap); w.bark(f, 'taunt'); }
  if (a.cooldown > 0) { // circle just out of reach
    if (a.strafeT <= 0) { a.strafe = w.rng.chance(0.5) ? 1 : -1; a.strafeT = w.rng.range(1, 2.5); }
    walk(Math.max(-0.7, Math.min(1, (dist - TUNING.boss.ring - f.def.radius) * 0.9)), a.strafe * 0.45);
    return cmd;
  }

  a.pattern ??= choose(w, f, b.patterns, dist);
  const p = a.pattern;
  if (!p) { // too far for anything he likes
    if (b.patterns.some((q) => able(f, q))) walk(1, 0);
    else w.surrender(f);
    return cmd;
  }
  const mv = f.moveset.moves[f.moveset[p.open]!];
  const reach = w.reachOf(f, mv) + k.def.radius + mv.lunge * 0.7 + (mv.dash ?? 0) * mv.active * 0.7;
  walk(1, 0);
  if (p.open === 'sprint') cmd.buttons |= BTN.SPRINT;
  if (dist <= reach) {
    tap(PRESS[p.open]);
    if (cmd.buttons & PRESS[p.open]) {
      a.chain = [...p.chain]; a.pattern = null; a.wait = 0;
      // He gets less patient as it goes on.
      const [lo, hi] = f.def.cooldown ?? [1, 2];
      a.cooldown = w.rng.range(lo, hi) * (0.65 + 0.35 * (f.hp / f.maxHp));
      if (w.rng.chance(0.25)) w.bark(f, 'attack');
    }
  } else if ((a.wait += dt) > 2.5) { a.pattern = null; a.wait = 0; } // could not get there: think again
  return cmd;
}

/** Has he still got what this attack needs? */
function able(f: Fighter, p: BossPattern): boolean {
  if (!f.moveset[p.open]) return false;
  if (p.needs && f.limbs[p.needs].state !== 'ok') return false;
  if (p.open === 'kick' || p.open === 'special') return true;
  return !!f.weapon && f.limbs.armR.state === 'ok' && !(p.open === 'sprint' && f.crippled);
}

function choose(w: World, f: Fighter, all: BossPattern[], dist: number): BossPattern | null {
  const fit = all.filter((p) => able(f, p) && dist >= p.min && dist <= p.max);
  let n = w.rng.next() * fit.reduce((s, p) => s + p.weight, 0);
  for (const p of fit) if ((n -= p.weight) <= 0) return p;
  return null;
}
