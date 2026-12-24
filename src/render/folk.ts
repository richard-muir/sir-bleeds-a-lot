import { FIGHTERS } from '../data/peasants';

// Who a peasant is: body, clothes, hair and colours, rolled from a seed. The same seed always gives the
// same person. Every garment fits every body.

const HAIR = { black: '#2e2723', brown: '#5c4231', chestnut: '#6e4128', red: '#97532e', straw: '#c09a5f', grey: '#b5aea4', white: '#ddd7cc' };
const DYES = { undyed: '#a99a82', russet: '#8a5638', madder: '#8b4339', woad: '#5d6f86', weld: '#a08a49', moss: '#6b7048', walnut: '#6d5441', soot: '#57504a', heather: '#786470' };
const LINEN = ['#d8ccb4', '#bfb196', '#a79a80', '#cbbfa9'];
const HIDE = '#a3968a', SKIN = ['#ffffff', '#f3dccb', '#e2c4ad', '#fff0e6', '#d6b49b'], WHITE = '#ffffff';
type Weights = Record<string, number>;
type Slot = 'hair' | 'beard' | 'hat' | 'top' | 'over' | 'legs' | 'feet';

/** Odds per body for each slot; `other` covers bodies not listed. */
const WARDROBE: Record<Slot | 'hairTint', Record<string, Weights>> = {
  hair: { Farmhand: { Bowl: 5, Shaggy: 3 }, Ox: { Bowl: 4, Tonsured: 3, Shaggy: 1, None: 2 }, Goodwife: { Bun: 1 }, Oldtimer: { Tonsured: 6, Shaggy: 2, None: 2 }, Beanpole: { Shaggy: 5, Bowl: 4 } },
  beard: { Farmhand: { None: 4, Full: 3, Moustache: 2, Goat: 1 }, Ox: { None: 2, Full: 5, Moustache: 4 }, Goodwife: { None: 1 }, Oldtimer: { Full: 4, Goat: 4, Moustache: 2, None: 1 }, Beanpole: { None: 6, Goat: 2, Moustache: 1 } },
  hat: { Farmhand: { None: 3, Straw: 3, Hood: 3, Felt: 2, Coif: 2 }, Ox: { None: 5, Felt: 2, Hood: 2, Coif: 2 }, Goodwife: { Wimple: 5, Coif: 3, Straw: 2, None: 2 }, Oldtimer: { None: 3, Felt: 3, Hood: 3, Coif: 2, Straw: 2 }, Beanpole: { None: 3, Felt: 3, Straw: 3, Hood: 3 } },
  top: { Farmhand: { Smock: 4, Tunic: 4, Jerkin: 2 }, Ox: { Jerkin: 5, Smock: 3, Tunic: 2 }, Goodwife: { Kirtle: 1 }, Oldtimer: { Tunic: 6, Smock: 2, Jerkin: 1 }, Beanpole: { Tunic: 5, Smock: 3, Jerkin: 2 } },
  over: { Farmhand: { None: 6, Satchel: 2, Cape: 2 }, Ox: { None: 4, LeatherApron: 4, Cape: 1 }, Goodwife: { Apron: 6, None: 2, Satchel: 1 }, Oldtimer: { None: 3, Cape: 4, Satchel: 3 }, Beanpole: { None: 5, Satchel: 3, LeatherApron: 1, Cape: 1 } },
  legs: { Goodwife: { Hose: 1 }, other: { Hose: 5, Braies: 5 } },
  feet: { Goodwife: { Shoes: 4, Bare: 1 }, other: { Shoes: 3, Bare: 2 } },
  hairTint: { Oldtimer: { grey: 5, white: 4 }, other: { black: 3, brown: 5, chestnut: 3, red: 2, straw: 3, grey: 1 } },
};

