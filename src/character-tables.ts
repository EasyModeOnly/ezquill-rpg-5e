/**
 * The character tables of SRD 5.2 (the 2024 fifth-edition rules): what a
 * character sheet's numbers are computed from.
 *
 * Checked against the SRD 5.2 PDF (T:963, 2026-12-01): Character Advancement,
 * Level 1 and Fixed Hit Points by Class, the Multiclass Spellcaster table, the
 * Warlock's Pact Magic columns, the Carrying Capacity table, the eighteen
 * skills and their abilities, and each class's Spellcasting Ability and
 * Unarmored Defense text. The weapon tables (T:1114) were read from the
 * imported class entries' Core Traits tables and the weapon entries; the
 * multiclass weapon proficiencies are the classes' "As a Multiclass
 * Character" lists, which the imported entries do not carry.
 *
 * DATA, and the only place it lives (the encounter tables' rule, in
 * `./tables`). What the imported rules entries already carry per class (hit
 * die, saving throws, caster type) is NOT repeated here; it comes from the
 * entry through `./facts`. What they do not carry is here, keyed by the SRD
 * class slug.
 */

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
export type Ability = (typeof ABILITIES)[number]

export const ABILITY_NAMES: Readonly<Record<Ability, string>> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
}

/** The eighteen skills and the ability each uses (SRD 5.2, "Skills"). */
export const SKILL_ABILITY = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
} as const satisfies Record<string, Ability>

export type Skill = keyof typeof SKILL_ABILITY
export const SKILLS = Object.keys(SKILL_ABILITY) as Skill[]

export const MIN_CHARACTER_LEVEL = 1
export const MAX_CHARACTER_LEVEL = 20

/** Proficiency Bonus by total character level (Character Advancement). */
export function proficiencyBonusFor(level: number): number {
  const l = Math.min(MAX_CHARACTER_LEVEL, Math.max(MIN_CHARACTER_LEVEL, Math.floor(level)))
  return 2 + Math.floor((l - 1) / 4)
}

/** An ability score's modifier: (score - 10) / 2, rounded down. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2)
}

export const HIT_DICE = [6, 8, 10, 12] as const
export type HitDie = (typeof HIT_DICE)[number]

/**
 * The Fixed Hit Points by Class value: half the die plus one (Barbarian d12 →
 * 7, Fighter d10 → 6, Bard d8 → 5, Wizard d6 → 4). Level 1 is the die's
 * maximum instead (Level 1 Hit Points by Class: 12, 10, 8, 6).
 */
export function fixedHitPoints(die: HitDie): number {
  return die / 2 + 1
}

/**
 * The Multiclass Spellcaster table: spell slots per spell level by caster
 * level. Index 0 is caster level 1; each row's index 0 is level 1 slots.
 *
 * It is every Spellcasting class's own table too, read at the right level: a
 * full caster's own slots are this row at its class level, and a Paladin's or
 * Ranger's are this row at half its level rounded up (checked row by row
 * against the Paladin Features table).
 */
export const SPELL_SLOTS: ReadonlyArray<readonly number[]> = [
  [2], // 1
  [3], // 2
  [4, 2], // 3
  [4, 3], // 4
  [4, 3, 2], // 5
  [4, 3, 3], // 6
  [4, 3, 3, 1], // 7
  [4, 3, 3, 2], // 8
  [4, 3, 3, 3, 1], // 9
  [4, 3, 3, 3, 2], // 10
  [4, 3, 3, 3, 2, 1], // 11
  [4, 3, 3, 3, 2, 1], // 12
  [4, 3, 3, 3, 2, 1, 1], // 13
  [4, 3, 3, 3, 2, 1, 1], // 14
  [4, 3, 3, 3, 2, 1, 1, 1], // 15
  [4, 3, 3, 3, 2, 1, 1, 1], // 16
  [4, 3, 3, 3, 2, 1, 1, 1, 1], // 17
  [4, 3, 3, 3, 3, 1, 1, 1, 1], // 18
  [4, 3, 3, 3, 3, 2, 1, 1, 1], // 19
  [4, 3, 3, 3, 3, 2, 2, 1, 1], // 20
]

