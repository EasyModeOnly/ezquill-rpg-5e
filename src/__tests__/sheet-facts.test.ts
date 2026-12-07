import { readSheet, emptySheet } from '../sheet'
import { classFactsFromRules, itemFactsFromRules, speciesFactsFromRules } from '../facts'

/**
 * The two edges of the derivation: what is stored (readSheet) and what the
 * rules entries say (the adapters). Entries are shaped exactly as
 * cmd/rules-import writes them.
 */

describe('readSheet', () => {
  it('a new seat’s {} is a whole empty sheet', () => {
    expect(readSheet({})).toEqual(emptySheet())
    expect(readSheet(null)).toEqual(emptySheet())
    expect(readSheet('nonsense')).toEqual(emptySheet())
  })

  it('keeps what is well formed and drops what is not, field by field', () => {
    const s = readSheet({
      baseScores: { str: 15.4, dex: 'high', con: 14 },
      abilityIncreases: [{ ability: 'str', amount: 2, source: 'Background' }, { ability: 'luck', amount: 1 }],
      classes: [
        { class: { source: 'rules', id: 'fighter' }, level: 3, hitPointRolls: [7, 'x'] },
        { class: { source: 'nowhere', id: 'x' }, level: 1 },
        { class: { source: 'rules', id: 'rogue' }, level: 0 },
      ],
      skillProficiencies: ['athletics', 'athletics', 'flying'],
      equipment: [{ item: { source: 'rules', id: 'plate', kind: 'equipment' }, equipped: true }, { item: 'plate' }],
      adjustments: [{ target: 'skill:stealth', value: 1, note: 'cloak' }, { target: 'skill:flying', value: 9 }],
      play: { damage: -4, slotsExpended: [1, 'a'] },
    })
    expect(s.baseScores).toEqual({ str: 15, dex: 10, con: 14, int: 10, wis: 10, cha: 10 })
    expect(s.abilityIncreases).toEqual([{ ability: 'str', amount: 2, source: 'Background' }])
    expect(s.classes).toEqual([{ class: { source: 'rules', id: 'fighter' }, level: 3, hitPointRolls: [7, null] }])
    expect(s.skillProficiencies).toEqual(['athletics'])
    expect(s.equipment).toEqual([
      { item: { source: 'rules', id: 'plate', kind: 'equipment' }, quantity: 1, equipped: true, attuned: false },
    ])
    expect(s.adjustments).toEqual([{ target: 'skill:stealth', value: 1, note: 'cloak' }])
    expect(s.play.damage).toBe(0)
    expect(s.play.slotsExpended).toEqual([1, 0])
  })
})

describe('classFactsFromRules', () => {
  it('reads hit die, saves and caster type, and adds what the SRD text says', () => {
    expect(classFactsFromRules({ slug: 'wizard', name: 'Wizard',
      data: { hitDie: 'd6', savingThrows: ['int', 'wis'], casterType: 'FULL' } })).toEqual({
      name: 'Wizard', hitDie: 6, savingThrows: ['int', 'wis'], caster: 'full', spellcastingAbility: 'int',
      weaponTraining: { starting: { simple: true, martial: false }, multiclass: { simple: false, martial: false } } })
    expect(classFactsFromRules({ slug: 'barbarian', name: 'Barbarian',
      data: { hitDie: 'd12', savingThrows: ['con', 'str'], casterType: 'NONE' } })).toEqual({
      name: 'Barbarian', hitDie: 12, savingThrows: ['con', 'str'], caster: 'none',
      unarmoredDefense: { ability: 'con', allowsShield: true },
      weaponTraining: { starting: { simple: true, martial: true }, multiclass: { simple: false, martial: true } } })
    expect(classFactsFromRules({ slug: 'warlock', name: 'Warlock',
      data: { hitDie: 'd8', savingThrows: ['cha', 'wis'], casterType: 'PACT' } })?.caster).toBe('pact')
  })

  it('refuses what it cannot read rather than guessing', () => {
    expect(classFactsFromRules({ slug: 'x', name: 'X', data: { hitDie: 'd7', casterType: 'FULL' } })).toBeUndefined()
    expect(classFactsFromRules({ slug: 'x', name: 'X', data: { hitDie: 'd8', casterType: 'MAGIC' } })).toBeUndefined()
  })
})

