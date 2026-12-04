import {
  assessEncounter,
  CHALLENGE_RATINGS,
  type EncounterCombatant,
  type EncounterData,
  isEncounterData,
  normaliseEncounter,
  parseChallengeRating,
  partyBudgets,
  rateXp,
  withEncounter,
  XP_BUDGET_PER_CHARACTER,
  XP_BY_CR,
  xpForChallengeRating,
} from '../encounter'

const goblin = (count: number, cr?: EncounterCombatant['cr']): EncounterCombatant => ({
  ref: { source: 'rules', id: 'goblin-warrior' },
  count,
  name: 'Goblin Warrior',
  ...(cr ? { cr } : {}),
})

describe('challenge rating', () => {
  it.each([
    ['1/4', '1/4'],
    ['0.25', '1/4'],
    [0.25, '1/4'],
    [0.125, '1/8'],
    ['1/8', '1/8'],
    [' 1 / 2 ', '1/2'],
    ['2/4', '1/2'],
    [0.5, '1/2'],
    [0, '0'],
    ['0', '0'],
    ['30', '30'],
    [17, '17'],
    [' 5 ', '5'],
    ['5.0', '5'],
  ])('parses %p as %p', (input, expected) => {
    expect(parseChallengeRating(input)).toBe(expected)
  })

  it.each([
    [-1], [31], ['31'], [1.5], ['1/3'], ['1/0'], [''], ['abc'], ['0x2'], ['1e1'],
    [NaN], [Infinity], [null], [undefined], [{}], [['1']],
  ])('rejects %p', (input) => {
    expect(parseChallengeRating(input)).toBeUndefined()
  })

  it('has a row for every challenge rating, increasing', () => {
    const xps = CHALLENGE_RATINGS.map((cr) => XP_BY_CR[cr])
    expect(xps).toHaveLength(34)
    for (let i = 1; i < xps.length; i++) expect(xps[i]).toBeGreaterThan(xps[i - 1])
  })

  it('prices the table edges', () => {
    expect(xpForChallengeRating('0')).toBe(10)
    expect(xpForChallengeRating('1/8')).toBe(25)
    expect(xpForChallengeRating('1/4')).toBe(50)
    expect(xpForChallengeRating('1/2')).toBe(100)
    expect(xpForChallengeRating('1')).toBe(200)
    expect(xpForChallengeRating('20')).toBe(25000)
    expect(xpForChallengeRating('30')).toBe(155000)
  })
})

describe('budgets', () => {
  it('has twenty levels, each low < moderate < high', () => {
    expect(XP_BUDGET_PER_CHARACTER).toHaveLength(20)
    for (const row of XP_BUDGET_PER_CHARACTER) {
      expect(row.low).toBeLessThan(row.moderate)
      expect(row.moderate).toBeLessThan(row.high)
    }
  })

  it('sums the per-character value across a mixed-level party', () => {
    // 1 + 3 + 5 + 5
    expect(partyBudgets([1, 3, 5, 5])).toEqual({
      low: 50 + 150 + 500 + 500,
      moderate: 75 + 225 + 750 + 750,
      high: 100 + 400 + 1100 + 1100,
    })
  })

  it('clamps levels outside 1–20 and floors fractions', () => {
    expect(partyBudgets([0])).toEqual(partyBudgets([1]))
    expect(partyBudgets([-4])).toEqual(partyBudgets([1]))
    expect(partyBudgets([23])).toEqual(partyBudgets([20]))
    expect(partyBudgets([4.9])).toEqual(partyBudgets([4]))
  })

  it('skips a seat with no finite level', () => {
    expect(partyBudgets([NaN, 2])).toEqual(partyBudgets([2]))
  })

  it('is zero for an empty party', () => {
    expect(partyBudgets([])).toEqual({ low: 0, moderate: 0, high: 0 })
  })
})

