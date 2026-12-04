import { ABILITIES, SKILLS } from '../character-tables'
import {
  BACKGROUND_BUILD,
  CLASS_BUILD,
  ORIGIN_FEATS,
  POINT_BUY_BUDGET,
  SPECIES_BUILD,
  TOOL_SLUGS,
} from '../builder-tables'
import {
  buildSheet,
  builderProblems,
  emptyChoices,
  packageChoiceKey,
  pointBuySpent,
  rollTotal,
  spellNeedsFor,
  type BuilderChoices,
} from '../builder'
import { readSheet } from '../sheet'

/**
 * The builder's tables and model (D:50 §2). The slugs were checked once
 * against the imported SRD (every equipment and feat slug exists there); these
 * tests hold the tables to the rules' own vocabulary and the model to the
 * SRD's character-creation rules.
 */

describe('the curated tables', () => {
  it('name only real skills, abilities and tools, with every package choosable', () => {
    for (const [slug, c] of Object.entries({ ...CLASS_BUILD })) {
      if (c.skills.from !== 'any') for (const s of c.skills.from) expect(SKILLS).toContain(s)
      expect(c.skills.from === 'any' || c.skills.from.length > c.skills.count).toBe(true)
      for (const a of c.primary.abilities) expect(ABILITIES).toContain(a)
      for (const t of [...c.tools.fixed, ...(c.tools.choose?.from ?? [])]) expect(TOOL_SLUGS[t]).toBeDefined()
      expect(c.equipment.map((p) => p.key)[0]).toBe('A')
      expect(c.equipment.at(-1)?.items).toHaveLength(0) // the gold option
      for (const p of c.equipment) for (const ch of p.choices) expect(ch.from.length).toBeGreaterThan(1)
      expect(slug).toMatch(/^[a-z]+$/)
    }
    for (const b of Object.values(BACKGROUND_BUILD)) {
      expect(new Set(b.abilities).size).toBe(3)
      for (const s of b.skills) expect(SKILLS).toContain(s)
      expect(ORIGIN_FEATS).toContain(b.feat.slug)
      for (const t of [...b.tools.fixed, ...(b.tools.choose?.from ?? [])]) expect(TOOL_SLUGS[t]).toBeDefined()
    }
    for (const sp of Object.values(SPECIES_BUILD)) {
      if (sp.skillChoice && sp.skillChoice.from !== 'any') for (const s of sp.skillChoice.from) expect(SKILLS).toContain(s)
    }
  })

  it('covers the twelve SRD classes and four backgrounds', () => {
    expect(Object.keys(CLASS_BUILD).sort()).toEqual(['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin',
      'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard'])
    expect(Object.keys(BACKGROUND_BUILD).sort()).toEqual(['acolyte', 'criminal', 'sage', 'soldier'])
  })
})

/** Maren, made in the builder: Dwarf Cleric 1, Acolyte. */
function maren(edit: (c: BuilderChoices) => void = () => {}): BuilderChoices {
  const c = emptyChoices()
  c.classSlug = 'cleric'
  c.classSkills = ['medicine', 'persuasion']
  c.backgroundSlug = 'acolyte'
  c.speciesSlug = 'dwarf'
  c.languages = ['Dwarvish', 'Celestial']
  c.baseScores = { str: 13, dex: 10, con: 14, int: 8, wis: 15, cha: 12 }
  c.increase = { mode: 'twoOne', plusTwo: 'wis', plusOne: 'cha' }
  c.classPackage = 'A'
  c.backgroundPackage = 'B'
  c.packageChoices = { [packageChoiceKey('class', 'A', 0)]: 'holy-symbol-emblem' }
  edit(c)
  return c
}