export interface Person {
  build: string; height: number; lean: number;
  /** Item name to tint: everything he has on, himself included. */
  wear: Map<string, string>;
  /** Shape-key weights: belly, tucked-in cloth, hair flattened by a hat. */
  morphs: Record<string, number>;
}

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function rollPerson(look: string, seed: number): Person {
  const r = random(seed);
  const any = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  const weighted = (o: Weights): string => { let n = r() * Object.values(o).reduce((a, b) => a + b, 0); for (const k in o) if ((n -= o[k]) < 0) return k; return Object.keys(o)[0]; };
  const foreman = look === 'foreman';
  const build = foreman ? 'Ox' : any(FIGHTERS[look]?.builds ?? ['Farmhand']);
  const from = (k: Slot | 'hairTint') => weighted(WARDROBE[k][build] ?? WARDROBE[k].other);
  const hair = from('hair'), beard = foreman ? 'Full' : from('beard'), hat = foreman ? 'None' : from('hat'), top = foreman ? 'Jerkin' : from('top'), over = foreman ? 'None' : from('over'), legs = from('legs'), feet = foreman ? 'Shoes' : from('feet');
  const hairTint = HAIR[from('hairTint') as keyof typeof HAIR], skin = any(SKIN), dye = () => any(Object.values(DYES));

  const wear = new Map<string, string>([['Skin_Body', skin], [`Head_${build}`, skin], [`Brows_${build}`, hairTint]]);
  const hood = hat === 'Hood' || hat === 'Wimple';
  if (!hood && hat !== 'Coif') {
    wear.set(`Ears_${build}`, skin);
    if (hair !== 'None' && !(hat === 'Felt' && hair === 'Bun')) wear.set(`Hair_${hair}`, hairTint);
  }
  if (beard !== 'None') wear.set(`Beard_${beard}_${build}`, hairTint);
  if (hat !== 'None') wear.set(`Hat_${hat}`, hat === 'Straw' ? WHITE : hat === 'Coif' || hat === 'Wimple' ? any(LINEN) : dye());
  wear.set(`Top_${top}`, top === 'Tunic' || top === 'Kirtle' ? dye() : any(LINEN)).set(`Top_${top}_Trim`, WHITE);
  wear.set(`Legs_${legs}`, legs === 'Hose' ? dye() : any(LINEN)).set(`Legs_${legs}_Trim`, WHITE).set(`Feet_${feet}`, feet === 'Bare' ? skin : HIDE);
  if (legs === 'Braies') wear.set('Skin_Legs', skin);
  if (over !== 'None') wear.set(`Over_${over}`, over === 'LeatherApron' || over === 'Satchel' ? HIDE : over === 'Apron' ? any(LINEN) : dye());
  // The foreman's salvaged mail is the knight's own pattern, stretched over an Ox. It breaks like any armour.
  if (foreman) wear.set('Torso_MailHauberk', WHITE);

  return {
    build, wear, height: 0.96 + r() * 0.08, lean: (r() - 0.5) * 6,
    morphs: { Belly: (r() - 0.35) * 0.5, [top === 'Tunic' ? 'TuckedLow' : 'Tucked']: 1, UnderHat: hat === 'Straw' || hat === 'Felt' ? 1 : 0 },
  };
}

/** What the knight wears for each kit. */
const BODY = ['Body'];
export const KNIGHT_WEAR: Record<string, string[]> = {
  mail: [...BODY, 'Head_GreatHelm', 'Neck_MailCoif', 'Torso_MailHauberk', 'House_Surcoat', 'Arms_MailSleeves', 'Hands_LeatherGloves', 'Legs_MailChausses', 'Feet_LeatherBoots'],
  plate: [...BODY, 'Head_PigFacedBascinet', 'Neck_Gorget', 'Torso_GothicCuirass', 'Torso_GothicCuirass_UnderSurcoat', 'Arms_Plate', 'Hands_HourglassGauntlets', 'Legs_Plate', 'Feet_Sabatons'],
};
/** The man under the helm, seen only once the helm is gone. */
export const KNIGHT_FACE = new Map([['Head_Farmhand', '#f3dccb'], ['Ears_Farmhand', '#f3dccb'], ['Brows_Farmhand', HAIR.brown], ['Hair_Bowl', HAIR.brown], ['Beard_Full_Farmhand', HAIR.brown]]);
/** Which meshes go when an armour piece (by gear id) breaks. */
export const BREAKS: Record<string, string[]> = {
  greatHelm: ['Head_GreatHelm'], bascinet: ['Head_PigFacedBascinet'],
  hauberk: ['Torso_MailHauberk', 'House_Surcoat'], cuirass: ['Torso_GothicCuirass', 'Torso_GothicCuirass_UnderSurcoat'],
  mailSleeves: ['Arms_MailSleeves'], plateArms: ['Arms_Plate', 'Hands_HourglassGauntlets'],
  chausses: ['Legs_MailChausses'], plateLegs: ['Legs_Plate', 'Feet_Sabatons'],
  salvagedMail: ['Torso_MailHauberk'],
};

