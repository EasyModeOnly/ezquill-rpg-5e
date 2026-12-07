import {
  clearDeathSaves,
  deathState,
  heal,
  rollDeathSave,
  stabilize,
  takeDamage,
  withPlay,
} from '../play'
import { emptySheet, readSheet, type SheetPlay } from '../sheet'

/**
 * SRD 5.2, "Dropping to 0 Hit Points" (T:1170): Death Saving Throws, Damage at
 * 0 Hit Points, Instant Death, Stabilizing. One block per rule.
 */

const MAX = 20
const play = (over: Partial<SheetPlay> = {}): SheetPlay => ({ ...emptySheet().play, ...over })
const saves = (successes: number, failures: number) => ({ successes, failures })
const down = (s = 0, f = 0) => play({ damage: MAX, deathSaves: saves(s, f) })

describe('stored death saves', () => {
  it('a new sheet starts at 0/0', () => {
    expect(emptySheet().play.deathSaves).toEqual(saves(0, 0))
  })
  it('a sheet stored before T:1170 reads as 0/0', () => {
    expect(readSheet({ play: { damage: 3 } }).play.deathSaves).toEqual(saves(0, 0))
    expect(readSheet({}).play.deathSaves).toEqual(saves(0, 0))
  })
  it('holds each count to whole numbers 0 to 3, and drops junk', () => {
    expect(readSheet({ play: { deathSaves: { successes: 7, failures: 1.9 } } }).play.deathSaves).toEqual(saves(3, 1))
    expect(readSheet({ play: { deathSaves: { successes: -1, failures: 'two' } } }).play.deathSaves).toEqual(saves(0, 0))
    expect(readSheet({ play: { deathSaves: [1, 2] } }).play.deathSaves).toEqual(saves(0, 0))
  })
  it('round-trips through the stored sheet', () => {
    const next = rollDeathSave(down(), 4, MAX)
    expect(readSheet(withPlay({ play: {} }, next)).play.deathSaves).toEqual(saves(0, 1))
  })
})

describe('deathState', () => {
  it('above 0 hit points is up, whatever the counts', () => {
    expect(deathState(play({ damage: 19 }), MAX)).toBe('up')
  })
  it('at 0 hit points is dying, and stable with three successes', () => {
    expect(deathState(down(2, 2), MAX)).toBe('dying')
    expect(deathState(down(3, 0), MAX)).toBe('stable')
  })
  it('three failures is dead, even if hit points came back some other way', () => {
    expect(deathState(down(0, 3), MAX)).toBe('dead')
    expect(deathState(play({ damage: 0, deathSaves: saves(0, 3) }), MAX)).toBe('dead')
  })
  it('a sheet with no maximum yet is never at 0', () => {
    expect(deathState(play(), 0)).toBe('up')
  })
})

describe('rollDeathSave', () => {
  it('10 or higher is a success; under 10 is a failure', () => {
    expect(rollDeathSave(down(), 10, MAX).deathSaves).toEqual(saves(1, 0))
    expect(rollDeathSave(down(), 9, MAX).deathSaves).toEqual(saves(0, 1))
    expect(rollDeathSave(down(1, 1), 15, MAX).deathSaves).toEqual(saves(2, 1))
  })
  it('a natural 1 is two failures', () => {
    expect(rollDeathSave(down(), 1, MAX).deathSaves).toEqual(saves(0, 2))
    expect(rollDeathSave(down(0, 2), 1, MAX).deathSaves).toEqual(saves(0, 3))
  })
  it('a natural 20 regains 1 hit point and clears both counts', () => {
    const up = rollDeathSave(down(2, 2), 20, MAX)
    expect(up.damage).toBe(MAX - 1)
    expect(up.deathSaves).toEqual(saves(0, 0))
    expect(deathState(up, MAX)).toBe('up')
  })
  it('the third success is Stable: failures cleared, no more rolls', () => {
    const stable = rollDeathSave(down(2, 2), 12, MAX)
    expect(stable.deathSaves).toEqual(saves(3, 0))
    expect(deathState(stable, MAX)).toBe('stable')
    expect(rollDeathSave(stable, 3, MAX)).toBe(stable)
  })
  it('the third failure is death, and it stays until cleared', () => {
    const dead = rollDeathSave(down(2, 2), 5, MAX)
    expect(deathState(dead, MAX)).toBe('dead')
    expect(rollDeathSave(dead, 20, MAX)).toBe(dead)
  })
  it('only the dying roll; a roll outside 1 to 20 is ignored', () => {
    const fine = play({ damage: 5 })
    expect(rollDeathSave(fine, 3, MAX)).toBe(fine)
    expect(rollDeathSave(down(), 0, MAX)).toEqual(down())
    expect(rollDeathSave(down(), 21, MAX)).toEqual(down())
    expect(rollDeathSave(down(), 12.5, MAX)).toEqual(down())
  })
})

