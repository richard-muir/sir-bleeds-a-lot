export interface WaveGroup { type: string; count: number; elite?: boolean; name?: string }
export interface WaveDef {
  tale: string;
  title: string;
  announce: string;
  groups: WaveGroup[];
  /** How many attack at once (token pool). */
  tokens: number;
  /** Seconds over which the wave trickles in. */
  spawnOver: number;
  /** Peasants that arrive together at the start. */
  firstRush: number;
  /** A duel: this boss knight, alone, with an introduction. */
  boss?: string;
}

const TURNIPS = 'The Turnip Rebellion', WOE = 'The Harvest of Woe', MILL = 'The Mill';
const duel = (tale: string, boss: string, title: string, announce: string): WaveDef => ({ tale, title, announce, boss, tokens: 1, spawnOver: 0, firstRush: 1, groups: [{ type: boss, count: 1 }] });

/** Tale 1 in full (four waves, then its knight), and the knights of tales 2 and 3 behind two waves each until those tales have peasants of their own. */
export const WAVES: WaveDef[] = [
  { tale: TURNIPS, title: 'A Disagreement About Turnips', announce: 'Six peasants. They have brought kitchenware.', tokens: 2, spawnOver: 6, firstRush: 3,
    groups: [{ type: 'mob', count: 6 }] },
  { tale: TURNIPS, title: 'The Pitchforks Arrive', announce: 'Someone has found the tool shed.', tokens: 2, spawnOver: 10, firstRush: 4,
    groups: [{ type: 'mob', count: 7 }, { type: 'farmhand', count: 3 }] },
  { tale: TURNIPS, title: 'Men Who Fell Trees', announce: 'The woodcutters have finished work early.', tokens: 3, spawnOver: 14, firstRush: 5,
    groups: [{ type: 'mob', count: 8 }, { type: 'farmhand', count: 4 }, { type: 'woodcutter', count: 2 }] },
  { tale: TURNIPS, title: 'The Foreman', announce: 'Everyone is here. He has felled larger things than you. Oaks, mainly.', tokens: 3, spawnOver: 18, firstRush: 6,
    groups: [{ type: 'mob', count: 11 }, { type: 'farmhand', count: 5 }, { type: 'woodcutter', count: 3 }, { type: 'woodcutter', count: 1, elite: true, name: 'Big Wat, Foreman' }] },
  duel(TURNIPS, 'sirVival', 'Sir Vival', 'The village has hired a professional.'),
  { tale: WOE, title: 'A Poor Harvest', announce: 'The next village has heard about the last village.', tokens: 3, spawnOver: 14, firstRush: 6,
    groups: [{ type: 'mob', count: 9 }, { type: 'farmhand', count: 7 }] },
  { tale: WOE, title: 'Pitchfork Sale', announce: 'Two for one. Everyone bought two.', tokens: 4, spawnOver: 16, firstRush: 7,
    groups: [{ type: 'farmhand', count: 13 }, { type: 'woodcutter', count: 4 }] },
  duel(WOE, 'sirRender', 'Sir Render', 'He has come to discuss terms.'),
  { tale: MILL, title: 'The Miller Objects', announce: 'So does everybody who eats bread.', tokens: 4, spawnOver: 18, firstRush: 7,
    groups: [{ type: 'mob', count: 14 }, { type: 'farmhand', count: 5 }, { type: 'woodcutter', count: 4 }] },
  { tale: MILL, title: 'Two Foremen', announce: 'They could not agree on which of them was in charge.', tokens: 4, spawnOver: 20, firstRush: 7,
    groups: [{ type: 'mob', count: 12 }, { type: 'farmhand', count: 6 }, { type: 'woodcutter', count: 3 }, { type: 'woodcutter', count: 1, elite: true, name: 'Long Hob, Foreman' }, { type: 'woodcutter', count: 1, elite: true, name: 'Longer Hob, Also Foreman' }] },
  duel(MILL, 'sirLoin', 'Sir Loin of Beef', 'The floorboards noticed him first.'),
];
/** Where each boss knight waits. */
export const BOSS_WAVES = WAVES.flatMap((w, i) => (w.boss ? [{ boss: w.boss, wave: i }] : []));
