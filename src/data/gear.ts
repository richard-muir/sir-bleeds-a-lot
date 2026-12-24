import type { ArmourPieceDef, KitDef, WeaponDef } from '../sim/types';

export const WEAPONS: Record<string, WeaponDef> = Object.fromEntries(([
  { id: 'armingSword', name: 'Arming sword', damage: 30, type: 'cut', reach: 1.55, weight: 1.2, model: 'ArmingSword' },
  { id: 'club', name: 'Club', damage: 9, type: 'blunt', reach: 1.15, weight: 1.5, model: 'Cudgel' },
  { id: 'rake', name: 'Rake', damage: 8, type: 'pierce', reach: 1.5, weight: 1.6, twoHanded: true, model: 'Rake' },
  { id: 'fryingPan', name: 'Frying pan', damage: 8, type: 'blunt', reach: 1.0, weight: 1.8, model: 'FryingPan' },
  { id: 'rollingPin', name: 'Rolling pin', damage: 7, type: 'blunt', reach: 0.95, weight: 0.9, model: 'RollingPin' },
  { id: 'sickle', name: 'Sickle', damage: 9, type: 'cut', reach: 1.05, weight: 0.8, model: 'Sickle' },
  { id: 'cleaver', name: 'Cleaver', damage: 10, type: 'cut', reach: 0.95, weight: 1, model: 'Cleaver' },
  { id: 'pitchfork', name: 'Pitchfork', damage: 12, type: 'pierce', reach: 2.25, weight: 2, twoHanded: true, model: 'Pitchfork' },
  { id: 'fellingAxe', name: 'Felling axe', damage: 22, type: 'cut', reach: 1.5, weight: 2.4, twoHanded: true, model: 'FellingAxe' },
  // Boss knights' weapons.
  { id: 'estoc', name: 'Estoc', damage: 16, type: 'pierce', reach: 1.75, weight: 1.6, model: 'Estoc' },
  { id: 'warHammer', name: 'War hammer', damage: 20, type: 'blunt', reach: 1.75, weight: 2.6, model: 'WarHammer' },
] as WeaponDef[]).map((w) => [w.id, w]));

const mail = { cut: 0.7, blunt: 0.25, pierce: 0.45 };
const plate = { cut: 0.9, blunt: 0.5, pierce: 0.75 };

