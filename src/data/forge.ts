import type { ForgeTrack, SongDef } from '../sim/forge';

// The Smithy's rhythm game: how strict it is, what it pays, its tunes and its remarks.

export const FORGE = {
  /** Seconds either side of the beat for each verdict. Outside `glancing` a note cannot be struck. */
  windows: { true: 0.055, good: 0.105, glancing: 0.16 },
  /** What each verdict is worth towards the quality of the work. */
  worth: { true: 1, good: 0.75, glancing: 0.4 },
  /** Seconds a billet takes to travel from the hearth to the anvil. */
  approach: 1.7,
  /** The striking plane: four columns, three rows, in metres. */
  cell: { w: 0.62, h: 0.5, floor: 0.95 },
  sweep: {
    /** How far from the middle of a billet a swing may pass and still strike it. */
    radius: 0.42,
    /** Swings slower than this (metres a second) are only pointing. */
    speed: 2.2,
    /** Degrees either side of the mark. */
    angle: 60,
    /** A crossing the wrong way only spoils a billet this close to the beat, so there is time to draw back. */
    spoil: 0.07,
  },
  /** Best first: share of the perfect score needed, work done on the weapon, and extra damage in the next fight only. */
  grades: [
    { id: 'masterwork', name: 'Masterwork', from: 0.9, work: 4, keen: 0.12 },
    { id: 'fine', name: 'Fine work', from: 0.75, work: 3, keen: 0.09 },
    { id: 'sound', name: 'Sound work', from: 0.5, work: 2, keen: 0.06 },
    { id: 'crude', name: 'Crude work', from: 0, work: 1, keen: 0.03 },
  ],
  /** Work needed for each of the five forge levels. */
  levels: [2, 3, 4, 5, 6],
  /** What one level adds. */
  gain: { damage: 0.05, windup: 0.04, recovery: 0.05, stamina: 0.06, poise: 0.1, wear: 0.15 },
};

export const TRACKS: { id: ForgeTrack; name: string; effect: string; note: string }[] = [
  { id: 'edge', name: 'Grind the edge', effect: '+5% damage', note: 'Peasants notice this one first. Briefly.' },
  { id: 'balance', name: 'Balance the blade', effect: 'Swings 4% faster, for 6% less stamina', note: 'For the knight with a great many appointments.' },
  { id: 'spine', name: 'Stiffen the spine', effect: '+10% stagger, +15% armour damage', note: 'It will not bend. Others will.' },
];

export const GRADE_LINES: Record<string, string> = {
  masterwork: 'The smith has nothing to add. This has never happened before.',
  fine: 'The smith nodded. He has done that twice since the plague.',
  sound: 'It is a sword. Nobody could say otherwise in court.',
  crude: 'It is sharper than it was. So is the anvil.',
};
export const VERDICTS = { true: 'True', good: 'Good', glancing: 'Glancing', bad: 'Wrong way', missed: 'Missed' };

/** One tune for each tale. Every token is an eighth note, a dot is a rest, a bar has eight. All original, in D dorian. */
export const SONGS: SongDef[] = [
  {
    id: 'nail', title: 'The Long Nail', bpm: 100, form: 'AABA',
    phrases: {
      A: 'D4 . A4 . G4 F4 E4 . | F4 . G4 . A4 . . . | C5 . A4 . G4 F4 G4 . | E4 . C4 . D4 . . .',
      B: 'D5 . D5 C5 A4 . C5 . | B4 . G4 . A4 . . . | F4 . A4 . G4 . E4 . | F4 E4 C4 . D4 . . .',
    },
  },
  {
    id: 'lament', title: 'A Lament, Taken Briskly', bpm: 112, form: 'AABCA',
    phrases: {
      A: 'A4 . D5 . C5 . A4 . | G4 A4 F4 . D4 . . . | F4 . G4 . A4 . C5 . | A4 G4 E4 . D4 . . .',
      B: 'D5 E5 F5 . E5 . D5 . | C5 D5 E5 . A4 . . . | F5 . E5 . D5 . C5 . | A4 C5 B4 . A4 . . .',
      C: 'D4 . . D4 F4 . G4 . | A4 . . G4 F4 . D4 . | C5 . . A4 G4 . E4 . | F4 . E4 . D4 . . .',
    },
  },
  {
    id: 'argues', title: 'Strike While It Argues', bpm: 124, form: 'ABACBA',
    phrases: {
      A: 'D5 . D5 E5 F5 . E5 D5 | C5 . A4 . C5 . . . | D5 . D5 E5 F5 . G5 . | E5 . C5 . D5 . . .',
      B: 'A4 . D5 . A4 . F4 . | G4 . C5 . G4 . E4 . | F4 . A4 . D5 . C5 . | B4 . A4 G4 A4 . . .',
      C: 'F5 E5 D5 . E5 D5 C5 . | D5 C5 A4 . G4 A4 C5 . | F5 E5 D5 . G5 . E5 . | F5 . E5 . D5 . . .',
    },
  },
];