/** Boss knights: what they wear (item to tint), the face under it, and what is in the other hand. */
export interface BossLook {
  build: string; scale: number;
  wear: Record<string, string>;
  /** Always visible, or `hair`, which waits for the helm to come off. */
  face: Record<string, string>; hair: Record<string, string>;
  shield?: string; offhand?: string;
  /** Joints of beef on the belt, one for each meal. */
  larder?: number;
}
const RUST = '#c9b49a', WEATHERED = '#d8d4cc', PALE = '#fff0e6', RUDDY = '#f0b9a0';
export const BOSS_LOOK: Record<string, BossLook> = {
  sirVival: {
    build: 'Knight', scale: 1.08, shield: 'VivalShield',
    wear: { Body: RUST, Head_BatteredHelm: WHITE, Neck_MailCoif: RUST, Torso_MailHauberk: RUST, House_VivalSurcoat: WHITE, Arms_MailSleeves: RUST, Hands_LeatherGloves: '#8f8478', Legs_MailChausses: RUST, Feet_LeatherBoots: '#8f8478' },
    face: { Head_Oldtimer: PALE, Brows_Oldtimer: HAIR.white, Beard_Full_Oldtimer: HAIR.white }, hair: { Ears_Oldtimer: PALE, Hair_Tonsured: HAIR.white },
  },
  sirRender: {
    build: 'Knight', scale: 1.06, offhand: 'RondelDagger',
    wear: { Body: WHITE, Head_Sallet: WHITE, Neck_Gorget: WHITE, Torso_MailHauberk: '#b9b6b2', Torso_Brigandine: WHITE, Arms_Plate: WEATHERED, Hands_LeatherGloves: '#5e5650', Legs_Plate: WEATHERED, Feet_LeatherBoots: '#5e5650' },
    face: { Head_Beanpole: PALE, Brows_Beanpole: HAIR.black, Beard_Goat_Beanpole: HAIR.black, Beard_Moustache_Beanpole: HAIR.black }, hair: { Ears_Beanpole: PALE, Hair_Shaggy: HAIR.black },
  },
  sirLoin: {
    build: 'Ox', scale: 1.24, larder: 3,
    wear: { Body: WHITE, Head_OpenBascinet: WHITE, Neck_Gorget: WHITE, Torso_BeefCuirass: WHITE, Arms_Plate: WHITE, Hands_HourglassGauntlets: WHITE, Legs_Plate: WHITE, Feet_Sabatons: WHITE },
    face: { Head_Ox: RUDDY, Brows_Ox: HAIR.red, Beard_Moustache_Ox: HAIR.red }, hair: { Ears_Ox: RUDDY, Hair_Tonsured: HAIR.red },
  },
};
Object.assign(BREAKS, {
  batteredHelm: ['Head_BatteredHelm'], wornHauberk: ['House_VivalSurcoat', 'Torso_MailHauberk'], sallet: ['Head_Sallet'], brigandine: ['Torso_Brigandine'],
  openBascinet: ['Head_OpenBascinet'], beefCuirass: ['Torso_BeefCuirass'], harnessArms: ['Arms_Plate'], harnessLegs: ['Legs_Plate'],
});
