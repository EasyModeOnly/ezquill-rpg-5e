/**
 * Gaining a level (epic E:77, T:965; D:50 §6), as SRD 5.2's "Gaining a
 * Level" orders it: choose a class (the same, or another the character
 * qualifies for), gain hit points (rolled or the fixed value), then whatever
 * the new class level brings: a subclass at 3, an Ability Score Improvement
 * or another feat at its ASI levels, an Epic Boon at 19.
 *
 * Pure: the sheet page's Level up dialog and the builder's "start above level
 * 1" both call `applyLevelUp`, one level at a time, so a level 5 character
 * built in the builder is exactly one levelled up four times.
 *
 * The tables are curated from the imported class entries (their feature
 * levels), like `./builder-tables`. Spells per level are not chosen here yet;
 * the Spells step comes with the spell list filter.
 */

import { cryptoDie } from './dice'
import { type Ability, type HitDie, MAX_CHARACTER_LEVEL } from './character-tables'
import { CLASS_BUILD } from './builder-tables'
import type { Sheet, SheetClass } from './sheet'

/** The class level that brings a subclass, in every SRD 5.2 class. */
export const SUBCLASS_LEVEL = 3

/** Each class's one SRD subclass, by slug. */
export const SRD_SUBCLASS: Readonly<Record<string, string>> = {
  barbarian: 'path-of-the-berserker', bard: 'college-of-lore', cleric: 'life-domain', druid: 'circle-of-the-land',
  fighter: 'champion', monk: 'warrior-of-the-open-hand', paladin: 'oath-of-devotion', ranger: 'hunter',
  rogue: 'thief', sorcerer: 'draconic-sorcery', warlock: 'fiend-patron', wizard: 'evoker',
}

/** Class levels with an Ability Score Improvement: Fighter and Rogue have more. */
const DEFAULT_ASI_LEVELS = [4, 8, 12, 16] as const
export const ASI_LEVELS: Readonly<Record<string, readonly number[]>> = {
  fighter: [4, 6, 8, 12, 14, 16],
  rogue: [4, 8, 10, 12, 16],
}
export const asiLevelsOf = (classSlug: string) => ASI_LEVELS[classSlug] ?? DEFAULT_ASI_LEVELS

export const EPIC_BOON_LEVEL = 19

/** General feats an ASI level may take instead (SRD 5.2 has one besides the ASI itself). */
export const GENERAL_FEATS: Readonly<Record<string, { abilities: readonly Ability[] }>> = {
  grappler: { abilities: ['str', 'dex'] },
}

export const EPIC_BOONS = [
  'boon-of-combat-prowess', 'boon-of-dimensional-travel', 'boon-of-fate', 'boon-of-irresistible-offense',
  'boon-of-spell-recall', 'boon-of-the-night-spirit', 'boon-of-truesight',
] as const

/** What an ASI level takes: the ASI itself (+2, or +1 and +1), or a General feat with its +1. */
export type AsiChoice =
  | { kind: 'plusTwo'; ability?: Ability }
  | { kind: 'plusOneEach'; first?: Ability; second?: Ability }
  | { kind: 'feat'; slug?: string; ability?: Ability }

export interface LevelUpChoice {
  classSlug?: string
  /** A rolled hit die, or null for the fixed value. */
  hitPoints: number | null
  subclassSlug?: string
  asi?: AsiChoice
  /** An Epic Boon's slug and the ability its +1 (to 30) goes to. */
  boon?: { slug?: string; ability?: Ability }
}

export const emptyLevelUp = (classSlug?: string): LevelUpChoice => ({ classSlug, hitPoints: null })

const totalLevel = (sheet: Sheet) => sheet.classes.reduce((n, c) => n + c.level, 0)
const classOf = (sheet: Sheet, slug: string) =>
  sheet.classes.find((c) => c.class.source === 'rules' && c.class.id === slug)

/** The class level the choice would reach: 1 for a new class. */
export function nextClassLevel(sheet: Sheet, classSlug: string): number {
  return (classOf(sheet, classSlug)?.level ?? 0) + 1
}

