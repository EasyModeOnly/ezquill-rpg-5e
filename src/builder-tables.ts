/**
 * What the character builder offers, curated from the SRD 5.2's own text
 * (epic E:77, T:965; D:50 §2). Where the rules data is PROSE rather than
 * fields ("Choose 2: Animal Handling, Athletics, …", "Choose A or B: (A)
 * Greataxe, 4 Handaxes, …"), this table states it once, so the builder never
 * parses prose at runtime.
 *
 * Transcribed from each class's "Core <Class> Traits" table and each
 * background's benefits as `cmd/rules-import` loads them, and held to them by
 * `__tests__/builder-tables.test.ts` (every slug is an SRD entry the import
 * has, every skill is one of the eighteen). Items are SRD equipment slugs;
 * gear the equipment list has no entry for ("Arcane Focus (crystal)",
 * "Spellbook") is `other`, carried by name. Two judgement calls, both noted
 * where they are made: a focus that IS a weapon ("Druidic Focus
 * (Quarterstaff)") is that weapon, and "Book (prayers)" is the SRD's Book.
 */

import type { Ability, Skill } from './character-tables'

export interface PackageItem {
  slug: string
  quantity: number
  /** Armour and shields: "Armour starts equipped" (D:50 §2), so the summary's AC follows. */
  equipped?: true
}

/** One item the player picks from a list: "Holy Symbol", "Musical Instrument of your choice". */
export interface PackageChoice {
  label: string
  from: readonly string[]
  /** The tool proficiency it must match ("chosen for the tool proficiency above"). */
  sameAsTool?: true
}

export interface EquipmentPackage {
  key: 'A' | 'B' | 'C'
  items: readonly PackageItem[]
  choices: readonly PackageChoice[]
  other: readonly { name: string; quantity: number }[]
  gp: number
}

export interface ToolChoice {
  count: number
  /** Tool proficiency names, as the SRD names the tools. */
  from: readonly string[]
}

export interface ClassBuild {
  /** "Strength or Dexterity" is `any`; "Dexterity and Wisdom" is `all` (multiclassing needs 13 in them). */
  primary: { abilities: readonly Ability[]; need: 'any' | 'all' }
  skills: { count: number; from: readonly Skill[] | 'any' }
  armorTraining: string
  tools: { fixed: readonly string[]; choose?: ToolChoice }
  /** A feat chosen at level 1 from a category: the Fighter's Fighting Style. */
  levelOneFeat?: { category: string; from: readonly string[]; recommended: string }
  equipment: readonly EquipmentPackage[]
}

export interface BackgroundBuild {
  /** The three abilities the background may raise: +2/+1, or +1 to all three. */
  abilities: readonly [Ability, Ability, Ability]
  skills: readonly [Skill, Skill]
  tools: { fixed: readonly string[]; choose?: ToolChoice }
  /** The Origin feat, by SRD slug; `note` is the part in parentheses ("Cleric"). */
  feat: { slug: string; note?: string }
  equipment: readonly EquipmentPackage[]
}

export interface SpeciesBuild {
  /** Skill proficiencies the species lets the player choose (Skillful, Keen Senses). */
  skillChoice?: { count: number; from: readonly Skill[] | 'any'; trait: string }
  /** Versatile: an Origin feat of the player's choice. */
  originFeat?: { trait: string }
}

// ---------------------------------------------------------------------------
// Tools, as the SRD names them, with their equipment slugs
// ---------------------------------------------------------------------------

export const ARTISANS_TOOLS: Readonly<Record<string, string>> = {
  "Alchemist's Supplies": 'alchemists-supplies',
  "Brewer's Supplies": 'brewers-supplies',
  "Calligrapher's Supplies": 'calligraphers-supplies',
  "Carpenter's Tools": 'carpenters-tools',
  "Cartographer's Tools": 'cartographers-tools',
  "Cobbler's Tools": 'cobblers-tools',
  "Cook's Utensils": 'cooks-utensils',
  "Glassblower's Tools": 'glassblowers-tools',
  "Jeweler's Tools": 'jewelers-tools',
  "Leatherworker's Tools": 'leatherworkers-tools',
  "Mason's Tools": 'masons-tools',
  "Painter's Supplies": 'painters-supplies',
  "Potter's Tools": 'potters-tools',
  "Smith's Tools": 'smiths-tools',
  "Tinker's Tools": 'tinkers-tools',
  "Weaver's Tools": 'weavers-tools',
  "Woodcarver's Tools": 'woodcarvers-tools',
}