describe('damage at 0 hit points', () => {
  it('is one failure, or two from a critical hit', () => {
    expect(takeDamage(down(1, 0), 3, MAX).deathSaves).toEqual(saves(1, 1))
    expect(takeDamage(down(1, 0), 3, MAX, { critical: true }).deathSaves).toEqual(saves(1, 2))
    expect(takeDamage(down(0, 2), 3, MAX).deathSaves).toEqual(saves(0, 3))
  })
  it('kills outright when it equals or exceeds the hit point maximum', () => {
    expect(takeDamage(down(2, 0), MAX, MAX).deathSaves).toEqual(saves(0, 3))
    expect(takeDamage(down(2, 0), MAX - 1, MAX).deathSaves).toEqual(saves(2, 1))
  })
  it('ends Stable: the creature starts rolling again from no successes', () => {
    const hit = takeDamage(down(3, 0), 2, MAX)
    expect(hit.deathSaves).toEqual(saves(0, 1))
    expect(deathState(hit, MAX)).toBe('dying')
  })
  it('counts only what gets past temporary hit points', () => {
    expect(takeDamage(down(1, 1), 0, MAX).deathSaves).toEqual(saves(1, 1))
    const buffered = play({ damage: MAX, tempHitPoints: 5, deathSaves: saves(1, 1) })
    expect(takeDamage(buffered, 4, MAX).deathSaves).toEqual(saves(1, 1))
    expect(takeDamage(buffered, 6, MAX).deathSaves).toEqual(saves(1, 2))
  })
  it('does nothing to the dead', () => {
    expect(takeDamage(down(0, 3), 5, MAX, { critical: true }).deathSaves).toEqual(saves(0, 3))
  })
})

describe('instant death', () => {
  it('dropping to 0 with a remainder equal to the maximum kills', () => {
    // 5 hit points left: 25 damage leaves 20 over, which is the maximum.
    expect(takeDamage(play({ damage: 15 }), 25, MAX).deathSaves).toEqual(saves(0, 3))
  })
  it('a smaller remainder only drops to 0, with no saves yet', () => {
    const dropped = takeDamage(play({ damage: 15 }), 24, MAX)
    expect(dropped.damage).toBe(MAX)
    expect(dropped.deathSaves).toEqual(saves(0, 0))
    expect(deathState(dropped, MAX)).toBe('dying')
  })
  it('temporary hit points soak first', () => {
    expect(takeDamage(play({ damage: 15, tempHitPoints: 3 }), 27, MAX).deathSaves).toEqual(saves(0, 0))
    expect(takeDamage(play({ damage: 15, tempHitPoints: 3 }), 28, MAX).deathSaves).toEqual(saves(0, 3))
  })
  it('a sheet with no maximum yet never dies of it', () => {
    expect(takeDamage(play(), 10, 0).deathSaves).toEqual(saves(0, 0))
  })
})

describe('healing and stabilising', () => {
  it('any healing clears both counts', () => {
    const healed = heal(down(2, 2), 1)
    expect(healed.damage).toBe(MAX - 1)
    expect(healed.deathSaves).toEqual(saves(0, 0))
    expect(heal(down(3, 0), 4).deathSaves).toEqual(saves(0, 0))
  })
  it('healing nothing changes nothing', () => {
    const d = down(1, 1)
    expect(heal(d, 0)).toBe(d)
  })
  it('does not raise the dead: clear first, then heal', () => {
    const dead = down(0, 3)
    expect(heal(dead, 10)).toBe(dead)
    const raised = heal(clearDeathSaves(dead), 1)
    expect(raised.deathSaves).toEqual(saves(0, 0))
    expect(raised.damage).toBe(MAX - 1)
  })
  it('stabilising clears the failures and stops the rolls', () => {
    const stable = stabilize(down(1, 2), MAX)
    expect(stable.deathSaves).toEqual(saves(3, 0))
    expect(deathState(stable, MAX)).toBe('stable')
  })
  it('only the dying can be stabilised', () => {
    const fine = play({ damage: 3 })
    expect(stabilize(fine, MAX)).toBe(fine)
    const dead = down(0, 3)
    expect(stabilize(dead, MAX)).toBe(dead)
  })
})
