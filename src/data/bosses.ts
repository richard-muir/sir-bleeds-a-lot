import type { BossDef, FighterDef } from '../sim/types';

// Boss knights. They are ordinary fighters: kit from gear.ts, moveset from moves.ts, driven by Commands
// from sim/bossai.ts. What makes each one himself is here: how he picks attacks, his one trick, and
// what he says. The words are the only place for jokes.

const VIVAL: BossDef = {
  title: 'Sir Vival', epithet: 'the Unconvinced', trick: 'stubborn', acts: [],
  record: ['Battles lost: 31', 'Battles conceded: none', 'Limbs mislaid: under review'],
  tip: 'He does not stop when he should. Take everything.',
  patterns: [
    { open: 'light', chain: ['light'], min: 0, max: 3, weight: 4 },
    { open: 'light', chain: ['light', 'light'], min: 0, max: 3, weight: 3 },
    { open: 'heavy', chain: [], min: 0, max: 3.4, weight: 2 },
    { open: 'kick', chain: ['light'], min: 0, max: 2.2, weight: 2 },
    { open: 'special', chain: [], min: 3.5, max: 8, weight: 3 },
    { open: 'sprint', chain: ['light'], min: 4.5, max: 12, weight: 3 },
  ],
  guard: 0.45, dodge: 0,
  barks: {
    intro: ['You are not the first to try. You are not even the ninth.'],
    attack: ['Stand still. It is quicker.', 'I have had worse from the weather.'],
    armL: ['I never liked that shield.', 'That one was mostly for balance.'],
    armR: ['Ah. That was the one with the sword in it.', 'I have other limbs. I will think of them presently.'],
    leg: ['I was about to kneel anyway.', 'Shorter. Harder to hit. Your mistake.'],
    last: ['Come back here. I shall frown at you.', 'Call it a draw and I shall say no more about it.'],
    hitKnight: ['And that was me being courteous.', 'You may take that home with you.'],
    taunt: ['I can do this all winter.', 'Is that the sharp end?', 'My physician gave me a week. That was in spring.'],
    parried: ['Hm. Again.'],
    broken: ['Merely resting.'],
    death: ['I suppose that counts.'],
  },
};

const RENDER: BossDef = {
  title: 'Sir Render', epithet: 'of the White Flag', trick: 'yield', acts: [0.68, 0.36],
  record: ['Surrenders offered: 37', 'Surrenders meant: 0', 'Backs turned to him: 37'],
  tip: 'When he kneels, keep your shield up. His point finds the gaps in armour.',
  patterns: [
    { open: 'light', chain: ['light'], min: 0, max: 3.2, weight: 4 },
    { open: 'light', chain: ['light', 'light'], min: 0, max: 3.2, weight: 3 },
    { open: 'heavy', chain: [], min: 1.5, max: 4, weight: 3 },
    { open: 'kick', chain: [], min: 0, max: 1.9, weight: 3, needs: 'armL' },
    { open: 'sprint', chain: [], min: 4, max: 12, weight: 4 },
  ],
  guard: 0.1, dodge: 0.45,
  barks: {
    intro: ['Let us be reasonable about this. You first.'],
    attack: ['Mind the gap.', 'Nothing personal. It is entirely professional.'],
    armL: ['That was my writing hand. I sign a great many truces.'],
    armR: ['Now I really cannot raise both hands.'],
    leg: ['Kneeling. My natural habitat.'],
    act: ['I yield! Mercy, good sir. I have a family. Somewhere.', 'Very well, I yield. Properly, this time.'],
    betray: ['And you believed that.', 'Everyone falls for the kneeling.'],
    bored: ['Nobody? How suspicious of you.', 'Cautious. How disappointing.'],
    beaten: ['I yield. No, really. This is what it looks like when I mean it.'],
    hitKnight: ['There is always a gap.', 'You left that open.'],
    taunt: ['We could simply stop. Think about it.', 'I admire your trust in people.'],
    parried: ['That was a gesture of peace.'],
    broken: ['A moment. I am negotiating.'],
    death: ['I would like to withdraw my earlier withdrawal.'],
  },
};

const LOIN: BossDef = {
  title: 'Sir Loin of Beef', epithet: 'the Twice-Served', trick: 'eat', acts: [0.75, 0.5, 0.25],
  record: ['Sieges survived: 6', 'Garrison larders survived: 0', 'Armour let out: 4 times'],
  tip: 'Light, then heavy cracks plate. Hit him while he eats.',
  patterns: [
    { open: 'light', chain: ['light'], min: 0, max: 3.4, weight: 4 },
    { open: 'light', chain: ['heavy'], min: 0, max: 3.4, weight: 2 },
    { open: 'heavy', chain: [], min: 0, max: 3.8, weight: 3 },
    { open: 'special', chain: [], min: 3, max: 9, weight: 4 },
  ],
  guard: 0, dodge: 0,
  barks: {
    intro: ['You have interrupted my second luncheon.'],
    attack: ['Tenderise!', 'Hold still. You will bruise unevenly.'],
    armL: ['I ate with that.'],
    armR: ['I carved with that.'],
    leg: ['That was the good leg. The other has gout.'],
    act: ['One moment. I am peckish.', 'Pardon me. Third luncheon.', 'It would be a sin to waste it.'],
    interrupted: ['I was eating that!', 'On the floor? In this mud?'],
    hitKnight: ['Well done. Or medium.', 'You will want to rest that before serving.'],
    taunt: ['You are mostly gristle.', 'I am not out of breath. I am savouring.'],
    parried: ['Oof. That repeated on me.'],
    broken: ['A touch of indigestion.'],
    death: ['Is there... pudding?'],
  },
};

export const BOSSES: Record<string, FighterDef> = Object.fromEntries(([
  // Sir Vival loses a limb each time his health runs out, and carries on with what is left.
  { id: 'sirVival', label: 'Boss', hp: 125, stamina: 90, poise: 130, speed: 3.9, sprintMul: 1.5, radius: 0.44, limbHp: 95, moveset: 'bossShield', weapons: [], kit: 'vival', gold: 60, cooldown: [0.7, 1.5], look: 'sirVival', boss: VIVAL },
  // Sir Render pretends to give up twice, and stabs whoever comes to collect.
  { id: 'sirRender', label: 'Boss', hp: 400, stamina: 60, poise: 110, speed: 4.6, sprintMul: 1.6, radius: 0.42, limbHp: 80, moveset: 'bossEstoc', weapons: [], kit: 'render', gold: 80, cooldown: [0.6, 1.3], look: 'sirRender', boss: RENDER },
  // Sir Loin is slow, enormous, and heals unless he is hit while he eats.
  { id: 'sirLoin', label: 'Boss', hp: 430, stamina: 0, poise: 190, speed: 3.7, sprintMul: 1.3, radius: 0.6, limbHp: 130, moveset: 'bossHammer', weapons: [], kit: 'loin', gold: 100, cooldown: [1.0, 1.9], look: 'sirLoin', boss: LOIN },
] as FighterDef[]).map((f) => [f.id, f]));