describe('rating', () => {
  // Four level-1 characters: low 200, moderate 300, high 400; trivial < 100.
  const budgets = partyBudgets([1, 1, 1, 1])

  it.each([
    [0, 'trivial'],
    [99, 'trivial'],
    [100, 'low'],
    [200, 'low'], // exactly AT the low budget is low
    [201, 'moderate'],
    [300, 'moderate'], // exactly AT the moderate budget is moderate
    [301, 'high'],
    [400, 'high'], // exactly AT the high budget is high
    [401, 'beyond-high'],
  ])('%p XP is %p', (xp, rating) => {
    expect(rateXp(xp, budgets)).toBe(rating)
  })
})

describe('assessEncounter', () => {
  it('sums count × XP from the cr hint without a resolver', () => {
    const encounter: EncounterData = { combatants: [goblin(4, '1/4')] }
    const result = assessEncounter(encounter, [1, 1, 1, 1])
    expect(result.totalXp).toBe(200)
    expect(result.rating).toBe('low')
    expect(result.unresolved).toBe(0)
  })

  it('applies no monster-count multiplier', () => {
    const encounter: EncounterData = { combatants: [goblin(10, '1/4')] }
    expect(assessEncounter(encounter, [5]).totalXp).toBe(500)
  })

  it('prefers the resolver over the hint, and falls back to the hint on a miss', () => {
    const encounter: EncounterData = {
      combatants: [
        goblin(2, '1/4'),
        { ref: { source: 'entity', id: 'homebrew-wyrm' }, count: 1, cr: '1' },
      ],
    }
    const result = assessEncounter(encounter, [3], (c) =>
      c.ref.id === 'goblin-warrior' ? 75 : undefined,
    )
    expect(result.totalXp).toBe(2 * 75 + 200)
  })

  it('accepts a resolver answer of 0 (a harmless CR 0 creature)', () => {
    const encounter: EncounterData = { combatants: [goblin(3, '0')] }
    expect(assessEncounter(encounter, [1], () => 0).totalXp).toBe(0)
  })

  it('ignores a nonsense resolver answer', () => {
    const encounter: EncounterData = { combatants: [goblin(1, '1/2')] }
    expect(assessEncounter(encounter, [1], () => -5).totalXp).toBe(100)
    expect(assessEncounter(encounter, [1], () => NaN).totalXp).toBe(100)
  })

  it('counts unresolvable creatures instead of pricing them at 0', () => {
    const encounter: EncounterData = {
      combatants: [
        goblin(2, '1/4'),
        { ref: { source: 'entity', id: 'mystery' }, count: 3, name: 'Shade' },
      ],
    }
    const result = assessEncounter(encounter, [1, 1, 1, 1])
    expect(result.totalXp).toBe(100)
    expect(result.unresolved).toBe(3)
    // Still rated from what is known: a floor.
    expect(result.rating).toBe('low')
  })

  it('rates nothing for an empty party, without throwing', () => {
    const encounter: EncounterData = { combatants: [goblin(4, '1/4')] }
    const result = assessEncounter(encounter, [])
    expect(result).toEqual({
      totalXp: 200,
      budgets: { low: 0, moderate: 0, high: 0 },
      rating: null,
      unresolved: 0,
    })
  })

  it('rates an empty encounter against a seated party as trivial', () => {
    expect(assessEncounter({ combatants: [] }, [5]).rating).toBe('trivial')
  })

  it('rates beyond high', () => {
    const encounter: EncounterData = { combatants: [{ ref: { source: 'rules', id: 'dragon' }, count: 1, cr: '10' }] }
    expect(assessEncounter(encounter, [3, 3, 3, 3]).rating).toBe('beyond-high')
  })
})

