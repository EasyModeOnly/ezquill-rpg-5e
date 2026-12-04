import { deriveSheet } from '../derive'
import { emptySheet, readSheet, refKey, type Sheet } from '../sheet'
import type { ClassFacts, ResolvedFacts } from '../facts'
import {
  applyLevelUp,
  higherLevelStart,
  levelBrings,
  levelUpProblems,
  multiclassBlockers,
  rollDie,
  type LevelUpChoice,
  withLevelUp,
} from '../level-up'

/** "Gaining a Level" (SRD 5.2), one level at a time (D:50 §6). */

const CLERIC: ClassFacts = { name: 'Cleric', hitDie: 8, savingThrows: ['wis', 'cha'], caster: 'full', spellcastingAbility: 'wis' }
const FIGHTER: ClassFacts = { name: 'Fighter', hitDie: 10, savingThrows: ['str', 'con'], caster: 'none' }
const facts: ResolvedFacts = {
  classes: new Map([[refKey({ source: 'rules', id: 'cleric' }), CLERIC], [refKey({ source: 'rules', id: 'fighter' }), FIGHTER]]),
  items: new Map(),
}

function maren(level: number): Sheet {
  const s = emptySheet()
  s.baseScores = { str: 13, dex: 10, con: 14, int: 8, wis: 17, cha: 13 }
  s.classes = [{ class: { source: 'rules', id: 'cleric' }, level, hitPointRolls: [] }]
  return s
}
const scores = (s: Sheet) =>
  Object.fromEntries(Object.entries(deriveSheet(s, facts).abilities).map(([a, r]) => [a, r.score])) as Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>

describe('what a level brings', () => {
  it('a subclass at 3, an ASI at 4 (and a Fighter’s at 6), an Epic Boon at 19', () => {
    expect(levelBrings(maren(2), 'cleric')).toEqual({ subclass: true, asi: false, boon: false })
    expect(levelBrings(maren(3), 'cleric')).toEqual({ subclass: false, asi: true, boon: false })
    expect(levelBrings(maren(18), 'cleric')).toMatchObject({ boon: true })
    const f = maren(1)
    f.classes = [{ class: { source: 'rules', id: 'fighter' }, level: 5, hitPointRolls: [] }]
    expect(levelBrings(f, 'fighter').asi).toBe(true)
    expect(levelBrings(maren(5), 'cleric').asi).toBe(false)
  })
})

describe('applyLevelUp', () => {
  it('D:50’s example: Maren 3 → 4, fixed hit points, +2 Wisdom: 17 → 19, DC 13 → 14', () => {
    const before = maren(3)
    const choice: LevelUpChoice = { classSlug: 'cleric', hitPoints: null, asi: { kind: 'plusTwo', ability: 'wis' } }
    expect(levelUpProblems(before, choice, scores(before), 8)).toEqual([])
    const after = applyLevelUp(before, choice)
    expect(readSheet(after)).toEqual(after)
    const a = deriveSheet(before, facts)
    const b = deriveSheet(after, facts)
    expect([a.abilities.wis.score, b.abilities.wis.score]).toEqual([17, 19])
    expect([a.spellcasting.byClass[0].saveDc, b.spellcasting.byClass[0].saveDc]).toEqual([13, 14])
    expect(b.hitPoints.max - a.hitPoints.max).toBe(5 + 2)
    expect(after.feats).toEqual([{ source: 'rules', id: 'ability-score-improvement' }])
    expect(after.abilityIncreases.at(-1)).toEqual({ ability: 'wis', amount: 2, source: 'Ability Score Improvement (Cleric 4)', max: 20 })
    // The sheet it was given is untouched.
    expect(before.classes[0].level).toBe(3)
  })

  it('a rolled hit die lands at its level, padding fixed levels before it', () => {
    const after = applyLevelUp(maren(3), { classSlug: 'cleric', hitPoints: 6, asi: { kind: 'plusOneEach', first: 'wis', second: 'con' } })
    expect(after.classes[0].hitPointRolls).toEqual([null, null, 6])
    const d = deriveSheet(after, facts)
    // 8 + 5 + 5 + 6, then Con +3 (15 now) on each of four levels.
    expect(d.hitPoints.max).toBe(24 + 4 * 2)
  })

  it('the subclass is set at 3; a new class starts at 1 with its roll at index 0', () => {
    const three = applyLevelUp(maren(2), { classSlug: 'cleric', hitPoints: null, subclassSlug: 'life-domain' })
    expect(three.classes[0].subclass).toEqual({ source: 'rules', id: 'life-domain' })
    const multi = applyLevelUp(three, { classSlug: 'fighter', hitPoints: 7 })
    expect(multi.classes[1]).toEqual({ class: { source: 'rules', id: 'fighter' }, level: 1, hitPointRolls: [7] })
  })

  it('an Epic Boon raises one ability to as much as 30', () => {
    const s = maren(18)
    s.baseScores.wis = 20
    const after = applyLevelUp(s, { classSlug: 'cleric', hitPoints: null, boon: { slug: 'boon-of-fate', ability: 'wis' } })
    expect(deriveSheet(after, facts).abilities.wis.score).toBe(21)
  })

  it('a character’s very first level is no roll at all', () => {
    const first = applyLevelUp(emptySheet(), { classSlug: 'cleric', hitPoints: null })
    expect(first.classes).toEqual([{ class: { source: 'rules', id: 'cleric' }, level: 1, hitPointRolls: [] }])
  })
})