/** What the new level brings, given the class it is taken in. */
export function levelBrings(sheet: Sheet, classSlug: string): { subclass: boolean; asi: boolean; boon: boolean } {
  const level = nextClassLevel(sheet, classSlug)
  return {
    subclass: level === SUBCLASS_LEVEL && !!SRD_SUBCLASS[classSlug],
    asi: asiLevelsOf(classSlug).includes(level),
    boon: level === EPIC_BOON_LEVEL,
  }
}

/**
 * Multiclassing (SRD 5.2): "you must have a score of at least 13 in the
 * primary ability of your current classes and your new class." A class with
 * two primary abilities joined by "or" needs one of them; by "and", both.
 * `scores` are the current scores, after increases (the derive module's).
 */
export function multiclassBlockers(sheet: Sheet, classSlug: string, scores: Record<Ability, number>): string[] {
  if (classOf(sheet, classSlug) || sheet.classes.length === 0) return []
  const out: string[] = []
  const slugs = [...sheet.classes.filter((c) => c.class.source === 'rules').map((c) => c.class.id), classSlug]
  for (const slug of slugs) {
    const p = CLASS_BUILD[slug]?.primary
    if (!p) continue
    const meets = p.need === 'any' ? p.abilities.some((a) => scores[a] >= 13) : p.abilities.every((a) => scores[a] >= 13)
    if (!meets) out.push(slug)
  }
  return out
}

export function levelUpProblems(sheet: Sheet, choice: LevelUpChoice, scores: Record<Ability, number>, hitDie?: HitDie): string[] {
  const out: string[] = []
  if (totalLevel(sheet) >= MAX_CHARACTER_LEVEL) return ['Level 20 is the highest level.']
  if (!choice.classSlug) return ['Choose a class.']
  const blockers = multiclassBlockers(sheet, choice.classSlug, scores)
  if (blockers.length > 0) out.push('Multiclassing needs 13 in the primary ability of every class, current and new.')
  if (choice.hitPoints !== null && (!Number.isInteger(choice.hitPoints) || choice.hitPoints < 1 || (hitDie && choice.hitPoints > hitDie))) {
    out.push(`A rolled hit die is 1 to ${hitDie ?? 'its size'}.`)
  }
  const brings = levelBrings(sheet, choice.classSlug)
  if (brings.subclass && choice.subclassSlug !== SRD_SUBCLASS[choice.classSlug]) out.push('Choose a subclass.')
  if (brings.asi) {
    const a = choice.asi
    if (!a) out.push('Choose an Ability Score Improvement or a feat.')
    else if (a.kind === 'plusTwo' && !a.ability) out.push('Choose the ability for +2.')
    else if (a.kind === 'plusOneEach' && (!a.first || !a.second || a.first === a.second)) out.push('Choose two different abilities for +1 each.')
    else if (a.kind === 'feat') {
      if (!a.slug || !GENERAL_FEATS[a.slug]) out.push('Choose a feat.')
      else if (!a.ability || !GENERAL_FEATS[a.slug].abilities.includes(a.ability)) out.push('Choose the ability the feat raises.')
    }
  }
  if (brings.boon && (!choice.boon?.slug || !choice.boon.ability)) out.push('Choose an Epic Boon and the ability it raises.')
  return out
}

const label = (slug: string) => slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

/**
 * The sheet one level later. Only the CHOICES change (classes, hit point
 * rolls, increases, feats); every number follows from them in the derive
 * module. Assumes `levelUpProblems` is empty.
 */