describe('buildSheet', () => {
  it('makes a whole stored sheet from the choices', () => {
    const s = buildSheet(maren())
    expect(readSheet(s)).toEqual(s)
    expect(s.classes).toEqual([{ class: { source: 'rules', id: 'cleric' }, level: 1, hitPointRolls: [] }])
    expect(s.abilityIncreases).toEqual([
      { ability: 'wis', amount: 2, source: 'Acolyte' },
      { ability: 'cha', amount: 1, source: 'Acolyte' },
    ])
    expect(s.skillProficiencies).toEqual(['insight', 'medicine', 'persuasion', 'religion'])
    expect(s.feats).toEqual([{ source: 'rules', id: 'magic-initiate' }])
    expect(s.toolProficiencies).toEqual(["Calligrapher's Supplies"])
    expect(s.languages).toEqual(['Common', 'Dwarvish', 'Celestial'])
    expect(s.coins.gp).toBe(7 + 50)
    expect(s.equipment.find((l) => l.item.id === 'chain-shirt')).toMatchObject({ equipped: true, quantity: 1 })
    expect(s.equipment.find((l) => l.item.id === 'mace')).toMatchObject({ equipped: false })
    expect(s.equipment.find((l) => l.item.id === 'holy-symbol-emblem')).toBeDefined()
  })

  it('+1 to all three, and two packages’ daggers are one stack', () => {
    const c = emptyChoices()
    c.classSlug = 'rogue'
    c.classPackage = 'A'
    c.backgroundSlug = 'criminal'
    c.backgroundPackage = 'A'
    c.increase = { mode: 'oneEach' }
    const s = buildSheet(c)
    expect(s.abilityIncreases.map((i) => [i.ability, i.amount])).toEqual([['dex', 1], ['con', 1], ['int', 1]])
    expect(s.equipment.filter((l) => l.item.id === 'dagger')).toEqual([expect.objectContaining({ quantity: 4 })])
    expect(s.feats).toEqual([{ source: 'rules', id: 'alert' }])
  })

  it('gear with no SRD entry is carried by name, and rolled dice are kept', () => {
    const c = maren((x) => {
      x.classSlug = 'wizard'
      x.classPackage = 'A'
      x.scoreMethod = 'roll'
      x.rolls = [[6, 5, 4, 1]]
    })
    const s = buildSheet(c)
    expect(s.otherGear).toEqual([{ name: 'Spellbook', quantity: 1 }])
    expect(s.abilityRolls).toEqual([[6, 5, 4, 1]])
  })
})

describe('builderProblems', () => {
  it('none for a finished character', () => {
    expect(builderProblems(maren(), ['medium'], 'Maren Holt')).toEqual([])
  })

  it('names what is missing, by step', () => {
    const p = builderProblems(emptyChoices(), [], ' ')
    expect(p.map((x) => x.step)).toEqual(expect.arrayContaining(['class', 'origin', 'scores', 'details']))
    expect(p.find((x) => x.step === 'details')?.message).toBe('Give the character a name.')
  })

  it('a class skill the background already gives is refused', () => {
    const p = builderProblems(maren((c) => { c.classSkills = ['insight', 'medicine'] }), ['medium'], 'M')
    expect(p).toContainEqual({ step: 'class', message: 'A class skill repeats one your background gives; choose another.' })
  })

  it('the standard array is each number once; point buy is 27 points of 8–15', () => {
    const twice = maren((c) => { c.baseScores = { ...c.baseScores, cha: 15 } })
    expect(builderProblems(twice, ['medium'], 'M').map((x) => x.message)).toContain('Use each number of the standard array once.')
    const buy = maren((c) => {
      c.scoreMethod = 'pointBuy'
      c.baseScores = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 }
    })
    expect(pointBuySpent(buy.baseScores)).toBe(27)
    expect(builderProblems(buy, ['medium'], 'M')).toEqual([])
    const over = maren((c) => {
      c.scoreMethod = 'pointBuy'
      c.baseScores = { str: 15, dex: 15, con: 15, int: 9, wis: 8, cha: 8 }
    })
    expect(builderProblems(over, ['medium'], 'M').map((x) => x.message)).toContain(`That spends more than ${POINT_BUY_BUDGET} points.`)
  })

  it('the background raises only the abilities it names', () => {
    const p = builderProblems(maren((c) => { c.increase = { mode: 'twoOne', plusTwo: 'str', plusOne: 'wis' } }), ['medium'], 'M')
    expect(p.map((x) => x.message)).toContain('Your background raises only the abilities it names.')
  })

  it('a two-size species asks for a size; a human asks for a skill and an Origin feat', () => {
    const human = maren((c) => { c.speciesSlug = 'human' })
    const msgs = builderProblems(human, ['medium', 'small'], 'M').map((x) => x.message)
    expect(msgs).toEqual(expect.arrayContaining(['Choose a size.', 'Choose your Skillful skill.', 'Choose your Versatile Origin feat.']))
  })

  it('a Fighter chooses a Fighting Style; a package’s “of your choice” must be chosen', () => {
    const f = maren((c) => { c.classSlug = 'fighter'; c.classSkills = ['athletics', 'history'] })
    expect(builderProblems(f, ['medium'], 'M').map((x) => x.message)).toContain('Choose a Fighting Style feat.')
    const noSymbol = maren((c) => { c.packageChoices = {} })
    expect(builderProblems(noSymbol, ['medium'], 'M').map((x) => x.message)).toContain('Choose: Holy Symbol.')
  })
})

