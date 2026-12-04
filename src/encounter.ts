/**
 * A tabletop campaign's ENCOUNTER, 5e-compatible on SRD 5.2 (the 2024 fifth-
 * edition rules): what an encounter node stores, and the difficulty derived
 * from it.
 *
 * Pure: no I/O, no React. The tables are in `./tables`, and only there.
 *
 * Store inputs, derive outputs. An encounter stores WHO is in it; its total XP,
 * its budgets and its difficulty are never stored, because they depend on the
 * party actually seated — which changes every time somebody joins, leaves or
 * levels up. A stored "High" would be wrong the session after it was written.
 */

import {
  CHALLENGE_RATINGS,
  type ChallengeRating,
  DIFFICULTIES,
  type Difficulty,
  MAX_LEVEL,
  MIN_LEVEL,
  TRIVIAL_FRACTION_OF_LOW,
  XP_BUDGET_PER_CHARACTER,
  XP_BY_CR,
} from './tables'

export type { ChallengeRating, Difficulty } from './tables'
export { CHALLENGE_RATINGS, DIFFICULTIES, XP_BY_CR, XP_BUDGET_PER_CHARACTER } from './tables'

// ---------------------------------------------------------------------------
// The stored shape: `nodes.metadata.encounter`
// ---------------------------------------------------------------------------

/**
 * What a combatant IS. `rules` is an entry in the SRD rules catalogue, by its
 * id there; `entity` is a homebrew creature the GM wrote, as a story-world
 * entity id. The ref is the truth about the combatant.
 */
export interface CombatantRef {
  source: 'rules' | 'entity'
  id: string
}

/**
 * One line of an encounter: `count` of the same creature.
 *
 * `name` and `cr` are a DENORMALISED display hint, copied when the line was
 * added, so an encounter can still be read (and roughly priced) when the rules
 * entry or the homebrew entity is not loaded. They are not authoritative: when
 * the ref resolves, what it resolves to wins, and a GM who edits the homebrew
 * creature's CR changes the encounter without touching this row. Never treat
 * a stale hint as a reason to rewrite the ref's target.
 */
export interface EncounterCombatant {
  ref: CombatantRef
  count: number
  name?: string
  cr?: ChallengeRating
}

/** The type of `metadata.encounter` on an encounter node. */
export interface EncounterData {
  combatants: EncounterCombatant[]
  terrain?: string
  treasure?: string
  notes?: string
}

const CR_SET: ReadonlySet<string> = new Set(CHALLENGE_RATINGS)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCombatantRef(value: unknown): value is CombatantRef {
  return (
    isRecord(value) &&
    (value.source === 'rules' || value.source === 'entity') &&
    typeof value.id === 'string' &&
    value.id.length > 0
  )
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isCombatant(value: unknown): value is EncounterCombatant {
  return (
    isRecord(value) &&
    isCombatantRef(value.ref) &&
    typeof value.count === 'number' &&
    Number.isInteger(value.count) &&
    value.count >= 1 &&
    isOptionalString(value.name) &&
    (value.cr === undefined || (typeof value.cr === 'string' && CR_SET.has(value.cr)))
  )
}

/**
 * STRICT check that a value is exactly an `EncounterData`.
 *
 * `nodes.metadata` is an untyped JSONB blob the API accepts whole, so
 * `DisallowUnknownFields` never looks inside it and nothing on the server will
 * catch a wrong shape. The seed's timeline events drifted through exactly that
 * kind of hole for months, writing field names nothing read. So the reader
 * checks, every field, rather than casting. Use `normaliseEncounter` to repair
 * a near-miss instead of rejecting it.
 */
export function isEncounterData(value: unknown): value is EncounterData {
  return (
    isRecord(value) &&
    Array.isArray(value.combatants) &&
    value.combatants.every(isCombatant) &&
    isOptionalString(value.terrain) &&
    isOptionalString(value.treasure) &&
    isOptionalString(value.notes)
  )
}

/**
 * LENIENT read of whatever is in `metadata.encounter`, into a valid
 * `EncounterData`. Never throws; junk becomes an empty encounter.
 *
 * - A combatant without a valid ref is DROPPED: without one there is nothing
 *   to say what it is, and a nameless "?" in the list is worse than none.
 * - `count` is floored and clamped to at least 1. A missing or non-numeric
 *   count reads as 1, since a line naming a creature means at least one of it.
 * - A `cr` hint that does not parse is dropped, but the combatant is kept: the
 *   hint is optional and the ref may still resolve.
 * - Non-string `terrain`/`treasure`/`notes`/`name` are dropped.
 */
export function normaliseEncounter(value: unknown): EncounterData {
  if (!isRecord(value)) return { combatants: [] }

  const combatants: EncounterCombatant[] = []
  if (Array.isArray(value.combatants)) {
    for (const raw of value.combatants) {
      if (!isRecord(raw) || !isCombatantRef(raw.ref)) continue
      const combatant: EncounterCombatant = {
        ref: { source: raw.ref.source, id: raw.ref.id },
        count: normaliseCount(raw.count),
      }
      if (typeof raw.name === 'string') combatant.name = raw.name
      const cr = parseChallengeRating(raw.cr)
      if (cr !== undefined) combatant.cr = cr
      combatants.push(combatant)
    }
  }

  const out: EncounterData = { combatants }
  if (typeof value.terrain === 'string') out.terrain = value.terrain
  if (typeof value.treasure === 'string') out.treasure = value.treasure
  if (typeof value.notes === 'string') out.notes = value.notes
  return out
}

function normaliseCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  return Math.max(1, Math.floor(value))
}

