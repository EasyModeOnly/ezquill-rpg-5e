/**
 * Editing a sheet's CHOICES (epic E:77, T:965; D:50 §3, "Edit changes
 * choices, never numbers"): base scores and increases, proficiencies,
 * feats, equipment, coins, spells and bonuses. There is no field for AC, a
 * modifier or a save; those stay the derive module's.
 *
 * Pure. The sheet page's Edit keeps a `Sheet` in state, shows
 * `editProblems` until it is clean, and writes `editedFields` over the
 * stored sheet, so `play` (damage, slots) and any key a newer client wrote
 * are left exactly as stored.
 */

import { ABILITIES } from './character-tables'
import type { Sheet } from './sheet'

/** The highest score anything can reach (an Epic Boon's 30). */
export const MAX_SCORE = 30

export function editProblems(sheet: Sheet): string[] {
  const out: string[] = []
  for (const a of ABILITIES) {
    const v = sheet.baseScores[a]
    if (!Number.isInteger(v) || v < 1 || v > MAX_SCORE) {
      out.push('Base scores are whole numbers from 1 to 30.')
      break
    }
  }
  if (sheet.adjustments.some((a) => !a.note.trim())) {
    out.push('Every bonus says where it comes from: give it a note.')
  }
  if (sheet.adjustments.some((a) => !Number.isInteger(a.value) || a.value === 0)) {
    out.push('A bonus is a whole number other than 0.')
  }
  if (sheet.abilityIncreases.some((i) => !Number.isInteger(i.amount) || i.amount === 0)) {
    out.push('An increase is a whole number other than 0.')
  }
  if (sheet.equipment.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1)) {
    out.push('Carry at least one of each item, or remove it.')
  }
  if (Object.values(sheet.coins).some((c) => !Number.isInteger(c) || c < 0)) {
    out.push('Coins are whole numbers, 0 or more.')
  }
  if (sheet.skillExpertise.some((s) => !sheet.skillProficiencies.includes(s))) {
    out.push('Expertise needs proficiency in the same skill.')
  }
  return out
}

/** The keys Edit changes. Everything else on the stored sheet is not Edit's to write. */
export const EDITED_KEYS = [
  'baseScores',
  'abilityIncreases',
  'skillProficiencies',
  'skillExpertise',
  'extraSaveProficiencies',
  'feats',
  'toolProficiencies',
  'languages',
  'equipment',
  'otherGear',
  'coins',
  'spells',
  'adjustments',
] as const satisfies readonly (keyof Sheet)[]

/**
 * The stored sheet with Edit's keys replaced, and every other key kept as
 * stored (`play`, classes, anything unknown): the column assigns, so a write
 * of the whole `readSheet` result would drop what this client does not know.
 */
export function withEdits(stored: unknown, edited: Sheet): Record<string, unknown> {
  const base = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {}
  const out: Record<string, unknown> = { ...base }
  for (const k of EDITED_KEYS) out[k] = edited[k]
  return out
}