describe('rolling', () => {
  // The six 4d6 are rolled through the Dice tool now (T:967, lib/rpg/dice);
  // what the builder still does is total a kept set.
  it('a 4d6 totals its highest three', () => {
    expect(rollTotal([1, 6, 3, 5])).toBe(6 + 5 + 3)
  })
})

describe('starting above level 1 (DEC:260 answer 9)', () => {
  it('walks the level-ups: a level 4 Cleric with its subclass and ASI, fixed hit points', () => {
    const c = maren((x) => {
      x.startingLevel = 4
      x.levelUps = [
        { hitPoints: null },
        { hitPoints: null, subclassSlug: 'life-domain' },
        { hitPoints: null, asi: { kind: 'plusTwo', ability: 'wis' } },
      ]
    })
    expect(builderProblems(c, ['medium'], 'M')).toEqual([])
    const s = buildSheet(c)
    expect(s.classes[0]).toMatchObject({ level: 4, subclass: { source: 'rules', id: 'life-domain' }, hitPointRolls: [null, null, null] })
    expect(s.abilityIncreases.at(-1)).toMatchObject({ ability: 'wis', amount: 2, source: 'Ability Score Improvement (Cleric 4)' })
    expect(s.coins.gp).toBe(57) // levels 2–4: normal starting equipment, no gold
  })

  it('asks for what each level brings, and the higher-level gold roll from 5', () => {
    const c = maren((x) => { x.startingLevel = 5 })
    const msgs = builderProblems(c, ['medium'], 'M').map((p) => p.message)
    expect(msgs).toEqual(expect.arrayContaining([
      'Level 3: Choose a subclass.',
      'Level 4: Choose an Ability Score Improvement or a feat.',
      'Roll the 1d10 for your higher-level starting gold.',
    ]))
    const rolled = buildSheet(maren((x) => { x.startingLevel = 5; x.higherLevelRoll = 4 }))
    expect(rolled.coins.gp).toBe(57 + 500 + 4 * 25)
  })
})

describe('spells (D:50 §2, step 7)', () => {
  const cleric = { name: 'Cleric', hitDie: 8 as const, savingThrows: ['wis' as const, 'cha' as const], caster: 'full' as const,
    spellcastingAbility: 'wis' as const, spellCounts: { cantrips: Array(20).fill(3), prepared: Array.from({ length: 20 }, (_, i) => i + 4) } }

  it('the table’s counts at the class level, and the highest slot', () => {
    expect(spellNeedsFor(cleric, 1, { spellcasting: { byClass: [], slots: [2] } })).toEqual({ cantrips: 3, prepared: 4, maxSpellLevel: 1 })
    expect(spellNeedsFor(cleric, 3, { spellcasting: { byClass: [], slots: [4, 2] } })).toMatchObject({ prepared: 6, maxSpellLevel: 2 })
    expect(spellNeedsFor({ ...cleric, spellCounts: undefined }, 1, null)).toBeUndefined()
  })

  it('asks for exactly the counts, and puts the spells on the sheet for the class', () => {
    const needs = { cantrips: 3, prepared: 4, maxSpellLevel: 1 }
    const msgs = builderProblems(maren((c) => { c.cantrips = ['guidance'] }), ['medium'], 'M', needs).map((p) => p.message)
    expect(msgs).toEqual(expect.arrayContaining(['Choose 3 cantrips (1 chosen).', 'Prepare 4 spells (0 chosen).']))
    const s = buildSheet(maren((c) => { c.cantrips = ['guidance']; c.preparedSpells = ['bless'] }))
    expect(s.spells).toEqual([
      { spell: { source: 'rules', id: 'guidance' }, class: { source: 'rules', id: 'cleric' }, prepared: true },
      { spell: { source: 'rules', id: 'bless' }, class: { source: 'rules', id: 'cleric' }, prepared: true },
    ])
  })
})
