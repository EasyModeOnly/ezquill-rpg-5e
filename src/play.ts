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
 *
 * Death Saving Throws (T:1170) follow SRD 5.2, "Dropping to 0 Hit Points",
 * from the System Reference Document 5.2 by Wizards of the Coast LLC, under
 * CC-BY-4.0 (see NOTICE). Damage and healing apply them here rather than in a
 * second call a caller could forget, so the table and the sheet page agree.
 */

import { CONDITIONS, type Condition, MAX_EXHAUSTION } from './character-tables'
import { DEATH_SAVES_TO_END, type DeathSaves, MAX_SHEET_NOTES, type SheetPlay } from './sheet'

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

const NO_DEATH_SAVES: DeathSaves = { successes: 0, failures: 0 }
/**
 * Stable, as stored. The SRD resets both counts on becoming Stable, but a
 * Stable creature is still at 0 Hit Points, and 0/0 there reads as dying. So
 * Stable is kept as three successes and no failures: the failures are cleared,
 * and the full success pips are the mark that it stopped rolling.
 */
const STABLE: DeathSaves = { successes: DEATH_SAVES_TO_END, failures: 0 }
const DEAD: DeathSaves = { successes: 0, failures: DEATH_SAVES_TO_END }

/** Where a character stands, for pips and for whether it rolls this turn. */
export type DeathState = 'up' | 'dying' | 'stable' | 'dead'

/**
 * - `dead`: three failures. Terminal until `clearDeathSaves`, whatever the
 *   Hit Points say, because coming back takes a spell, not a heal.
 * - `stable`: at 0 Hit Points with three successes; makes no Death Saving
 *   Throws.
 * - `dying`: at 0 Hit Points otherwise; rolls at the start of each turn.
 * - `up`: above 0 Hit Points (or a sheet with no maximum yet).
 */
export function deathState(play: SheetPlay, maxHitPoints: number): DeathState {
  if (play.deathSaves.failures >= DEATH_SAVES_TO_END) return 'dead'
  const max = Math.max(0, Math.floor(maxHitPoints))
  if (max === 0 || play.damage < max) return 'up'
  return play.deathSaves.successes >= DEATH_SAVES_TO_END ? 'stable' : 'dying'
}

/**
 * Take damage, temporary hit points first. At or to 0 Hit Points it also
 * applies the SRD's death rules, counting only damage that got past the
 * temporary hit points (they are the buffer the SRD says they are):
 *
 * - "Instant Death": damage that reduces you to 0 with a remainder equal to
 *   or above your Hit Point maximum kills outright.
 * - "Damage at 0 Hit Points": one Death Saving Throw failure, two from a
 *   Critical Hit, and death if the damage equals or exceeds the maximum. A
 *   Stable creature stops being Stable, so it starts again from no successes.
 * - A dead character's saves do not move.
 */
export function takeDamage(
  play: SheetPlay,
  amount: number,
  maxHitPoints: number,
  options: { critical?: boolean } = {}
): SheetPlay {
  const n = whole(amount)
  const max = Math.max(0, Math.floor(maxHitPoints))
  const absorbed = Math.min(play.tempHitPoints, n)
  const toHitPoints = n - absorbed
  const next: SheetPlay = {
    ...play,
    tempHitPoints: play.tempHitPoints - absorbed,
    damage: Math.min(max, play.damage + toHitPoints),
  }
  const state = deathState(play, max)
  if (toHitPoints === 0 || max === 0 || state === 'dead') return next
  if (state === 'up') {
    const remainder = toHitPoints - (max - play.damage)
    return remainder >= max ? { ...next, deathSaves: DEAD } : next
  }
  if (toHitPoints >= max) return { ...next, deathSaves: DEAD }
  const from = state === 'stable' ? NO_DEATH_SAVES : play.deathSaves
  return {
    ...next,
    deathSaves: {
      successes: from.successes,
      failures: Math.min(DEATH_SAVES_TO_END, from.failures + (options.critical ? 2 : 1)),
    },
  }
}

/**
 * Regain hit points, never past the maximum. Regaining any clears both Death
 * Saving Throw counts. A dead character is left as it is: a heal does not
 * raise the dead, so `clearDeathSaves` (the spell that does) comes first.
 */
export function heal(play: SheetPlay, amount: number): SheetPlay {
  const n = whole(amount)
  if (n === 0 || play.deathSaves.failures >= DEATH_SAVES_TO_END) return play
  return { ...play, damage: Math.max(0, play.damage - n), deathSaves: NO_DEATH_SAVES }
}

/**
 * Record a Death Saving Throw: `d20` is the die as rolled, 1 to 20 (the SRD
 * gives the save no modifier). Only a `dying` character rolls; a roll outside
 * 1 to 20, or a character in any other state, returns `play` unchanged.
 *
 * - 20: regain 1 Hit Point, which clears both counts.
 * - 1: two failures.
 * - 10 or higher: a success; the third is Stable.
 * - under 10: a failure; the third is death.
 */
export function rollDeathSave(play: SheetPlay, d20: number, maxHitPoints: number): SheetPlay {
  if (!Number.isInteger(d20) || d20 < 1 || d20 > 20) return play
  if (deathState(play, maxHitPoints) !== 'dying') return play
  const roll = d20
  if (roll === 20) {
    const max = Math.floor(maxHitPoints)
    return { ...play, damage: max - 1, deathSaves: NO_DEATH_SAVES }
  }
  const { successes, failures } = play.deathSaves
  if (roll >= 10) {
    return { ...play, deathSaves: successes + 1 >= DEATH_SAVES_TO_END ? STABLE : { successes: successes + 1, failures } }
  }
  const lost = roll === 1 ? 2 : 1
  return { ...play, deathSaves: { successes, failures: Math.min(DEATH_SAVES_TO_END, failures + lost) } }
}

/**
 * Become Stable (a successful DC 10 Wisdom (Medicine) check, or Spare the
 * Dying): failures cleared, and no more Death Saving Throws. Only a `dying`
 * character can; anything else returns `play` unchanged.
 */
export function stabilize(play: SheetPlay, maxHitPoints: number): SheetPlay {
  return deathState(play, maxHitPoints) === 'dying' ? { ...play, deathSaves: STABLE } : play
}

/**
 * Both counts back to 0: the GM's override, and the first half of bringing a
 * dead character back (a heal follows, since the spell restores hit points).
 */
export function clearDeathSaves(play: SheetPlay): SheetPlay {
  return { ...play, deathSaves: NO_DEATH_SAVES }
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
