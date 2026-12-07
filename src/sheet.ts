/**
 * A 5e character sheet AS STORED: `campaign_seats.sheet` (000082) and an
 * entity's base sheet. Epic E:77, task T:963.
 *
 * STORE INPUTS, DERIVE OUTPUTS. The sheet holds what a player CHOSE (base
 * scores and their increases, class levels, hit-point rolls, proficiencies,
 * equipment, spells) and what happens at the table (damage taken, slots
 * spent). It never holds a modifier, a save, AC or a spell DC: those are
 * `deriveSheet`'s, every time, so a level-up or a new suit of armour can never
 * leave a stale number behind. A field that could be computed does not belong
 * here.
 *
 * The JSONB column is a hole in the API's strict decoding (CLAUDE.md, on
 * `entities.profile`), so this type IS the contract, and `readSheet` is the
 * one way in: it takes whatever is stored (a new seat's `{}`, an older
 * version) and returns a whole sheet with every default filled in.
 */

import {
  ABILITIES,
  type Ability,
  CONDITIONS,
  type Condition,
  MAX_EXHAUSTION,
  SKILLS,
  type Skill,
  SIZES,
  type Size,
} from './character-tables'

/**
 * What a sheet refers to: an SRD entry by slug (`source: 'rules'`), or a
 * homebrew one by entity id. The same shape an encounter's combatant uses.
 * `kind` is needed only where the slot alone does not say it: an equipment
 * line may be ordinary gear (`equipment`) or a magic item (`magic_item`).
 */
export interface SheetRef {
  source: 'rules' | 'entity'
  id: string
  kind?: string
}

/** A stable key for a ref, for maps of resolved facts. */
export function refKey(ref: SheetRef): string {
  return `${ref.source}:${ref.kind ? `${ref.kind}/` : ''}${ref.id}`
}

/**
 * Levels in one class. The FIRST class in `classes` is the one the character
 * started in: it sets the level 1 hit points and the saving throws.
 */
export interface SheetClass {
  class: SheetRef
  subclass?: SheetRef
  level: number
  /**
   * Hit points gained at each level of this class after the character's very
   * first: a rolled die value, or null for the fixed value. Shorter than the
   * levels it covers means fixed for the rest. The level 1 maximum is never
   * here: it is not a choice.
   */
  hitPointRolls: (number | null)[]
}

/** An ability score increase, from a background, a feat or an Epic Boon. */
export interface AbilityIncrease {
  ability: Ability
  amount: number
  /** Where it came from, for the sheet to say: "Background", "Ability Score Improvement (4)". */
  source: string
  /** The score this increase may not raise past: 20, or 30 for an Epic Boon. */
  max?: number
}

export interface EquipmentLine {
  item: SheetRef
  quantity: number
  /** Worn or wielded: only equipped armour and shields count toward AC. */
  equipped: boolean
  attuned: boolean
}

export interface SheetSpell {
  spell: SheetRef
  /** The class the spell is prepared for; it sets the spellcasting ability. */
  class: SheetRef
  prepared: boolean
}

/**
 * A number a feature, a feat or a magic item adds that the derivation cannot
 * know from the rules data: Alert's initiative, Tough's hit points, a Ring of
 * Protection's AC and saves. Explicit and labelled, so the sheet can show
 * where a number came from, rather than the module guessing from prose.
 */
export type AdjustmentTarget =
  | 'ac'
  | 'initiative'
  | 'speed'
  | 'hpMax'
  | 'hpPerLevel'
  | 'passivePerception'
  | 'spellSaveDc'
  | 'spellAttack'
  | 'allSaves'
  | `save:${Ability}`
  | `skill:${Skill}`

export interface Adjustment {
  target: AdjustmentTarget
  value: number
  note: string
}

/** Coins by denomination, as the SRD counts them. */
export interface Coins {
  cp: number
  sp: number
  ep: number
  gp: number
  pp: number
}

export const COINS = ['pp', 'gp', 'ep', 'sp', 'cp'] as const

/**
 * Gear the rules data has no entry for ("Arcane Focus (crystal)", "Book
 * (prayers)"): carried and listed, but with no facts, so it adds no weight
 * and no number. Never a way round an entry that exists: those go in
 * `equipment`, by ref.
 */
export interface OtherGear {
  name: string
  quantity: number
}

/**
 * Death Saving Throws (SRD 5.2, "Dropping to 0 Hit Points"; T:1170): how many
 * of each a character at 0 Hit Points has collected, 0 to `DEATH_SAVES_TO_END`.
 * Three successes is Stable and three failures is dead; both stay put until
 * something clears them (see `./play`).
 */
export interface DeathSaves {
  successes: number
  failures: number
}

/** Three of either kind ends it: Stable, or dead. */
export const DEATH_SAVES_TO_END = 3