describe('levelUpProblems', () => {
  it('multiclassing needs 13 in every class’s primary ability', () => {
    const s = maren(3)
    s.baseScores.str = 12
    s.baseScores.dex = 12
    expect(multiclassBlockers(s, 'fighter', scores(s))).toEqual(['fighter'])
    s.baseScores.dex = 13
    expect(multiclassBlockers(s, 'fighter', scores(s))).toEqual([]) // Strength OR Dexterity
    s.baseScores.wis = 12
    expect(multiclassBlockers(s, 'fighter', scores(s))).toEqual(['cleric'])
  })

  it('asks for what the level brings, and refuses a roll outside the die', () => {
    expect(levelUpProblems(maren(2), { classSlug: 'cleric', hitPoints: null }, scores(maren(2)), 8)).toEqual(['Choose a subclass.'])
    expect(levelUpProblems(maren(3), { classSlug: 'cleric', hitPoints: 9 }, scores(maren(3)), 8)).toEqual([
      'A rolled hit die is 1 to 8.',
      'Choose an Ability Score Improvement or a feat.',
    ])
    expect(levelUpProblems(maren(20), { classSlug: 'cleric', hitPoints: null }, scores(maren(3)), 8)).toEqual(['Level 20 is the highest level.'])
    const grappler = { classSlug: 'cleric', hitPoints: null, asi: { kind: 'feat' as const, slug: 'grappler', ability: 'wis' as const } }
    expect(levelUpProblems(maren(3), grappler, scores(maren(3)), 8)).toEqual(['Choose the ability the feat raises.'])
  })
})

it('rolls stay on the die; the higher-level start follows the table', () => {
  const seq = [0, 0.999]
  expect(rollDie(8, () => seq.shift() as number)).toBe(1)
  expect(rollDie(8, () => 0.999)).toBe(8)
  for (let i = 0; i < 200; i++) {
    const r = rollDie(12)
    expect(r >= 1 && r <= 12).toBe(true)
  }
  expect(higherLevelStart(1)).toBeUndefined()
  expect(higherLevelStart(5)).toMatchObject({ gp: 500, rollTimes: 25, magicItems: '1 Common, 1 Uncommon' })
})

describe('withLevelUp', () => {
  it('writes the level up choices over the stored sheet and keeps every other key', () => {
    const stored = { classes: [], abilityIncreases: [], feats: [], play: { damage: 3 }, newer: 'kept' }
    const next = { classes: [{ class: { source: 'rules', id: 'cleric' }, level: 1, hitPointRolls: [] }], abilityIncreases: [], feats: [] }
    const out = withLevelUp(stored, next as never)
    expect(out).toMatchObject({ play: { damage: 3 }, newer: 'kept', classes: next.classes })
    expect(withLevelUp(null, next as never).classes).toBe(next.classes)
  })
})