export function applyLevelUp(sheet: Sheet, choice: LevelUpChoice): Sheet {
  const slug = choice.classSlug as string
  const next: Sheet = {
    ...sheet,
    classes: sheet.classes.map((c) => ({ ...c, hitPointRolls: [...c.hitPointRolls] })),
    abilityIncreases: [...sheet.abilityIncreases],
    feats: [...sheet.feats],
  }
  let cls: SheetClass | undefined = next.classes.find((c) => c.class.source === 'rules' && c.class.id === slug)
  if (!cls) {
    cls = { class: { source: 'rules', id: slug }, level: 0, hitPointRolls: [] }
    next.classes.push(cls)
  }
  cls.level += 1
  // hitPointRolls covers this class's levels after the character's very
  // first (the starting class's level 1 is its die maximum, not a choice),
  // padded with null (fixed) so the new entry lands at the right index.
  const isStarting = cls === next.classes[0]
  const index = cls.level - 1 - (isStarting ? 1 : 0)
  if (index >= 0) {
    while (cls.hitPointRolls.length < index) cls.hitPointRolls.push(null)
    cls.hitPointRolls[index] = choice.hitPoints
  }

  const where = `${label(slug)} ${cls.level}`
  const brings = { subclass: cls.level === SUBCLASS_LEVEL, asi: asiLevelsOf(slug).includes(cls.level), boon: cls.level === EPIC_BOON_LEVEL }
  if (brings.subclass && choice.subclassSlug) cls.subclass = { source: 'rules', id: choice.subclassSlug }
  if (brings.asi && choice.asi) {
    const a = choice.asi
    if (a.kind === 'feat' && a.slug && a.ability) {
      next.feats.push({ source: 'rules', id: a.slug })
      next.abilityIncreases.push({ ability: a.ability, amount: 1, source: `${label(a.slug)} (${where})`, max: 20 })
    } else {
      next.feats.push({ source: 'rules', id: 'ability-score-improvement' })
      const source = `Ability Score Improvement (${where})`
      if (a.kind === 'plusTwo' && a.ability) next.abilityIncreases.push({ ability: a.ability, amount: 2, source, max: 20 })
      if (a.kind === 'plusOneEach' && a.first && a.second) {
        next.abilityIncreases.push({ ability: a.first, amount: 1, source, max: 20 })
        next.abilityIncreases.push({ ability: a.second, amount: 1, source, max: 20 })
      }
    }
  }
  if (brings.boon && choice.boon?.slug && choice.boon.ability) {
    next.feats.push({ source: 'rules', id: choice.boon.slug })
    next.abilityIncreases.push({ ability: choice.boon.ability, amount: 1, source: `${label(choice.boon.slug)} (${where})`, max: 30 })
  }
  return next
}

/**
 * One fair roll of a die of any size, from the platform's cryptographic
 * source (rejection sampling, so no face is favoured). `random` is for tests.
 */
export function rollDie(sides: number, random?: () => number): number {
  if (random) return 1 + Math.floor(random() * sides)
  return cryptoDie(sides)
}

/**
 * "Starting Equipment at Higher Levels" (SRD 5.2, "Create Your Character"):
 * what a character starting above level 1 adds to the normal starting
 * equipment. The gold's 1d10 is rolled by the builder; the magic items are the
 * GM's to give, so they are listed, never chosen here.
 */
export const HIGHER_LEVEL_START: readonly {
  from: number
  to: number
  gp: number
  rollTimes: number
  magicItems: string
}[] = [
  { from: 2, to: 4, gp: 0, rollTimes: 0, magicItems: '1 Common' },
  { from: 5, to: 10, gp: 500, rollTimes: 25, magicItems: '1 Common, 1 Uncommon' },
  { from: 11, to: 16, gp: 5000, rollTimes: 250, magicItems: '2 Common, 3 Uncommon, 1 Rare' },
  { from: 17, to: 20, gp: 20000, rollTimes: 250, magicItems: '2 Common, 4 Uncommon, 3 Rare, 1 Very Rare' },
]

export const higherLevelStart = (level: number) => HIGHER_LEVEL_START.find((r) => level >= r.from && level <= r.to)

/**
 * The STORED sheet with a level up's choices written over it (classes,
 * increases, feats) and every other key kept as stored: the sheet columns
 * assign, and `readSheet` drops keys it does not know, so writing its result
 * back would delete what a newer client wrote. Used for a seat's sheet and a
 * base sheet alike.
 */
export function withLevelUp(stored: unknown, next: Sheet): Record<string, unknown> {
  const base = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {}
  return { ...base, classes: next.classes, abilityIncreases: next.abilityIncreases, feats: next.feats }
}