/**
 * Returns a NEW, COMPLETE metadata object with `encounter` replaced and every
 * other key carried over.
 *
 * `nodes.metadata` is ASSIGNED on update (`metadata = $n`), not merged: a PATCH
 * that sends `{ encounter }` alone replaces the whole blob and takes `tags`,
 * `writingType`, scene notes and every view's block with it. So a writer must
 * rebuild the entire object from the row it READ, and send all of it. This is
 * that rebuild; pass it the metadata of the node as loaded, not `{}`.
 */
export function withEncounter(
  metadata: Record<string, unknown> | undefined,
  encounter: EncounterData,
): Record<string, unknown> {
  return { ...(metadata ?? {}), encounter }
}

// ---------------------------------------------------------------------------
// Challenge rating
// ---------------------------------------------------------------------------

const DECIMAL_TO_FRACTION: Readonly<Record<number, ChallengeRating>> = {
  0.125: '1/8',
  0.25: '1/4',
  0.5: '1/2',
}

/**
 * Reads a challenge rating from what a person or an import is likely to give:
 * `'1/4'`, `'0.25'`, `0.25`, `2`, `' 2 '`. Anything else — negative, above
 * 30, a fraction the table has no row for (`'1/3'`), not a number — is
 * `undefined`, never a guess.
 */
export function parseChallengeRating(value: unknown): ChallengeRating | undefined {
  if (typeof value === 'number') return fromNumber(value)
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (CR_SET.has(text)) return text as ChallengeRating
  if (text === '') return undefined
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text)
  if (fraction) {
    const den = Number(fraction[2])
    if (den === 0) return undefined
    return fromNumber(Number(fraction[1]) / den)
  }
  // Number('') is 0 and Number('0x2') is 2, so only plain decimals get here.
  if (!/^\d+(\.\d+)?$/.test(text)) return undefined
  return fromNumber(Number(text))
}

function fromNumber(n: number): ChallengeRating | undefined {
  if (!Number.isFinite(n)) return undefined
  const fraction = DECIMAL_TO_FRACTION[n]
  if (fraction) return fraction
  if (!Number.isInteger(n)) return undefined
  const key = String(n)
  return CR_SET.has(key) ? (key as ChallengeRating) : undefined
}

/** XP for one creature of this challenge rating. */
export function xpForChallengeRating(cr: ChallengeRating): number {
  return XP_BY_CR[cr]
}

// ---------------------------------------------------------------------------
// Difficulty — derived, never stored
// ---------------------------------------------------------------------------

export type Budgets = Readonly<Record<Difficulty, number>>