export const ARMOUR: Record<string, ArmourPieceDef> = Object.fromEntries(([
  // Mail kit: Sir Bleedsalot's starting harness.
  { id: 'greatHelm', name: 'Great helm and coif', zones: ['head'], prot: { cut: 0.8, blunt: 0.4, pierce: 0.6 }, durability: 150, weight: 3.2, material: 'plate' },
  { id: 'hauberk', name: 'Mail hauberk', zones: ['torso'], prot: mail, durability: 260, weight: 10, material: 'mail' },
  { id: 'mailSleeves', name: 'Mail sleeves', zones: ['armL', 'armR'], prot: mail, durability: 160, weight: 3, material: 'mail' },
  { id: 'chausses', name: 'Mail chausses', zones: ['legL', 'legR'], prot: mail, durability: 170, weight: 5, material: 'mail' },
  // Plate kit: used by the debug panel to prove the weight trade-off before the armoury exists.
  { id: 'bascinet', name: 'Houndskull bascinet', zones: ['head'], prot: plate, durability: 260, weight: 4.5, material: 'plate' },
  { id: 'cuirass', name: 'Cuirass', zones: ['torso'], prot: plate, durability: 420, weight: 14, material: 'plate' },
  { id: 'plateArms', name: 'Pauldrons and vambraces', zones: ['armL', 'armR'], prot: plate, durability: 260, weight: 6, material: 'plate' },
  { id: 'plateLegs', name: 'Cuisses and greaves', zones: ['legL', 'legR'], prot: plate, durability: 280, weight: 9, material: 'plate' },
  { id: 'heater', name: 'Heater shield', zones: [], prot: { cut: 1, blunt: 1, pierce: 1 }, durability: 320, weight: 3, material: 'plate' },
  // Boss knights. Sir Vival's harness has seen better decades; Sir Loin's has been let out at the sides.
  { id: 'batteredHelm', name: 'Battered great helm', zones: ['head'], prot: { cut: 0.65, blunt: 0.3, pierce: 0.5 }, durability: 130, weight: 3.4, material: 'plate' },
  { id: 'wornHauberk', name: 'Worn hauberk', zones: ['torso'], prot: { cut: 0.6, blunt: 0.2, pierce: 0.35 }, durability: 260, weight: 10, material: 'mail' },
  { id: 'vivalShield', name: 'Splintered heater', zones: [], prot: { cut: 1, blunt: 1, pierce: 1 }, durability: 320, weight: 3, material: 'plate' },
  { id: 'sallet', name: 'Sallet', zones: ['head'], prot: { cut: 0.75, blunt: 0.4, pierce: 0.55 }, durability: 150, weight: 2.6, material: 'plate' },
  { id: 'brigandine', name: 'Brigandine', zones: ['torso'], prot: { cut: 0.65, blunt: 0.35, pierce: 0.5 }, durability: 260, weight: 9, material: 'plate' },
  { id: 'harnessArms', name: 'Pauldrons and vambraces', zones: ['armL', 'armR'], prot: { cut: 0.7, blunt: 0.4, pierce: 0.5 }, durability: 200, weight: 5, material: 'plate' },
  { id: 'harnessLegs', name: 'Cuisses and greaves', zones: ['legL', 'legR'], prot: { cut: 0.7, blunt: 0.4, pierce: 0.5 }, durability: 200, weight: 7, material: 'plate' },
  { id: 'openBascinet', name: 'Open bascinet', zones: ['head'], prot: { cut: 0.6, blunt: 0.4, pierce: 0.4 }, durability: 170, weight: 3.5, material: 'plate' },
  { id: 'beefCuirass', name: 'Gothic cuirass, let out', zones: ['torso'], prot: { cut: 0.75, blunt: 0.45, pierce: 0.55 }, durability: 300, weight: 20, material: 'plate' },
  // Peasant "armour".
  { id: 'salvagedMail', name: 'Salvaged mail', zones: ['torso'], prot: { cut: 0.5, blunt: 0.15, pierce: 0.3 }, durability: 90, weight: 6, material: 'mail' },
] as ArmourPieceDef[]).map((a) => [a.id, a]));

export const KITS: Record<string, KitDef> = {
  mail: { id: 'mail', name: 'Mail harness', weapon: 'armingSword', shield: 'heater', armour: ['greatHelm', 'hauberk', 'mailSleeves', 'chausses'] },
  plate: { id: 'plate', name: 'Full plate', weapon: 'armingSword', shield: 'heater', armour: ['bascinet', 'cuirass', 'plateArms', 'plateLegs'] },
  vival: { id: 'vival', name: 'Sir Vival', weapon: 'armingSword', shield: 'vivalShield', armour: ['batteredHelm', 'wornHauberk', 'mailSleeves', 'chausses'] },
  render: { id: 'render', name: 'Sir Render', weapon: 'estoc', armour: ['sallet', 'brigandine', 'harnessArms', 'harnessLegs'] },
  loin: { id: 'loin', name: 'Sir Loin of Beef', weapon: 'warHammer', armour: ['openBascinet', 'beefCuirass', 'harnessArms', 'harnessLegs'] },
};

/** Weight classes from the brief (kg of kit, weapon and shield included). */
export function weightClass(kg: number): 'light' | 'medium' | 'heavy' {
  return kg < 15 ? 'light' : kg <= 30 ? 'medium' : 'heavy';
}
/** Movement speed multiplier from kit weight: 10 kg costs nothing, 40 kg costs about a quarter. */
export function speedFromWeight(kg: number): number {
  return Math.max(0.7, 1 - Math.max(0, kg - 10) * 0.0085);
}
/** Stamina pool and regen multiplier from kit weight. */
export function staminaFromWeight(kg: number): number {
  return Math.max(0.6, 1 - Math.max(0, kg - 10) * 0.011);
}