export const MUSICAL_INSTRUMENTS: Readonly<Record<string, string>> = {
  Bagpipes: 'musical-instrument-bagpipes',
  Drum: 'musical-instrument-drum',
  Dulcimer: 'musical-instrument-dulcimer',
  Flute: 'musical-instrument-flute',
  Horn: 'musical-instrument-horn',
  Lute: 'musical-instrument-lute',
  Lyre: 'musical-instrument-lyre',
  'Pan Flute': 'musical-instrument-pan-flute',
  Shawm: 'musical-instrument-shawm',
  Viol: 'musical-instrument-viol',
}

export const GAMING_SETS: Readonly<Record<string, string>> = {
  Dice: 'gaming-set-dice',
  Dragonchess: 'gaming-set-dragonchess',
  'Playing Cards': 'gaming-set-playing-cards',
  'Three-Dragon Ante': 'gaming-set-three-dragon-ante',
}

/** Every tool a proficiency may name, to its equipment slug. */
export const TOOL_SLUGS: Readonly<Record<string, string>> = {
  ...ARTISANS_TOOLS,
  ...Object.fromEntries(Object.entries(MUSICAL_INSTRUMENTS).map(([n, s]) => [`Musical Instrument, ${n}`, s])),
  ...Object.fromEntries(Object.entries(GAMING_SETS).map(([n, s]) => [`Gaming Set, ${n}`, s])),
  "Thieves' Tools": 'thieves-tools',
  'Herbalism Kit': 'herbalism-kit',
}

const instrumentTools = Object.keys(MUSICAL_INSTRUMENTS).map((n) => `Musical Instrument, ${n}`)
const gamingTools = Object.keys(GAMING_SETS).map((n) => `Gaming Set, ${n}`)
const toolSlugs = (names: readonly string[]) => names.map((n) => TOOL_SLUGS[n])

const item = (slug: string, quantity = 1): PackageItem => ({ slug, quantity })
const worn = (slug: string): PackageItem => ({ slug, quantity: 1, equipped: true })
const gold = (key: 'A' | 'B' | 'C', gp: number): EquipmentPackage => ({ key, items: [], choices: [], other: [], gp })
const HOLY_SYMBOL: PackageChoice = {
  label: 'Holy Symbol',
  from: ['holy-symbol-amulet', 'holy-symbol-emblem', 'holy-symbol-reliquary'],
}

// ---------------------------------------------------------------------------
// Classes ("Core <Class> Traits")
// ---------------------------------------------------------------------------

