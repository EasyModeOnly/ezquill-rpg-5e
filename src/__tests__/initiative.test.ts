import {
  advanceTurn,
  combatantActs,
  healthOf,
  isBloodied,
  partyOrder,
  type InitiativeCombatant,
  nextTurn,
  orderCombatants,
  rewindTurn,
  stepBack,
  tickConditions,
  type TurnRecord,
  type TurnState,
  visibleConditions,
} from '../initiative'

/**
 * The same cases as api/internal/core/playstate/turn_test.go: the DM's
 * screen previews what POST …/next-turn will do, so the two must agree.
 */

const seat = (id: string, initiative?: number, tiebreak = 0): InitiativeCombatant => ({
  id,
  kind: 'seat',
  initiative,
  tiebreak,
})
const monster = (id: string, maxHp: number, damage: number, extra: Partial<InitiativeCombatant> = {}): InitiativeCombatant => ({
  id,
  kind: 'monster',
  tiebreak: 0,
  maxHp,
  damage,
  ...extra,
})

describe('orderCombatants', () => {
  it('puts the highest initiative first and the unrolled last', () => {
    const order = orderCombatants([seat('a', 5), seat('b'), seat('c', 18), seat('d', -1)])
    expect(order.map((c) => c.id)).toEqual(['c', 'a', 'd', 'b'])
  })
  it('breaks a tie by the higher tiebreak, then by id, and does not touch its input', () => {
    const input = [seat('z', 12, 10), seat('y', 12, 14), seat('x', 12, 10)]
    expect(orderCombatants(input).map((c) => c.id)).toEqual(['y', 'x', 'z'])
    expect(input.map((c) => c.id)).toEqual(['z', 'y', 'x'])
  })
})

describe('nextTurn', () => {
  it('starts round 1 at the first combatant who acts', () => {
    const s = nextTurn({ round: 0, turnIndex: 0, combatants: [monster('dead', 7, 7), seat('ana'), monster('gob', 7, 0)] })
    expect(s).toMatchObject({ round: 1, turnIndex: 1 })
  })
  it('skips a down monster and wraps into the next round', () => {
    const s = nextTurn({ round: 1, turnIndex: 1, combatants: [seat('ana'), monster('gob', 7, 0), monster('dead', 7, 7)] })
    expect(s).toMatchObject({ round: 2, turnIndex: 0 })
  })
  it('never skips a PC, who rolls death saves at 0', () => {
    expect(nextTurn({ round: 3, turnIndex: 0, combatants: [seat('ana'), seat('bea')] })).toMatchObject({ round: 3, turnIndex: 1 })
  })
  it('ticks only the conditions of the combatant whose turn ends', () => {
    const s = nextTurn({
      round: 1,
      turnIndex: 0,
      combatants: [
        monster('ogre', 59, 0, {
          conditions: [{ name: 'frightened', roundsLeft: 1 }, { name: 'prone' }, { name: 'marked', roundsLeft: 3 }],
        }),
        monster('gob', 7, 0, { conditions: [{ name: 'poisoned', roundsLeft: 1 }] }),
      ],
    })
    expect(s.combatants[0].conditions).toEqual([{ name: 'prone' }, { name: 'marked', roundsLeft: 2 }])
    expect(s.combatants[1].conditions).toEqual([{ name: 'poisoned', roundsLeft: 1 }])
    expect(s.turnIndex).toBe(1)
  })
  it('moves by one when nobody acts, and leaves an empty fight alone', () => {
    expect(nextTurn({ round: 2, turnIndex: 1, combatants: [monster('a', 5, 5), monster('b', 5, 5)] })).toMatchObject({
      round: 3,
      turnIndex: 0,
    })
    const empty = { round: 4, turnIndex: 0, combatants: [] }
    expect(nextTurn(empty)).toBe(empty)
  })
})

describe('conditions', () => {
  it('counts down and drops at 0; no duration stays', () => {
    expect(tickConditions([{ name: 'a', roundsLeft: 2 }, { name: 'b', roundsLeft: 1 }, { name: 'c' }])).toEqual([
      { name: 'a', roundsLeft: 1 },
      { name: 'c' },
    ])
  })
  it('shows the party everything the DM did not hide', () => {
    expect(
      visibleConditions([{ name: 'a' }, { name: 'b', visibleToParty: false }, { name: 'c', visibleToParty: true }]).map((c) => c.name)
    ).toEqual(['a', 'c'])
    expect(visibleConditions(undefined)).toEqual([])
  })
})