/**
 * The Warlock's Pact Magic by Warlock level: how many slots, all of one
 * level. Kept apart from SPELL_SLOTS, as the rules keep it: the slots are
 * usable for either class's spells but are never added into the table above.
 */
export const PACT_MAGIC: ReadonlyArray<Readonly<{ slots: number; slotLevel: number }>> = [
  { slots: 1, slotLevel: 1 }, // 1
  { slots: 2, slotLevel: 1 }, // 2
  { slots: 2, slotLevel: 2 }, // 3
  { slots: 2, slotLevel: 2 }, // 4
  { slots: 2, slotLevel: 3 }, // 5
  { slots: 2, slotLevel: 3 }, // 6
  { slots: 2, slotLevel: 4 }, // 7
  { slots: 2, slotLevel: 4 }, // 8
  { slots: 2, slotLevel: 5 }, // 9
  { slots: 2, slotLevel: 5 }, // 10
  { slots: 3, slotLevel: 5 }, // 11
  { slots: 3, slotLevel: 5 }, // 12
  { slots: 3, slotLevel: 5 }, // 13
  { slots: 3, slotLevel: 5 }, // 14
  { slots: 3, slotLevel: 5 }, // 15
  { slots: 3, slotLevel: 5 }, // 16
  { slots: 4, slotLevel: 5 }, // 17
  { slots: 4, slotLevel: 5 }, // 18
  { slots: 4, slotLevel: 5 }, // 19
  { slots: 4, slotLevel: 5 }, // 20
]

export const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const
export type Size = (typeof SIZES)[number]

/** Carrying Capacity: pounds carried per point of Strength, by size. Drag, lift or push is double. */
export const CARRY_PER_STRENGTH: Readonly<Record<Size, number>> = {
  tiny: 7.5,
  small: 15,
  medium: 15,
  large: 30,
  huge: 60,
  gargantuan: 120,
}

/** Each SRD Spellcasting class's spellcasting ability ("Spellcasting Ability."). */
export const SPELLCASTING_ABILITY: Readonly<Record<string, Ability>> = {
  bard: 'cha',
  cleric: 'wis',
  druid: 'wis',
  paladin: 'cha',
  ranger: 'wis',
  sorcerer: 'cha',
  warlock: 'cha',
  wizard: 'int',
}

/**
 * The SRD classes with Unarmored Defense: 10 + Dex + this ability while
 * wearing no armour. The Barbarian's allows a Shield; the Monk's does not.
 */
export const UNARMORED_DEFENSE: Readonly<Record<string, { ability: Ability; allowsShield: boolean }>> = {
  barbarian: { ability: 'con', allowsShield: true },
  monk: { ability: 'wis', allowsShield: false },
}

/**
 * The feats whose number the derivation can apply itself, by SRD slug (SRD
 * 5.2, "Feats"). A feat not here changes no number on the sheet, or changes
 * one only in play (Savage Attacker's reroll), which the sheet does not model.
 *
 *  - Alert: "Initiative Proficiency. When you roll Initiative, you can add
 *    your Proficiency Bonus to the roll."
 *  - Archery: "You gain a +2 bonus to attack rolls you make with Ranged
 *    weapons." A thrown Melee weapon is not a Ranged weapon, so it gets none.
 *  - Defense: "While you're wearing Light, Medium, or Heavy armor, you gain a
 *    +1 bonus to Armor Class."
 */
export const FEAT_EFFECTS: Readonly<
  Record<string, { initiativeProficiency?: true; armoredAc?: number; rangedWeaponAttack?: number }>
> = {
  alert: { initiativeProficiency: true },
  archery: { rangedWeaponAttack: 2 },
  defense: { armoredAc: 1 },
}

/**
 * The weapon properties an attack's numbers depend on (SRD 5.2, "Weapon
 * Properties"), by the name the rules entries give them less their `-wp`
 * suffix. Masteries are not here: they change what a hit does, not the roll.
 */