export const CLASS_BUILD: Readonly<Record<string, ClassBuild>> = {
  barbarian: {
    primary: { abilities: ['str'], need: 'all' },
    skills: { count: 2, from: ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'] },
    armorTraining: 'Light and Medium armor and Shields',
    tools: { fixed: [] },
    equipment: [
      { key: 'A', items: [item('greataxe'), item('handaxe', 4), item('explorers-pack')], choices: [], other: [], gp: 15 },
      gold('B', 75),
    ],
  },
  bard: {
    primary: { abilities: ['cha'], need: 'all' },
    skills: { count: 3, from: 'any' },
    armorTraining: 'Light armor',
    tools: { fixed: [], choose: { count: 3, from: instrumentTools } },
    equipment: [
      {
        key: 'A',
        items: [worn('leather-armor'), item('dagger', 2), item('entertainers-pack')],
        choices: [{ label: 'Musical Instrument of your choice', from: toolSlugs(instrumentTools) }],
        other: [],
        gp: 19,
      },
      gold('B', 90),
    ],
  },
  cleric: {
    primary: { abilities: ['wis'], need: 'all' },
    skills: { count: 2, from: ['history', 'insight', 'medicine', 'persuasion', 'religion'] },
    armorTraining: 'Light and Medium armor and Shields',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        items: [worn('chain-shirt'), worn('shield'), item('mace'), item('priests-pack')],
        choices: [HOLY_SYMBOL],
        other: [],
        gp: 7,
      },
      gold('B', 110),
    ],
  },
  druid: {
    primary: { abilities: ['wis'], need: 'all' },
    skills: {
      count: 2,
      from: ['animal-handling', 'arcana', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'],
    },
    armorTraining: 'Light armor and Shields',
    tools: { fixed: ['Herbalism Kit'] },
    equipment: [
      {
        key: 'A',
        // "Druidic Focus (Quarterstaff)": the focus is the staff, so it is the weapon.
        items: [worn('leather-armor'), worn('shield'), item('sickle'), item('quarterstaff'), item('explorers-pack'),
          item('herbalism-kit')],
        choices: [],
        other: [],
        gp: 9,
      },
      gold('B', 50),
    ],
  },
  fighter: {
    primary: { abilities: ['str', 'dex'], need: 'any' },
    skills: {
      count: 2,
      from: ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'persuasion',
        'perception', 'survival'],
    },
    armorTraining: 'Light, Medium, and Heavy armor and Shields',
    tools: { fixed: [] },
    // "You gain a Fighting Style feat of your choice … Defense is recommended."
    levelOneFeat: {
      category: 'Fighting Style',
      from: ['archery', 'defense', 'great-weapon-fighting', 'two-weapon-fighting'],
      recommended: 'defense',
    },
    equipment: [
      {
        key: 'A',
        items: [worn('chain-mail'), item('greatsword'), item('flail'), item('javelin', 8), item('dungeoneers-pack')],
        choices: [],
        other: [],
        gp: 4,
      },
      {
        key: 'B',
        items: [worn('studded-leather-armor'), item('scimitar'), item('shortsword'), item('longbow'), item('arrows-20'),
          item('quiver'), item('dungeoneers-pack')],
        choices: [],
        other: [],
        gp: 11,
      },
      gold('C', 155),
    ],
  },
  monk: {
    primary: { abilities: ['dex', 'wis'], need: 'all' },
    skills: { count: 2, from: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'] },
    armorTraining: 'None',
    tools: { fixed: [], choose: { count: 1, from: [...Object.keys(ARTISANS_TOOLS), ...instrumentTools] } },
    equipment: [
      {
        key: 'A',
        items: [item('spear'), item('dagger', 5), item('explorers-pack')],
        choices: [{
          label: 'Artisan’s Tools or Musical Instrument chosen for your tool proficiency',
          from: toolSlugs([...Object.keys(ARTISANS_TOOLS), ...instrumentTools]),
          sameAsTool: true,
        }],
        other: [],
        gp: 11,
      },
      gold('B', 50),
    ],
  },
  paladin: {
    primary: { abilities: ['str', 'cha'], need: 'all' },
    skills: { count: 2, from: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'] },
    armorTraining: 'Light, Medium, and Heavy armor and Shields',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        items: [worn('chain-mail'), worn('shield'), item('longsword'), item('javelin', 6), item('priests-pack')],
        choices: [HOLY_SYMBOL],
        other: [],
        gp: 9,
      },
      gold('B', 150),
    ],
  },
  ranger: {
    primary: { abilities: ['dex', 'wis'], need: 'all' },
    skills: {
      count: 3,
      from: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'],
    },
    armorTraining: 'Light and Medium armor and Shields',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        items: [worn('studded-leather-armor'), item('scimitar'), item('shortsword'), item('longbow'), item('arrows-20'),
          item('quiver'), item('druidic-focus-sprig-of-mistletoe'), item('explorers-pack')],
        choices: [],
        other: [],
        gp: 7,
      },
      gold('B', 150),
    ],
  },
  rogue: {
    primary: { abilities: ['dex'], need: 'all' },
    skills: {
      count: 4,
      from: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception',
        'persuasion', 'sleight-of-hand', 'stealth'],
    },
    armorTraining: 'Light armor',
    tools: { fixed: ["Thieves' Tools"] },
    equipment: [
      {
        key: 'A',
        items: [worn('leather-armor'), item('dagger', 2), item('shortsword'), item('shortbow'), item('arrows-20'),
          item('quiver'), item('thieves-tools'), item('burglars-pack')],
        choices: [],
        other: [],
        gp: 8,
      },
      gold('B', 100),
    ],
  },
  sorcerer: {
    primary: { abilities: ['cha'], need: 'all' },
    skills: { count: 2, from: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'] },
    armorTraining: 'None',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        items: [item('spear'), item('dagger', 2), item('dungeoneers-pack')],
        choices: [],
        other: [{ name: 'Arcane Focus (crystal)', quantity: 1 }],
        gp: 28,
      },
      gold('B', 50),
    ],
  },
  warlock: {
    primary: { abilities: ['cha'], need: 'all' },
    skills: {
      count: 2,
      from: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'],
    },
    armorTraining: 'Light armor',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        // "Book (occult lore)" is the SRD's Book.
        items: [worn('leather-armor'), item('sickle'), item('dagger', 2), item('book'), item('scholars-pack')],
        choices: [],
        other: [{ name: 'Arcane Focus (orb)', quantity: 1 }],
        gp: 15,
      },
      gold('B', 100),
    ],
  },
  wizard: {
    primary: { abilities: ['int'], need: 'all' },
    skills: { count: 2, from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'] },
    armorTraining: 'None',
    tools: { fixed: [] },
    equipment: [
      {
        key: 'A',
        // "Arcane Focus (Quarterstaff)": the focus is the staff.
        items: [item('dagger', 2), item('quarterstaff'), item('robe'), item('scholars-pack')],
        choices: [],
        other: [{ name: 'Spellbook', quantity: 1 }],
        gp: 5,
      },
      gold('B', 55),
    ],
  },
}