/** What happens at the table: kept on the sheet, but never derived from it. */
export interface SheetPlay {
  /** Damage taken, so current HP follows a changed maximum. */
  damage: number
  tempHitPoints: number
  /** Expended slots by spell level; index 0 is level 1. */
  slotsExpended: number[]
  pactSlotsExpended: number
  hitDiceSpent: number
  /** SRD conditions on the character now (T:1032), in the order of `CONDITIONS`. */
  conditions: Condition[]
  /** Exhaustion level, 0 to `MAX_EXHAUSTION`. */
  exhaustion: number
  /** The player's own notes, in this campaign. The GM reads and writes them too. */
  notes: string
  /** Death Saving Throws while at 0 Hit Points (T:1170); 0/0 otherwise. */
  deathSaves: DeathSaves
}

/** A sheet's longest notes; past it a save is cut, never refused. */
export const MAX_SHEET_NOTES = 4000

export const SHEET_VERSION = 1

export interface Sheet {
  version: typeof SHEET_VERSION
  /** Base scores, before increases: the rolled, bought or standard-array numbers. */
  baseScores: Record<Ability, number>
  /**
   * The dice behind rolled base scores, kept when they were rolled in the app
   * (DEC:260 answer 5): six sets of four d6, in the order they were rolled.
   * Empty for the standard array, point buy, or numbers typed from a table.
   */
  abilityRolls: number[][]
  abilityIncreases: AbilityIncrease[]
  classes: SheetClass[]
  species?: SheetRef
  background?: SheetRef
  /** Only for a species that lets the player choose (Small or Medium). */
  size?: Size
  skillProficiencies: Skill[]
  skillExpertise: Skill[]
  /** Saving throws beyond the starting class's (a feat such as Resilient). */
  extraSaveProficiencies: Ability[]
  /**
   * Feats taken (a background's Origin feat, a Fighting Style, an Ability
   * Score Improvement's alternative). The ones with a number the derivation
   * can know (Alert, Defense) are applied by it, not entered as bonuses.
   */
  feats: SheetRef[]
  /** Tool proficiencies, as the SRD names them ("Thieves' Tools"). */
  toolProficiencies: string[]
  languages: string[]
  equipment: EquipmentLine[]
  otherGear: OtherGear[]
  coins: Coins
  spells: SheetSpell[]
  adjustments: Adjustment[]
  play: SheetPlay
}

/** A new sheet: every score 10, no class yet. */
export function emptySheet(): Sheet {
  return {
    version: SHEET_VERSION,
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    abilityRolls: [],
    abilityIncreases: [],
    classes: [],
    skillProficiencies: [],
    skillExpertise: [],
    extraSaveProficiencies: [],
    feats: [],
    toolProficiencies: [],
    languages: [],
    equipment: [],
    otherGear: [],
    coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    spells: [],
    adjustments: [],
    play: {
      damage: 0,
      tempHitPoints: 0,
      slotsExpended: [],
      pactSlotsExpended: 0,
      hitDiceSpent: 0,
      conditions: [],
      exhaustion: 0,
      notes: '',
      deathSaves: { successes: 0, failures: 0 },
    },
  }
}

// ---------------------------------------------------------------------------
// readSheet: whatever is stored, as a whole sheet
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const arrayOf = <T>(v: unknown, pick: (item: unknown) => T | undefined): T[] =>
  Array.isArray(v) ? v.map(pick).filter((x): x is T => x !== undefined) : []

function readRef(v: unknown): SheetRef | undefined {
  if (!isObject(v) || (v.source !== 'rules' && v.source !== 'entity') || typeof v.id !== 'string' || !v.id) {
    return undefined
  }
  return { source: v.source, id: v.id, ...(typeof v.kind === 'string' && v.kind ? { kind: v.kind } : {}) }
}

const isAbility = (v: unknown): v is Ability => (ABILITIES as readonly unknown[]).includes(v)
const isSkill = (v: unknown): v is Skill => (SKILLS as readonly unknown[]).includes(v)
const unique = <T>(xs: T[]) => [...new Set(xs)]

/**
 * Reads a stored sheet. Never throws: anything malformed is dropped or
 * defaulted, field by field, so a sheet damaged by an old client still opens
 * (and shows what it can) rather than taking the seat's page down.
 */