describe('itemFactsFromRules', () => {
  const armor = (name: string, a: Record<string, unknown>, weight = 10) =>
    itemFactsFromRules({ slug: 's', name, data: { weight, armor: a } })

  it('sorts the SRD armour into its categories', () => {
    expect(armor('Leather Armor', { acBase: 11, acAddDexmod: true }).armor?.category).toBe('light')
    expect(armor('Breastplate', { acBase: 14, acAddDexmod: true, acCapDexmod: 2 }).armor)
      .toMatchObject({ category: 'medium', dexCap: 2 })
    expect(armor('Plate Armor', { acBase: 18, acAddDexmod: false, strengthScoreRequired: 15,
      grantsStealthDisadvantage: true }).armor)
      .toMatchObject({ category: 'heavy', strengthRequired: 15, stealthDisadvantage: true })
    expect(armor('Shield', { acBase: 2, acAddDexmod: false }, 6).armor?.category).toBe('shield')
  })

  it('reads a magic armour’s bonus from its name', () => {
    expect(armor('Plate Armor (+2)', { acBase: 18, acAddDexmod: false }).armorBonus).toBe(2)
    expect(armor('Plate Armor', { acBase: 18, acAddDexmod: false }).armorBonus).toBeUndefined()
  })

  it('an ordinary item has a weight and no armour', () => {
    expect(itemFactsFromRules({ slug: 'rope', name: 'Rope', data: { weight: 5 } })).toEqual({ name: 'Rope', weight: 5 })
  })

  // Weapon objects exactly as the local rules import stores them (T:1114).
  const weapon = (name: string, w: Record<string, unknown>) =>
    itemFactsFromRules({ slug: 's', name, data: { weight: 1, category: 'weapon', weapon: w } })
  const longsword = { range: 0, isSimple: false, longRange: 0, damageDice: '1d8', damageType: 'slashing',
    isImprovised: false, properties: [{ name: 'Sap', slug: 'sap-mastery' },
      { name: 'Versatile', slug: 'versatile-wp', detail: '1d10' }] }
  const dagger = { range: 20, isSimple: true, longRange: 60, damageDice: '1d4', damageType: 'piercing',
    properties: [{ name: 'Finesse', slug: 'finesse-wp' }, { name: 'Light', slug: 'light-wp' },
      { name: 'Nick', slug: 'nick-mastery' }, { name: 'Thrown', slug: 'thrown-wp', detail: 'Range 20/60' }] }

  it('reads a weapon: category, dice, properties, versatile dice and mastery', () => {
    expect(weapon('Longsword', longsword)).toEqual({ name: 'Longsword', weight: 1, weapon: {
      category: 'martial', type: 'melee', damageDice: '1d8', damageType: 'slashing',
      properties: ['versatile'], versatileDice: '1d10', mastery: 'Sap' } })
    expect(weapon('Dagger', dagger).weapon).toEqual({ category: 'simple', type: 'melee', damageDice: '1d4',
      damageType: 'piercing', properties: ['finesse', 'light', 'thrown'], range: { normal: 20, long: 60 },
      mastery: 'Nick' })
  })

  it('a weapon with Ammunition, and the Dart, are Ranged weapons; a thrown Dagger is not', () => {
    expect(weapon('Longbow', { range: 150, isSimple: false, longRange: 600, damageDice: '1d8',
      damageType: 'piercing', properties: [{ name: 'Ammunition', slug: 'ammunition-wp', detail: 'Range 150/600; Arrow' },
        { name: 'Heavy', slug: 'heavy-wp' }, { name: 'Two-Handed', slug: 'two-handed-wp' }] }).weapon?.type).toBe('ranged')
    expect(weapon('Dart (+1)', { ...dagger, properties: [{ name: 'Finesse', slug: 'finesse-wp' },
      { name: 'Thrown', slug: 'thrown-wp' }] }).weapon?.type).toBe('ranged')
    expect(weapon('Dagger', dagger).weapon?.type).toBe('melee')
  })

  it('a Blowgun’s flat 1 is its damage', () => {
    expect(weapon('Blowgun', { ...longsword, damageDice: '1', properties: [] }).weapon?.damageDice).toBe('1')
  })

  it('reads a magic weapon’s bonus from its name, and none from a named weapon’s prose', () => {
    expect(weapon('Dagger (+2)', dagger).weaponBonus).toBe(2)
    expect(weapon('Holy Avenger (Longsword)', longsword).weaponBonus).toBeUndefined()
    expect(weapon('Dagger (+2)', dagger).armorBonus).toBeUndefined()
  })

  it('refuses a weapon it cannot read rather than guessing', () => {
    expect(weapon('Odd', { ...longsword, damageDice: 'lots' }).weapon).toBeUndefined()
    expect(weapon('Odd', { ...longsword, isSimple: undefined }).weapon).toBeUndefined()
    expect(weapon('Odd', { ...longsword, damageType: '' }).weapon).toBeUndefined()
  })
})