describe('isEncounterData', () => {
  it('accepts a well-formed encounter', () => {
    const value: EncounterData = {
      combatants: [goblin(2, '1/4'), { ref: { source: 'entity', id: 'e1' }, count: 1 }],
      terrain: 'swamp',
      treasure: '30 gp',
      notes: 'ambush at dusk',
    }
    expect(isEncounterData(value)).toBe(true)
    expect(isEncounterData({ combatants: [] })).toBe(true)
  })

  it.each([
    ['null', null],
    ['a string', 'encounter'],
    ['an array', []],
    ['no combatants', {}],
    ['combatants not an array', { combatants: {} }],
    ['a bad source', { combatants: [{ ref: { source: 'srd', id: 'x' }, count: 1 }] }],
    ['an empty id', { combatants: [{ ref: { source: 'rules', id: '' }, count: 1 }] }],
    ['no ref', { combatants: [{ count: 1 }] }],
    ['count 0', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: 0 }] }],
    ['fractional count', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: 1.5 }] }],
    ['string count', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: '2' }] }],
    ['numeric cr', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: 1, cr: 0.25 }] }],
    ['unknown cr', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: 1, cr: '1/3' }] }],
    ['numeric name', { combatants: [{ ref: { source: 'rules', id: 'x' }, count: 1, name: 7 }] }],
    ['numeric terrain', { combatants: [], terrain: 3 }],
  ])('rejects %s', (_label, value) => {
    expect(isEncounterData(value)).toBe(false)
  })
})

describe('normaliseEncounter', () => {
  it('turns junk into an empty encounter', () => {
    for (const junk of [null, undefined, 'x', 42, [], { combatants: 'many' }]) {
      expect(normaliseEncounter(junk)).toEqual({ combatants: [] })
    }
  })

  it('drops malformed combatants and repairs the rest', () => {
    const result = normaliseEncounter({
      combatants: [
        null,
        { count: 2 },
        { ref: { source: 'rules' }, count: 1 },
        { ref: { source: 'rules', id: 'a' }, count: 0 },
        { ref: { source: 'rules', id: 'b' }, count: 2.7, cr: 0.25, name: 'Bee' },
        { ref: { source: 'entity', id: 'c' }, count: '3', cr: 'huge', name: 9 },
        { ref: { source: 'rules', id: 'd', extra: true }, count: -4 },
      ],
      terrain: 'forest',
      treasure: 5,
    })
    expect(result).toEqual({
      combatants: [
        { ref: { source: 'rules', id: 'a' }, count: 1 },
        { ref: { source: 'rules', id: 'b' }, count: 2, cr: '1/4', name: 'Bee' },
        { ref: { source: 'entity', id: 'c' }, count: 1 },
        { ref: { source: 'rules', id: 'd' }, count: 1 },
      ],
      terrain: 'forest',
    })
    expect(isEncounterData(result)).toBe(true)
  })

  it('leaves a valid encounter equal to itself', () => {
    const value: EncounterData = { combatants: [goblin(3, '1/2')], notes: 'n' }
    expect(normaliseEncounter(value)).toEqual(value)
  })
})

describe('withEncounter', () => {
  it('replaces only encounter and keeps every other key', () => {
    const metadata = {
      tags: ['act-1'],
      writingType: 'campaign',
      sceneNotes: { q1: 'why here?' },
      encounter: { combatants: [goblin(1, '1/4')] },
    }
    const next: EncounterData = { combatants: [goblin(5, '1/4')], terrain: 'cave' }
    const result = withEncounter(metadata, next)
    expect(result).toEqual({
      tags: ['act-1'],
      writingType: 'campaign',
      sceneNotes: { q1: 'why here?' },
      encounter: next,
    })
    // A new object: the row that was read is not mutated.
    expect(result).not.toBe(metadata)
    expect(metadata.encounter).toEqual({ combatants: [goblin(1, '1/4')] })
  })

  it('builds a metadata object from nothing', () => {
    const next: EncounterData = { combatants: [] }
    expect(withEncounter(undefined, next)).toEqual({ encounter: next })
  })
})