describe('healthOf and combatantActs', () => {
  it('is down at 0, bloodied at half or below, healthy otherwise', () => {
    expect(healthOf(7311, 7311)).toBe('down')
    expect(healthOf(7311, 3656)).toBe('bloodied')
    expect(healthOf(7311, 3655)).toBe('healthy')
    expect(healthOf(undefined, 50)).toBe('healthy')
  })
  it('bloodied is current ≤ floor(max/2), the same cases as the API', () => {
    const cases: [number, number, 'healthy' | 'bloodied' | 'down'][] = [
      [7, 3, 'healthy'], [7, 4, 'bloodied'], [8, 3, 'healthy'], [8, 4, 'bloodied'],
      [1, 0, 'healthy'], [1, 1, 'down'], [2, 1, 'bloodied'], [7, 7, 'down'], [7, 9, 'down'], [0, 50, 'healthy'],
    ]
    for (const [max, damage, want] of cases) {
      expect(healthOf(max, damage)).toBe(want)
      expect(isBloodied(max, damage)).toBe(want === 'bloodied')
    }
  })
  it('leaves a combatant hidden from the party out of their order', () => {
    expect(partyOrder([seat('a'), { ...monster('m', 5, 0), hiddenFromParty: true }, seat('b')]).map((c) => c.id)).toEqual(['a', 'b'])
  })
  it('reads a PC with no known maximum as down only when unconscious or dead', () => {
    expect(healthOf(undefined, 0, { unconscious: true })).toBe('down')
    expect(healthOf(30, 0, { unconscious: true })).toBe('healthy')
    expect(healthOf(30, 0, { dead: true })).toBe('down')
  })
  it('a down monster does not act; a PC always does', () => {
    expect(combatantActs(monster('m', 4, 4))).toBe(false)
    expect(combatantActs(monster('m', 0, 9))).toBe(true)
    expect(combatantActs({ ...seat('a'), maxHp: 4, damage: 4 })).toBe(true)
  })
})

describe('a PC condition clock (T:1036)', () => {
  it('ticks like a monster duration and reports the clocks that ran out', () => {
    const ana: InitiativeCombatant = { ...seat('ana'), conditionRounds: { frightened: 1, poisoned: 3 } }
    const out = advanceTurn({ round: 2, turnIndex: 0, combatants: [ana, monster('gob', 7, 0)] })!
    expect(out.state.combatants[0].conditionRounds).toEqual({ poisoned: 2 })
    expect(out.record).toMatchObject({
      fromId: 'ana',
      toId: 'gob',
      fromRound: 2,
      toRound: 2,
      expired: ['frightened'],
      ticked: [{ name: 'poisoned', roundsLeft: 3 }],
    })
    expect(advanceTurn({ round: 1, turnIndex: 0, combatants: [] })).toBeNull()
  })
})

describe('rewindTurn (T:1040): the same cases as turn_test.go', () => {
  it('is the exact inverse of three advances', () => {
    const before: TurnState<InitiativeCombatant> = {
      round: 3,
      turnIndex: 2,
      combatants: [
        { ...seat('ana'), conditionRounds: { frightened: 1, poisoned: 3 } },
        monster('dead', 7, 7),
        monster('ogre', 59, 0, {
          conditions: [
            { name: 'frightened', roundsLeft: 1 },
            { name: 'prone' },
            { name: 'stunned', roundsLeft: 1 },
            { name: 'marked', roundsLeft: 3 },
          ],
        }),
      ],
    }
    let s = before
    const records: TurnRecord[] = []
    for (let i = 0; i < 3; i++) {
      const out = advanceTurn(s)!
      s = out.state
      records.push(out.record)
    }
    expect(s).toMatchObject({ round: 5, turnIndex: 0 })
    for (const r of records.reverse()) {
      const back = rewindTurn(s, r)
      expect(back).not.toBeNull()
      s = back!
    }
    expect(s).toEqual(before)
  })

  it('undoes the start of round 1 back to rolling initiative', () => {
    const out = advanceTurn({ round: 0, turnIndex: 0, combatants: [monster('dead', 7, 7), seat('bea')] })!
    expect(rewindTurn(out.state, out.record)).toMatchObject({ round: 0, turnIndex: 0 })
  })

  it('refuses a fight that moved on, and follows a combatant by id', () => {
    const start = { round: 1, turnIndex: 0, combatants: [seat('ana'), monster('gob', 7, 0, { conditions: [{ name: 'prone', roundsLeft: 1 }] })] }
    const { state, record } = advanceTurn(start)!
    expect(rewindTurn(nextTurn(state), record)).toBeNull()
    const inserted = { ...state, turnIndex: 2, combatants: [monster('new', 9, 0), ...state.combatants] }
    expect(rewindTurn(inserted, record)).toMatchObject({ round: 1, turnIndex: 1 })
    const gone = advanceTurn({ round: 1, turnIndex: 0, combatants: [seat('ana'), seat('bea')] })!
    expect(rewindTurn({ ...gone.state, turnIndex: 0, combatants: gone.state.combatants.slice(1) }, gone.record)).toBeNull()
  })

  it('steps the pointer back alone when there is nothing to undo', () => {
    const three = [seat('a'), seat('b'), seat('c')]
    expect(stepBack({ round: 2, turnIndex: 1, combatants: three })).toMatchObject({ round: 2, turnIndex: 0 })
    expect(stepBack({ round: 2, turnIndex: 0, combatants: three })).toMatchObject({ round: 1, turnIndex: 2 })
    expect(stepBack({ round: 1, turnIndex: 0, combatants: three })).toMatchObject({ round: 1, turnIndex: 0 })
    expect(stepBack({ round: 0, turnIndex: 0, combatants: three })).toMatchObject({ round: 0, turnIndex: 0 })
  })
})