export const WEAPON_PROPERTIES = [
  'ammunition',
  'finesse',
  'heavy',
  'light',
  'loading',
  'reach',
  'thrown',
  'two-handed',
  'versatile',
] as const
export type WeaponProperty = (typeof WEAPON_PROPERTIES)[number]

/**
 * Which weapons a class is proficient with. `martial` is all of them, none,
 * or only those with one of the listed properties (the Rogue's "Martial
 * weapons that have the Finesse or Light property").
 */
export interface WeaponTraining {
  simple: boolean
  martial: boolean | readonly WeaponProperty[]
}

const ALL_WEAPONS: WeaponTraining = { simple: true, martial: true }
const SIMPLE_WEAPONS: WeaponTraining = { simple: true, martial: false }
const NO_WEAPONS: WeaponTraining = { simple: false, martial: false }
const MARTIAL_WEAPONS: WeaponTraining = { simple: false, martial: true }

/**
 * Each SRD class's weapon proficiencies: `starting` from its Core Traits
 * table ("Weapon Proficiencies"), `multiclass` from its "As a Multiclass
 * Character" list, which is what a class taken after the first gives. Only
 * the Barbarian, Fighter, Paladin and Ranger give any weapons that way
 * (Martial weapons); every class already gives Simple ones to a character
 * who started in it. The imported class entries carry this only as a row of
 * a Markdown table, so it is data here, keyed by slug like the rest.
 */
export const CLASS_WEAPON_TRAINING: Readonly<Record<string, { starting: WeaponTraining; multiclass: WeaponTraining }>> = {
  barbarian: { starting: ALL_WEAPONS, multiclass: MARTIAL_WEAPONS },
  bard: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
  cleric: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
  druid: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
  fighter: { starting: ALL_WEAPONS, multiclass: MARTIAL_WEAPONS },
  monk: { starting: { simple: true, martial: ['light'] }, multiclass: NO_WEAPONS },
  paladin: { starting: ALL_WEAPONS, multiclass: MARTIAL_WEAPONS },
  ranger: { starting: ALL_WEAPONS, multiclass: MARTIAL_WEAPONS },
  rogue: { starting: { simple: true, martial: ['finesse', 'light'] }, multiclass: NO_WEAPONS },
  sorcerer: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
  warlock: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
  wizard: { starting: SIMPLE_WEAPONS, multiclass: NO_WEAPONS },
}

/**
 * Species traits that set a number, by SRD slug. Dwarven Toughness: "Your Hit
 * Point maximum increases by 1, and it increases by 1 again whenever you gain
 * a level", which is +1 per level.
 */
export const SPECIES_EFFECTS: Readonly<Record<string, { hpPerLevel?: { value: number; label: string } }>> = {
  dwarf: { hpPerLevel: { value: 1, label: 'Dwarven Toughness' } },
}

/**
 * The SRD 5.2 conditions a sheet can carry (T:1032), by the rules reference's
 * own slugs, so a condition on a sheet opens its entry there. Exhaustion is
 * left out: it has levels, so the sheet keeps it as a number
 * (`SheetPlay.exhaustion`), not as one more name in this list.
 */
export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const
export type Condition = (typeof CONDITIONS)[number]

export const CONDITION_NAMES: Readonly<Record<Condition, string>> = {
  blinded: 'Blinded',
  charmed: 'Charmed',
  deafened: 'Deafened',
  frightened: 'Frightened',
  grappled: 'Grappled',
  incapacitated: 'Incapacitated',
  invisible: 'Invisible',
  paralyzed: 'Paralyzed',
  petrified: 'Petrified',
  poisoned: 'Poisoned',
  prone: 'Prone',
  restrained: 'Restrained',
  stunned: 'Stunned',
  unconscious: 'Unconscious',
}

/** SRD 5.2, "Exhaustion": a creature dies at level 6. */
export const MAX_EXHAUSTION = 6

export function isCondition(value: unknown): value is Condition {
  return typeof value === 'string' && (CONDITIONS as readonly string[]).includes(value)
}