// ---------------------------------------------------------------------------
// Backgrounds
// ---------------------------------------------------------------------------

export const BACKGROUND_BUILD: Readonly<Record<string, BackgroundBuild>> = {
  acolyte: {
    abilities: ['int', 'wis', 'cha'],
    skills: ['insight', 'religion'],
    tools: { fixed: ["Calligrapher's Supplies"] },
    feat: { slug: 'magic-initiate', note: 'Cleric' },
    equipment: [
      {
        key: 'A',
        items: [item('calligraphers-supplies'), item('book'), item('parchment', 10), item('robe')],
        choices: [HOLY_SYMBOL],
        other: [],
        gp: 8,
      },
      gold('B', 50),
    ],
  },
  criminal: {
    abilities: ['dex', 'con', 'int'],
    skills: ['sleight-of-hand', 'stealth'],
    tools: { fixed: ["Thieves' Tools"] },
    feat: { slug: 'alert' },
    equipment: [
      {
        key: 'A',
        items: [item('dagger', 2), item('thieves-tools'), item('crowbar'), item('pouch', 2), item('clothes-travelers')],
        choices: [],
        other: [],
        gp: 16,
      },
      gold('B', 50),
    ],
  },
  sage: {
    abilities: ['con', 'int', 'wis'],
    skills: ['arcana', 'history'],
    tools: { fixed: ["Calligrapher's Supplies"] },
    feat: { slug: 'magic-initiate', note: 'Wizard' },
    equipment: [
      {
        key: 'A',
        items: [item('quarterstaff'), item('calligraphers-supplies'), item('book'), item('parchment', 8), item('robe')],
        choices: [],
        other: [],
        gp: 8,
      },
      gold('B', 50),
    ],
  },
  soldier: {
    abilities: ['str', 'dex', 'con'],
    skills: ['athletics', 'intimidation'],
    tools: { fixed: [], choose: { count: 1, from: gamingTools } },
    feat: { slug: 'savage-attacker' },
    equipment: [
      {
        key: 'A',
        items: [item('spear'), item('shortbow'), item('arrows-20'), item('healers-kit'), item('quiver'),
          item('clothes-travelers')],
        choices: [{ label: 'Gaming Set (the one you are proficient with)', from: toolSlugs(gamingTools), sameAsTool: true }],
        other: [],
        gp: 14,
      },
      gold('B', 50),
    ],
  },
}

// ---------------------------------------------------------------------------
// Species: only the traits that are a CHOICE the builder must ask for
// ---------------------------------------------------------------------------

export const SPECIES_BUILD: Readonly<Record<string, SpeciesBuild>> = {
  elf: { skillChoice: { count: 1, from: ['insight', 'perception', 'survival'], trait: 'Keen Senses' } },
  human: {
    skillChoice: { count: 1, from: 'any', trait: 'Skillful' },
    originFeat: { trait: 'Versatile' },
  },
}

/** The Origin feats a choice may take (SRD 5.2, "Feats": Origin category). */
export const ORIGIN_FEATS = ['alert', 'magic-initiate', 'savage-attacker', 'skilled'] as const

// ---------------------------------------------------------------------------
// Ability scores (SRD 5.2, "Generate Your Ability Scores")
// ---------------------------------------------------------------------------

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const

/** Point cost of each score, 8 to 15, with 27 points to spend. */
export const POINT_BUY_COST: Readonly<Record<number, number>> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 }
export const POINT_BUY_BUDGET = 27

export const ALIGNMENTS = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good',
  'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil',
] as const

/** Common and two more from the Standard Languages table (SRD 5.2, "Languages"). */
export const STANDARD_LANGUAGES = [
  'Common', 'Common Sign Language', 'Draconic', 'Dwarvish', 'Elvish', 'Giant', 'Gnomish', 'Goblin', 'Halfling', 'Orc',
] as const
export const RARE_LANGUAGES = [
  'Abyssal', 'Celestial', 'Deep Speech', 'Druidic', 'Infernal', 'Primordial', 'Sylvan', "Thieves' Cant", 'Undercommon',
] as const