export function readSheet(stored: unknown): Sheet {
  const sheet = emptySheet()
  if (!isObject(stored)) return sheet

  if (isObject(stored.baseScores)) {
    for (const a of ABILITIES) {
      const v = stored.baseScores[a]
      if (isNumber(v)) sheet.baseScores[a] = Math.round(v)
    }
  }
  sheet.abilityRolls = arrayOf(stored.abilityRolls, (v) =>
    Array.isArray(v) && v.every((d) => isNumber(d) && d >= 1 && d <= 6) ? v.map((d) => Math.round(d as number)) : undefined
  )
  sheet.abilityIncreases = arrayOf(stored.abilityIncreases, (v) =>
    isObject(v) && isAbility(v.ability) && isNumber(v.amount)
      ? {
          ability: v.ability,
          amount: Math.round(v.amount),
          source: typeof v.source === 'string' ? v.source : '',
          ...(isNumber(v.max) ? { max: v.max } : {}),
        }
      : undefined
  )
  sheet.classes = arrayOf(stored.classes, (v) => {
    if (!isObject(v)) return undefined
    const cls = readRef(v.class)
    if (!cls || !isNumber(v.level) || v.level < 1) return undefined
    const subclass = readRef(v.subclass)
    return {
      class: cls,
      ...(subclass ? { subclass } : {}),
      level: Math.floor(v.level),
      hitPointRolls: Array.isArray(v.hitPointRolls)
        ? v.hitPointRolls.map((r) => (isNumber(r) ? Math.round(r) : null))
        : [],
    }
  })
  const species = readRef(stored.species)
  if (species) sheet.species = species
  const background = readRef(stored.background)
  if (background) sheet.background = background
  if ((SIZES as readonly unknown[]).includes(stored.size)) sheet.size = stored.size as Size

  sheet.skillProficiencies = unique(arrayOf(stored.skillProficiencies, (v) => (isSkill(v) ? v : undefined)))
  sheet.skillExpertise = unique(arrayOf(stored.skillExpertise, (v) => (isSkill(v) ? v : undefined)))
  sheet.extraSaveProficiencies = unique(arrayOf(stored.extraSaveProficiencies, (v) => (isAbility(v) ? v : undefined)))
  sheet.feats = arrayOf(stored.feats, readRef)
  const strings = (v: unknown) =>
    unique(arrayOf(v, (x) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)))
  sheet.toolProficiencies = strings(stored.toolProficiencies)
  sheet.languages = strings(stored.languages)
  sheet.otherGear = arrayOf(stored.otherGear, (v) =>
    isObject(v) && typeof v.name === 'string' && v.name.trim()
      ? { name: v.name.trim(), quantity: isNumber(v.quantity) && v.quantity >= 0 ? v.quantity : 1 }
      : undefined
  )
  if (isObject(stored.coins)) {
    for (const c of COINS) {
      const v = stored.coins[c]
      if (isNumber(v) && v > 0) sheet.coins[c] = Math.floor(v)
    }
  }
  sheet.equipment = arrayOf(stored.equipment, (v) => {
    if (!isObject(v)) return undefined
    const item = readRef(v.item)
    if (!item) return undefined
    return {
      item,
      quantity: isNumber(v.quantity) && v.quantity >= 0 ? v.quantity : 1,
      equipped: v.equipped === true,
      attuned: v.attuned === true,
    }
  })
  sheet.spells = arrayOf(stored.spells, (v) => {
    if (!isObject(v)) return undefined
    const spell = readRef(v.spell)
    const cls = readRef(v.class)
    return spell && cls ? { spell, class: cls, prepared: v.prepared === true } : undefined
  })
  sheet.adjustments = arrayOf(stored.adjustments, (v) =>
    isObject(v) && typeof v.target === 'string' && isAdjustmentTarget(v.target) && isNumber(v.value)
      ? { target: v.target, value: v.value, note: typeof v.note === 'string' ? v.note : '' }
      : undefined
  )
  if (isObject(stored.play)) {
    const p = stored.play
    sheet.play = {
      damage: isNumber(p.damage) && p.damage > 0 ? p.damage : 0,
      tempHitPoints: isNumber(p.tempHitPoints) && p.tempHitPoints > 0 ? p.tempHitPoints : 0,
      slotsExpended: arrayOf(p.slotsExpended, (n) => (isNumber(n) && n >= 0 ? n : 0)),
      pactSlotsExpended: isNumber(p.pactSlotsExpended) && p.pactSlotsExpended > 0 ? p.pactSlotsExpended : 0,
      hitDiceSpent: isNumber(p.hitDiceSpent) && p.hitDiceSpent > 0 ? p.hitDiceSpent : 0,
      // Absent on every sheet written before T:1032: none, not an error.
      conditions: CONDITIONS.filter((c) => Array.isArray(p.conditions) && p.conditions.includes(c)),
      exhaustion: isNumber(p.exhaustion) ? Math.min(MAX_EXHAUSTION, Math.max(0, Math.floor(p.exhaustion))) : 0,
      notes: typeof p.notes === 'string' ? p.notes.slice(0, MAX_SHEET_NOTES) : '',
      // Absent on every sheet written before T:1170: 0/0, not an error.
      deathSaves: readDeathSaves(p.deathSaves),
    }
  }
  return sheet
}

function readDeathSaves(v: unknown): DeathSaves {
  const count = (n: unknown) =>
    isNumber(n) ? Math.min(DEATH_SAVES_TO_END, Math.max(0, Math.floor(n))) : 0
  return isObject(v) ? { successes: count(v.successes), failures: count(v.failures) } : { successes: 0, failures: 0 }
}

const PLAIN_TARGETS = new Set([
  'ac', 'initiative', 'speed', 'hpMax', 'hpPerLevel', 'passivePerception', 'spellSaveDc', 'spellAttack', 'allSaves',
])

function isAdjustmentTarget(t: string): t is AdjustmentTarget {
  if (PLAIN_TARGETS.has(t)) return true
  if (t.startsWith('save:')) return isAbility(t.slice(5))
  if (t.startsWith('skill:')) return isSkill(t.slice(6))
  return false
}
