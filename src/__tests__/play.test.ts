import {
  heal,
  restoreSlot,
  setExhaustion,
  setHitDiceSpent,
  setPactSlotsExpended,
  setNotes,
  setTemporaryHitPoints,
  spendSlot,
  takeDamage,
  toggleCondition,
  withPlay,
} from '../play'
import { emptySheet, MAX_SHEET_NOTES, readSheet } from '../sheet'

/** SRD 5.2 "Hit Points": temp first, never below 0, never above the maximum, temp not cumulative. */

const play = (over: Partial<ReturnType<typeof emptySheet>['play']> = {}) => ({ ...emptySheet().play, ...over })

describe('takeDamage', () => {
  it('records damage taken, not current hit points', () => {
    expect(takeDamage(play({ damage: 3 }), 5, 27)).toMatchObject({ damage: 8 })
  })
  it('takes temporary hit points first', () => {
    expect(takeDamage(play({ tempHitPoints: 4 }), 6, 27)).toMatchObject({ tempHitPoints: 0, damage: 2 })
    expect(takeDamage(play({ tempHitPoints: 4 }), 3, 27)).toMatchObject({ tempHitPoints: 1, damage: 0 })
  })
  it('stops at 0 hit points, so a heal afterwards counts from 0', () => {
    const down = takeDamage(play({ damage: 20 }), 30, 27)
    expect(down.damage).toBe(27)
    expect(heal(down, 5).damage).toBe(22)
  })
  it('ignores a negative or fractional amount rather than healing', () => {
    expect(takeDamage(play({ damage: 3 }), -5, 27).damage).toBe(3)
    expect(takeDamage(play(), 2.7, 27).damage).toBe(2)
  })
})

describe('heal and temporary hit points', () => {
  it('healing cannot pass the maximum', () => {
    expect(heal(play({ damage: 3 }), 10).damage).toBe(0)
  })
  it('temporary hit points replace, never stack', () => {
    expect(setTemporaryHitPoints(play({ tempHitPoints: 5 }), 3).tempHitPoints).toBe(3)
  })
})

describe('withPlay', () => {
  it('replaces play and keeps every other stored key, even one readSheet does not know', () => {
    const stored = { classes: [{ x: 1 }], fromANewerClient: true, play: { damage: 1 } }
    expect(withPlay(stored, play({ damage: 4 }))).toEqual({
      classes: [{ x: 1 }],
      fromANewerClient: true,
      play: play({ damage: 4 }),
    })
  })
  it('a new seat’s {} or anything malformed becomes just the play', () => {
    expect(withPlay({}, play())).toEqual({ play: play() })
    expect(withPlay(null, play())).toEqual({ play: play() })
  })
})

describe('spell slots', () => {
  const play = { ...emptySheet().play, slotsExpended: [1] }

  it('spends a slot of the level asked, never past what there is', () => {
    expect(spendSlot(play, 1, 3).slotsExpended).toEqual([2])
    expect(spendSlot(play, 2, 2).slotsExpended).toEqual([1, 1])
    expect(spendSlot({ ...play, slotsExpended: [3] }, 1, 3).slotsExpended).toEqual([3])
    expect(spendSlot(play, 0, 3)).toBe(play)
  })

  it('restores one, and nothing when none is spent', () => {
    expect(restoreSlot(play, 1).slotsExpended).toEqual([0])
    expect(restoreSlot(play, 2)).toBe(play)
    expect(play.slotsExpended).toEqual([1])
  })
})

describe('conditions, exhaustion and notes (T:1032)', () => {
  const play = emptySheet().play

  it('puts a condition on and takes it off, keeping the SRD order', () => {
    const on = toggleCondition(toggleCondition(play, 'prone'), 'blinded')
    expect(on.conditions).toEqual(['blinded', 'prone'])
    expect(toggleCondition(on, 'blinded').conditions).toEqual(['prone'])
  })

  it('holds exhaustion to 0 through 6', () => {
    expect(setExhaustion(play, 3).exhaustion).toBe(3)
    expect(setExhaustion(play, 9).exhaustion).toBe(6)
    expect(setExhaustion(play, -1).exhaustion).toBe(0)
    expect(setExhaustion(play, 2.7).exhaustion).toBe(2)
  })

  it('cuts notes at the limit rather than refusing them', () => {
    expect(setNotes(play, 'Owes Tamsin a story').notes).toBe('Owes Tamsin a story')
    expect(setNotes(play, 'x'.repeat(MAX_SHEET_NOTES + 5)).notes).toHaveLength(MAX_SHEET_NOTES)
  })

  it('reads a sheet from before them as none, and drops what is not an SRD condition', () => {
    const old = readSheet({ play: { damage: 3 } })
    expect(old.play).toMatchObject({ damage: 3, conditions: [], exhaustion: 0, notes: '' })
    const odd = readSheet({ play: { conditions: ['prone', 'cursed', 'exhaustion', 'poisoned'], exhaustion: 12, notes: 7 } })
    expect(odd.play.conditions).toEqual(['poisoned', 'prone'])
    expect(odd.play.exhaustion).toBe(6)
    expect(odd.play.notes).toBe('')
  })

  it('round-trips through the stored sheet', () => {
    const next = setNotes(setExhaustion(toggleCondition(play, 'charmed'), 2), 'Rhea knows')
    expect(readSheet(withPlay({ play: {} }, next)).play).toMatchObject({
      conditions: ['charmed'],
      exhaustion: 2,
      notes: 'Rhea knows',
    })
  })
})


describe('hit dice and pact slots (T:984)', () => {
  it('counts spent hit dice, never below 0 or above the total', () => {
    expect(setHitDiceSpent(play(), 2, 3).hitDiceSpent).toBe(2)
    expect(setHitDiceSpent(play(), 5, 3).hitDiceSpent).toBe(3)
    expect(setHitDiceSpent(play({ hitDiceSpent: 1 }), -1, 3).hitDiceSpent).toBe(0)
    expect(setHitDiceSpent(play(), Number.NaN, 3).hitDiceSpent).toBe(0)
  })

  it('counts spent pact slots the same way', () => {
    expect(setPactSlotsExpended(play(), 1, 2).pactSlotsExpended).toBe(1)
    expect(setPactSlotsExpended(play(), 4, 2).pactSlotsExpended).toBe(2)
    expect(setPactSlotsExpended(play({ pactSlotsExpended: 1 }), -3, 2).pactSlotsExpended).toBe(0)
  })
})