describe('speciesFactsFromRules', () => {
  it('reads size and speed from the traits, parentheses and all', () => {
    expect(speciesFactsFromRules({ slug: 'dwarf', name: 'Dwarf', data: { traits: [
      { name: 'Size', type: 'SIZE', desc: 'Medium (about 4–5 feet tall) ' },
      { name: 'Speed', type: 'SPEED', desc: '30 feet' },
    ] } })).toEqual({ name: 'Dwarf', sizes: ['medium'], speed: 30 })
    expect(speciesFactsFromRules({ slug: 'human', name: 'Human', data: { traits: [
      { name: 'Size', type: 'SIZE', desc: 'Medium (about 4–7 feet tall) or Small (about 2–4 feet tall), chosen when you select this species' },
      { name: 'Speed', type: 'SPEED', desc: '30 feet' },
    ] } })?.sizes).toEqual(['small', 'medium'])
  })

  it('refuses a species it cannot read', () => {
    expect(speciesFactsFromRules({ slug: 'x', name: 'X', data: { traits: [] } })).toBeUndefined()
  })
})

describe('readSheet: feats, tools, languages, gear, coins and rolls (T:965)', () => {
  it('keeps the well formed and drops the rest', () => {
    const s = readSheet({
      feats: [{ source: 'rules', id: 'alert' }, { source: 'x', id: 'y' }],
      toolProficiencies: ["Thieves' Tools", "Thieves' Tools", '', 3],
      languages: ['Common', ' Elvish '],
      otherGear: [{ name: 'Spellbook' }, { quantity: 2 }],
      coins: { gp: 15.7, sp: -3, zz: 9 },
      abilityRolls: [[6, 5, 4, 1], [7, 1, 1, 1], 'x'],
    })
    expect(s.feats).toEqual([{ source: 'rules', id: 'alert' }])
    expect(s.toolProficiencies).toEqual(["Thieves' Tools"])
    expect(s.languages).toEqual(['Common', 'Elvish'])
    expect(s.otherGear).toEqual([{ name: 'Spellbook', quantity: 1 }])
    expect(s.coins).toEqual({ cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 })
    expect(s.abilityRolls).toEqual([[6, 5, 4, 1]])
  })
})

describe('classFactsFromRules: spell counts from the class table (T:965)', () => {
  const column = (name: string, values: number[]) => ({
    name,
    desc: '[Column data]',
    column: values.map((value, i) => ({ level: i + 1, value: String(value) })),
  })
  const twenty = (f: (level: number) => number) => Array.from({ length: 20 }, (_, i) => f(i + 1))

  it('reads Cantrips and Prepared Spells by level', () => {
    const f = classFactsFromRules({
      slug: 'cleric',
      name: 'Cleric',
      data: {
        hitDie: 'd8', casterType: 'FULL', savingThrows: ['wis', 'cha'],
        features: [column('Cantrips', twenty((l) => (l < 4 ? 3 : l < 10 ? 4 : 5))), column('Prepared Spells', twenty((l) => l + 3))],
      },
    })
    expect(f?.spellCounts?.cantrips.slice(0, 4)).toEqual([3, 3, 3, 4])
    expect(f?.spellCounts?.prepared[0]).toBe(4)
  })

  it('a half caster with no cantrips column has none; a class with no table has no counts', () => {
    const paladin = classFactsFromRules({
      slug: 'paladin', name: 'Paladin',
      data: { hitDie: 'd10', casterType: 'HALF', savingThrows: ['wis', 'cha'], features: [column('Prepared Spells', twenty(() => 2))] },
    })
    expect(paladin?.spellCounts?.cantrips.every((n) => n === 0)).toBe(true)
    const fighter = classFactsFromRules({ slug: 'fighter', name: 'Fighter', data: { hitDie: 'd10', casterType: 'NONE', savingThrows: [] } })
    expect(fighter?.spellCounts).toBeUndefined()
  })
})
