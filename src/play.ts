/**
 * What happens at the table, as changes to a sheet's `play` (epic E:77,
 * T:965): damage, healing and temporary hit points. Pure, so the sheet page
 * and (from E:79) live play apply the same rules.
 *
 * The sheet stores DAMAGE TAKEN, never current hit points (see `./sheet`), so
 * each of these takes the derived maximum and returns a new `play`.
 *
 * SRD 5.2, "Hit Points": damage is taken from Temporary Hit Points first, and
 * "Hit Points can't go below 0"; healing "can't exceed your Hit Point
 * maximum"; Temporary Hit Points "aren't cumulative": gaining more, you choose
 * which to keep, which here means the number entered replaces the old one.
 */

import { CONDITIONS, type Condition, MAX_EXHAUSTION } from './character-tables'
import { MAX_SHEET_NOTES, type SheetPlay } from './sheet'

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

export function takeDamage(play: SheetPlay, amount: number, maxHitPoints: number): SheetPlay {
  const n = whole(amount)
  const absorbed = Math.min(play.tempHitPoints, n)
  return {
    ...play,
    tempHitPoints: play.tempHitPoints - absorbed,
    damage: Math.min(Math.max(0, maxHitPoints), play.damage + n - absorbed),
  }
}

export function heal(play: SheetPlay, amount: number): SheetPlay {
  return { ...play, damage: Math.max(0, play.damage - whole(amount)) }
}

export function setTemporaryHitPoints(play: SheetPlay, amount: number): SheetPlay {
  return { ...play, tempHitPoints: whole(amount) }
}

/**
 * The stored sheet with a new `play`, keeping every other key AS STORED.
 * `campaign_seats.sheet` ASSIGNS, and `readSheet` drops what it does not know,
 * so writing back a `readSheet` result would silently delete anything a newer
 * client put there. Only `play` is this write's business.
 */
export function withPlay(stored: unknown, play: SheetPlay): Record<string, unknown> {
  const base = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? stored : {}
  return { ...(base as Record<string, unknown>), play }
}

/**
 * Spend one spell slot of `level` (1-based), never more than the sheet has.
 * SRD 5.2, "Spell Slots": casting a spell expends a slot of its level or
 * higher; which slot is spent is the player's call, so this takes the level.
 */
export function spendSlot(play: SheetPlay, level: number, available: number): SheetPlay {
  const i = Math.floor(level) - 1
  if (i < 0) return play
  const slots = [...play.slotsExpended]
  while (slots.length <= i) slots.push(0)
  slots[i] = Math.min(Math.max(0, available), (slots[i] ?? 0) + 1)
  return { ...play, slotsExpended: slots }
}

/** Get one spent slot of `level` back, as a rest or a feature would. */
export function restoreSlot(play: SheetPlay, level: number): SheetPlay {
  const i = Math.floor(level) - 1
  if (i < 0 || !(play.slotsExpended[i] > 0)) return play
  const slots = [...play.slotsExpended]
  slots[i] -= 1
  return { ...play, slotsExpended: slots }
}

/** Put a condition on, or take it off (T:1032). Kept in `CONDITIONS` order. */
export function toggleCondition(play: SheetPlay, condition: Condition): SheetPlay {
  const on = play.conditions.includes(condition)
  return {
    ...play,
    conditions: CONDITIONS.filter((c) => (c === condition ? !on : play.conditions.includes(c))),
  }
}

/** Set the exhaustion level, held to 0 to `MAX_EXHAUSTION`. */
export function setExhaustion(play: SheetPlay, level: number): SheetPlay {
  const n = Number.isFinite(level) ? Math.floor(level) : 0
  return { ...play, exhaustion: Math.min(MAX_EXHAUSTION, Math.max(0, n)) }
}

/** Replace the notes, cut to `MAX_SHEET_NOTES`. */
export function setNotes(play: SheetPlay, notes: string): SheetPlay {
  return { ...play, notes: notes.slice(0, MAX_SHEET_NOTES) }
}


/**
 * Set how many Hit Point Dice are spent, held to 0 to `total` (T:984). SRD
 * 5.2, "Short Rest": you spend Hit Point Dice to heal; a Long Rest regains
 * them. Which die is rolled is the player's; the sheet counts only how many.
 */
export function setHitDiceSpent(play: SheetPlay, spent: number, total: number): SheetPlay {
  const n = Number.isFinite(spent) ? Math.floor(spent) : 0
  return { ...play, hitDiceSpent: Math.min(Math.max(0, Math.floor(total)), Math.max(0, n)) }
}

/** Set how many Pact Magic slots are spent, held to 0 to `available` (T:984). */
export function setPactSlotsExpended(play: SheetPlay, spent: number, available: number): SheetPlay {
  const n = Number.isFinite(spent) ? Math.floor(spent) : 0
  return { ...play, pactSlotsExpended: Math.min(Math.max(0, Math.floor(available)), Math.max(0, n)) }
}