/**
 * `trivial` is below half the Low budget (ezQuill's line, not the rules'; see
 * `TRIVIAL_FRACTION_OF_LOW`). `beyond-high` is over the High budget.
 */
export type EncounterRating = 'trivial' | Difficulty | 'beyond-high'

export interface EncounterAssessment {
  /** XP of every combatant whose XP is KNOWN. A floor when `unresolved > 0`. */
  totalXp: number
  budgets: Budgets
  /**
   * `null` when no character is seated: with no party there is no budget to
   * measure against, and "trivial" (every fight is over a budget of 0) would be
   * a claim about a party that does not exist.
   */
  rating: EncounterRating | null
  /**
   * How many CREATURES (summed `count`, not lines) had no resolvable XP. Not
   * counted as 0 XP — unknown is not zero, for the same reason an unpriced AI
   * model records a NULL cost rather than 0. With any here, the rating is a
   * lower bound and the UI should say "at least".
   */
  unresolved: number
}

/** Clamps a level to 1–20 (floored). `undefined` for a non-finite value. */
function clampLevel(level: number): number | undefined {
  if (!Number.isFinite(level)) return undefined
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.floor(level)))
}

/**
 * The party's XP budget for each difficulty: the per-character value summed
 * over every seated character, at that character's own level.
 *
 * Levels outside 1–20 are CLAMPED, not rejected: a level-0 sidekick budgets as
 * level 1 and an epic-boon level-23 as level 20, which is the nearest thing
 * the table says. Rejecting would make the whole assessment vanish because of
 * one odd seat. Non-finite levels (NaN) are skipped — that seat has no level
 * to clamp.
 */
export function partyBudgets(partyLevels: readonly number[]): Budgets {
  const budgets: Record<Difficulty, number> = { low: 0, moderate: 0, high: 0 }
  for (const raw of partyLevels) {
    const level = clampLevel(raw)
    if (level === undefined) continue
    const row = XP_BUDGET_PER_CHARACTER[level - 1]
    for (const d of DIFFICULTIES) budgets[d] += row[d]
  }
  return budgets
}

/**
 * Rates a total against budgets. A budget is a CEILING — the rules have you
 * spend up to it — so XP exactly AT a difficulty's budget is that difficulty:
 * total === moderate budget is "moderate", one XP more is "high".
 */
export function rateXp(totalXp: number, budgets: Budgets): EncounterRating {
  if (totalXp < budgets.low * TRIVIAL_FRACTION_OF_LOW) return 'trivial'
  if (totalXp <= budgets.low) return 'low'
  if (totalXp <= budgets.moderate) return 'moderate'
  if (totalXp <= budgets.high) return 'high'
  return 'beyond-high'
}

/**
 * Prices an encounter against the party actually seated.
 *
 * Each combatant's XP is, in order: what `resolveXp` says (the loaded rules
 * entry or homebrew entity — the ref is the truth), else the table value of
 * its `cr` hint, else UNRESOLVED. A resolver returning a non-finite or
 * negative number is treated as no answer.
 */
export function assessEncounter(
  encounter: EncounterData,
  partyLevels: readonly number[],
  resolveXp?: (combatant: EncounterCombatant) => number | undefined,
): EncounterAssessment {
  let totalXp = 0
  let unresolved = 0
  for (const combatant of encounter.combatants) {
    const count = normaliseCount(combatant.count)
    const xp = combatantXp(combatant, resolveXp)
    if (xp === undefined) unresolved += count
    else totalXp += xp * count
  }

  const budgets = partyBudgets(partyLevels)
  const seated = budgets.low > 0
  return {
    totalXp,
    budgets,
    rating: seated ? rateXp(totalXp, budgets) : null,
    unresolved,
  }
}

function combatantXp(
  combatant: EncounterCombatant,
  resolveXp?: (combatant: EncounterCombatant) => number | undefined,
): number | undefined {
  const resolved = resolveXp?.(combatant)
  if (typeof resolved === 'number' && Number.isFinite(resolved) && resolved >= 0) return resolved
  const cr = parseChallengeRating(combatant.cr)
  return cr === undefined ? undefined : XP_BY_CR[cr]
}
