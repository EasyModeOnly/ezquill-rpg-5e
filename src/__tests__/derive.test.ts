import { deriveSheet } from '../derive'
import { emptySheet, refKey, type Sheet, type SheetRef } from '../sheet'
import type { ClassFacts, ItemFacts, ResolvedFacts, SpeciesFacts } from '../facts'
import { SPELL_SLOTS, proficiencyBonusFor } from '../character-tables'

/**
 * The derivation against the SRD 5.2's own worked examples, quoted, and
 * against each rule it applies. Facts are written out by hand here, shaped as
 * `./facts`' adapters produce them from the imported entries (facts.test.ts
 * covers that step).
 */

const ref = (id: string, kind?: string): SheetRef => ({ source: 'rules', id, ...(kind ? { kind } : {}) })

const CLASSES: Record<string, ClassFacts> = {
  barbarian: { name: 'Barbarian', hitDie: 12, savingThrows: ['str', 'con'], caster: 'none',
    unarmoredDefense: { ability: 'con', allowsShield: true } },
  bard: { name: 'Bard', hitDie: 8, savingThrows: ['dex', 'cha'], caster: 'full', spellcastingAbility: 'cha' },
  cleric: { name: 'Cleric', hitDie: 8, savingThrows: ['wis', 'cha'], caster: 'full', spellcastingAbility: 'wis' },
  fighter: { name: 'Fighter', hitDie: 10, savingThrows: ['str', 'con'], caster: 'none' },
  monk: { name: 'Monk', hitDie: 8, savingThrows: ['str', 'dex'], caster: 'none',
    unarmoredDefense: { ability: 'wis', allowsShield: false } },
  paladin: { name: 'Paladin', hitDie: 10, savingThrows: ['wis', 'cha'], caster: 'half', spellcastingAbility: 'cha' },
  ranger: { name: 'Ranger', hitDie: 10, savingThrows: ['str', 'dex'], caster: 'half', spellcastingAbility: 'wis' },
  rogue: { name: 'Rogue', hitDie: 8, savingThrows: ['dex', 'int'], caster: 'none' },
  sorcerer: { name: 'Sorcerer', hitDie: 6, savingThrows: ['con', 'cha'], caster: 'full', spellcastingAbility: 'cha' },
  warlock: { name: 'Warlock', hitDie: 8, savingThrows: ['wis', 'cha'], caster: 'pact', spellcastingAbility: 'cha' },
  wizard: { name: 'Wizard', hitDie: 6, savingThrows: ['int', 'wis'], caster: 'full', spellcastingAbility: 'int' },
}

const ITEMS: Record<string, ItemFacts> = {
  leather: { name: 'Leather Armor', weight: 10, armor: { category: 'light', base: 11, addsDex: true, stealthDisadvantage: false } },
  breastplate: { name: 'Breastplate', weight: 20,
    armor: { category: 'medium', base: 14, addsDex: true, dexCap: 2, stealthDisadvantage: false } },
  plate: { name: 'Plate Armor', weight: 65,
    armor: { category: 'heavy', base: 18, addsDex: false, strengthRequired: 15, stealthDisadvantage: true } },
  'plate-plus-1': { name: 'Plate Armor (+1)', weight: 65, armorBonus: 1,
    armor: { category: 'heavy', base: 18, addsDex: false, strengthRequired: 15, stealthDisadvantage: true } },
  shield: { name: 'Shield', weight: 6, armor: { category: 'shield', base: 2, addsDex: false, stealthDisadvantage: false } },
  rope: { name: 'Rope', weight: 5 },
}

const DWARF: SpeciesFacts = { name: 'Dwarf', sizes: ['medium'], speed: 30 }
const HUMAN: SpeciesFacts = { name: 'Human', sizes: ['medium', 'small'], speed: 30 }

function facts(species?: SpeciesFacts): ResolvedFacts {
  return {
    classes: new Map(Object.entries(CLASSES).map(([id, f]) => [refKey(ref(id)), f])),
    items: new Map(Object.entries(ITEMS).map(([id, f]) => [refKey(ref(id, 'equipment')), f])),
    ...(species ? { species } : {}),
  }
}

function sheet(edit: (s: Sheet) => void): Sheet {
  const s = emptySheet()
  edit(s)
  return s
}

const levels = (...pairs: [string, number][]) =>
  pairs.map(([id, level]) => ({ class: ref(id), level, hitPointRolls: [] as (number | null)[] }))

const wear = (...ids: string[]) => ids.map((id) => ({ item: ref(id, 'equipment'), quantity: 1, equipped: true, attuned: false }))

describe('the SRD 5.2 worked examples', () => {
  it('"a Wisdom of 15 and proficiency in the Perception skill … a Passive Perception of 14"', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.wis = 15
      s.classes = levels(['cleric', 1])
      s.skillProficiencies = ['perception']
    }), facts())
    expect(d.passivePerception).toBe(14)
  })

  it('"a level 3 Fighter / level 2 Rogue … the Proficiency Bonus of a level 5 character, which is +3"', () => {
    const d = deriveSheet(sheet((s) => { s.classes = levels(['fighter', 3], ['rogue', 2]) }), facts())
    expect(d.level).toBe(5)
    expect(d.proficiencyBonus).toBe(3)
  })

  it('"a level 5 Cleric / level 5 Paladin … five d8 Hit Dice and five d10 Hit Dice"', () => {
    const d = deriveSheet(sheet((s) => { s.classes = levels(['cleric', 5], ['paladin', 5]) }), facts())
    expect(d.hitDice).toEqual([{ die: 10, count: 5 }, { die: 8, count: 5 }])
  })

  it('"a level 4 Ranger / level 3 Sorcerer … four level 1 spell slots, three level 2 slots, and two level 3 slots"', () => {
    const d = deriveSheet(sheet((s) => { s.classes = levels(['ranger', 4], ['sorcerer', 3]) }), facts())
    expect(d.spellcasting.slots).toEqual([4, 3, 2])
  })
})

describe('proficiency bonus', () => {
  it.each([[1, 2], [4, 2], [5, 3], [8, 3], [9, 4], [12, 4], [13, 5], [16, 5], [17, 6], [20, 6]])(
    'level %i is +%i (Character Advancement)', (level, pb) => expect(proficiencyBonusFor(level)).toBe(pb))
})

describe('abilities, saves and skills', () => {
  it('modifiers round down, and increases stop at their maximum', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores = { str: 8, dex: 9, con: 10, int: 19, wis: 3, cha: 18 }
      s.abilityIncreases = [
        { ability: 'int', amount: 2, source: 'Ability Score Improvement' }, // 19 → 20, not 21
        { ability: 'cha', amount: 2, source: 'Epic Boon', max: 30 }, // 18 → 20
        { ability: 'str', amount: 1, source: 'Background' },
      ]
    }), facts())
    expect(d.abilities.int).toMatchObject({ score: 20, modifier: 5 })
    expect(d.abilities.cha.score).toBe(20)
    expect(d.abilities.str).toMatchObject({ score: 9, modifier: -1 })
    expect(d.abilities.dex.modifier).toBe(-1)
    expect(d.abilities.wis.modifier).toBe(-4)
  })

  it('saving throws come from the STARTING class only, plus a feat’s', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = levels(['fighter', 1], ['wizard', 1])
      s.extraSaveProficiencies = ['wis']
    }), facts())
    expect(d.savingThrows.str.proficient).toBe(true)
    expect(d.savingThrows.con.proficient).toBe(true)
    expect(d.savingThrows.int.proficient).toBe(false) // the wizard's, but wizard came second
    expect(d.savingThrows.wis).toMatchObject({ proficient: true, modifier: 2 })
  })

  it('expertise doubles the proficiency bonus; a skill uses its own ability', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.dex = 16
      s.classes = levels(['rogue', 5]) // PB +3
      s.skillProficiencies = ['stealth', 'acrobatics']
      s.skillExpertise = ['stealth']
    }), facts())
    expect(d.skills.stealth).toMatchObject({ ability: 'dex', proficiency: 'expertise', modifier: 3 + 6 })
    expect(d.skills.acrobatics.modifier).toBe(3 + 3)
    expect(d.skills['sleight-of-hand']).toMatchObject({ ability: 'dex', proficiency: 'none', modifier: 3 })
    expect(d.initiative).toBe(3)
  })

  it('adjustments land on the number they name, and nowhere else', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = levels(['fighter', 1])
      s.adjustments = [
        { target: 'initiative', value: 2, note: 'Alert' },
        { target: 'allSaves', value: 1, note: 'Ring of Protection' },
        { target: 'ac', value: 1, note: 'Ring of Protection' },
        { target: 'skill:perception', value: 5, note: 'Observant-ish' },
      ]
    }), facts())
    expect(d.initiative).toBe(2)
    expect(d.savingThrows.dex.modifier).toBe(1)
    expect(d.savingThrows.str.modifier).toBe(3) // +2 proficient, +1 ring
    expect(d.armorClass.value).toBe(11)
    expect(d.passivePerception).toBe(15) // follows the Perception modifier
  })
})

describe('armor class', () => {
  const ac = (edit: (s: Sheet) => void) => deriveSheet(sheet(edit), facts()).armorClass

  it('unarmoured is 10 + Dex, and a Shield adds 2', () => {
    expect(ac((s) => { s.baseScores.dex = 14 })).toMatchObject({ value: 12, basis: 'Unarmored' })
    expect(ac((s) => { s.baseScores.dex = 14; s.equipment = wear('shield') }))
      .toMatchObject({ value: 14, basis: 'Unarmored + Shield' })
  })

  it('light armour adds all of Dex, medium at most 2, heavy none', () => {
    expect(ac((s) => { s.baseScores.dex = 18; s.equipment = wear('leather') }).value).toBe(15)
    expect(ac((s) => { s.baseScores.dex = 18; s.equipment = wear('breastplate') }).value).toBe(16)
    const plate = ac((s) => { s.baseScores.dex = 18; s.baseScores.str = 15; s.equipment = wear('plate', 'shield') })
    expect(plate).toMatchObject({ value: 20, basis: 'Plate Armor + Shield', stealthDisadvantage: true, strengthShortfall: false })
  })

  it('armour carried but not equipped does not count', () => {
    expect(ac((s) => {
      s.baseScores.dex = 12
      s.equipment = [{ item: ref('plate', 'equipment'), quantity: 1, equipped: false, attuned: false }]
    }).value).toBe(11)
  })

  it('magic armour adds its bonus', () => {
    expect(ac((s) => { s.baseScores.str = 15; s.equipment = wear('plate-plus-1') }).value).toBe(19)
  })

  it('heavy armour short of its Strength costs 10 feet of speed', () => {
    const d = deriveSheet(sheet((s) => { s.baseScores.str = 13; s.species = ref('dwarf'); s.equipment = wear('plate') }), facts(DWARF))
    expect(d.armorClass.strengthShortfall).toBe(true)
    expect(d.speed).toBe(20)
  })

  it("a Barbarian's Unarmored Defense adds Con and keeps the Shield", () => {
    const d = ac((s) => {
      s.baseScores.dex = 14
      s.baseScores.con = 16
      s.classes = levels(['barbarian', 1])
      s.equipment = wear('shield')
    })
    expect(d).toMatchObject({ value: 10 + 2 + 3 + 2, basis: 'Unarmored Defense (Barbarian) + Shield' })
  })

  it("a Monk's Unarmored Defense adds Wis, but not with a Shield", () => {
    expect(ac((s) => { s.baseScores.dex = 16; s.baseScores.wis = 16; s.classes = levels(['monk', 1]) }))
      .toMatchObject({ value: 16, basis: 'Unarmored Defense (Monk)' })
    // With a Shield the Monk's way is not available: 10 + Dex + Shield.
    expect(ac((s) => {
      s.baseScores.dex = 16; s.baseScores.wis = 16; s.classes = levels(['monk', 1]); s.equipment = wear('shield')
    })).toMatchObject({ value: 15, basis: 'Unarmored + Shield' })
  })

  it('"you can benefit from only one at a time": the best way wins', () => {
    // A Barbarian in Breastplate with Dex 14, Con 18: Unarmored Defense would
    // be 16 but armour is worn, so the Breastplate's 16 it is (no stacking).
    expect(ac((s) => {
      s.baseScores.dex = 14; s.baseScores.con = 18; s.classes = levels(['barbarian', 1]); s.equipment = wear('breastplate')
    })).toMatchObject({ value: 16, basis: 'Breastplate' })
  })
})

describe('hit points', () => {
  it('level 1 is the starting class’s die maximum + Con (Level 1 Hit Points by Class)', () => {
    for (const [cls, expected] of [['barbarian', 12], ['fighter', 10], ['bard', 8], ['wizard', 6]] as const) {
      const d = deriveSheet(sheet((s) => { s.classes = levels([cls, 1]) }), facts())
      expect(d.hitPoints.max).toBe(expected)
    }
  })

  it('later levels take the fixed value (Fixed Hit Points by Class) + Con', () => {
    const d = deriveSheet(sheet((s) => { s.baseScores.con = 12; s.classes = levels(['fighter', 3]) }), facts())
    expect(d.hitPoints.max).toBe(10 + 1 + 2 * (6 + 1))
  })

  it('rolled levels use the roll, and each level gains at least 1', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.con = 6 // −2
      s.classes = [{ class: ref('wizard'), level: 3, hitPointRolls: [1, 6] }]
    }), facts())
    // L1: 6 − 2 = 4; L2: 1 − 2 → 1; L3: 6 − 2 = 4.
    expect(d.hitPoints.max).toBe(9)
  })

  it('a second class gains no level 1 maximum, and its rolls count from its first level', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = [
        { class: ref('fighter'), level: 1, hitPointRolls: [] },
        { class: ref('wizard'), level: 2, hitPointRolls: [3] }, // L1 of wizard rolled 3, L2 fixed 4
      ]
    }), facts())
    expect(d.hitPoints.max).toBe(10 + 3 + 4)
  })

  it('per-level adjustments scale with level; current HP follows the maximum', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = levels(['fighter', 4])
      s.adjustments = [{ target: 'hpPerLevel', value: 2, note: 'Tough' }]
      s.play.damage = 5
      s.play.tempHitPoints = 3
    }), facts())
    expect(d.hitPoints).toEqual({ max: 10 + 3 * 6 + 8, current: 10 + 3 * 6 + 8 - 5, temp: 3 })
  })
})

describe('spellcasting', () => {
  it('save DC is 8 + ability + PB, attack is ability + PB, per class', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.int = 16
      s.baseScores.cha = 12
      s.classes = levels(['wizard', 4], ['sorcerer', 1]) // level 5, PB +3
    }), facts())
    expect(d.spellcasting.byClass).toEqual([
      expect.objectContaining({ className: 'Wizard', ability: 'int', saveDc: 14, attackBonus: 6 }),
      expect.objectContaining({ className: 'Sorcerer', ability: 'cha', saveDc: 12, attackBonus: 4 }),
    ])
    expect(d.spellcasting.slots).toEqual([4, 3, 2])
  })

  it('a single Paladin uses half its level, rounded up (Paladin Features)', () => {
    const slots = (level: number) => deriveSheet(sheet((s) => { s.classes = levels(['paladin', level]) }), facts()).spellcasting.slots
    expect(slots(1)).toEqual([2])
    expect(slots(5)).toEqual([4, 2])
    expect(slots(9)).toEqual([4, 3, 2])
    expect(slots(17)).toEqual([4, 3, 3, 3, 1])
    expect(slots(20)).toEqual([4, 3, 3, 3, 2])
  })

  it('a full caster reads the table at its own level', () => {
    for (let level = 1; level <= 20; level++) {
      const d = deriveSheet(sheet((s) => { s.classes = levels(['wizard', level]) }), facts())
      expect(d.spellcasting.slots).toEqual(SPELL_SLOTS[level - 1])
    }
  })

  it('Pact Magic is its own pool, never added into the slots', () => {
    const d = deriveSheet(sheet((s) => { s.classes = levels(['warlock', 11], ['wizard', 2]) }), facts())
    expect(d.spellcasting.pactMagic).toEqual({ slots: 3, slotLevel: 5 })
    expect(d.spellcasting.slots).toEqual([3])
  })

  it('a class with no Spellcasting adds nothing', () => {
    const d = deriveSheet(sheet((s) => { s.classes = levels(['fighter', 10]) }), facts())
    expect(d.spellcasting).toEqual({ byClass: [], slots: [] })
  })
})

describe('size, speed and carrying', () => {
  it('Strength × 15, double to drag, from the species’ size', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.str = 15
      s.species = ref('dwarf')
      s.equipment = [
        { item: ref('plate', 'equipment'), quantity: 1, equipped: true, attuned: false },
        { item: ref('rope', 'equipment'), quantity: 2, equipped: false, attuned: false },
      ]
    }), facts(DWARF))
    expect(d.carrying).toEqual({ capacity: 225, dragLiftPush: 450, carried: 75, overCapacity: false })
    expect(d.speed).toBe(30)
  })

  it('a species with two sizes takes the sheet’s choice', () => {
    const d = deriveSheet(sheet((s) => { s.species = ref('human'); s.size = 'small' }), facts(HUMAN))
    expect(d.size).toBe('small')
  })
})

describe('what it cannot know, it says', () => {
  it('unresolved refs are reported and left out of the numbers', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = [{ class: ref('artificer'), level: 3, hitPointRolls: [] }]
      s.species = ref('kobold')
      s.equipment = wear('mithral-plate')
    }), facts())
    expect(d.unresolved).toEqual(['class rules:artificer', 'item rules:equipment/mithral-plate', 'species rules:kobold'])
    expect(d.armorClass.basis).toBe('Unarmored')
  })

  it('an empty sheet derives without throwing', () => {
    const d = deriveSheet(emptySheet(), facts())
    expect(d).toMatchObject({ level: 0, proficiencyBonus: 2, initiative: 0, hitPoints: { max: 0 }, unresolved: [] })
    expect(d.armorClass.value).toBe(10)
  })
})

describe('every number is the sum of its parts', () => {
  const total = (parts: { value: number }[]) => parts.reduce((n, p) => n + p.value, 0)

  const cases: [string, Sheet, ResolvedFacts][] = [
    ['empty', emptySheet(), facts()],
    ['a level 3 dwarf cleric in breastplate and shield, with bonuses', sheet((s) => {
      s.baseScores = { str: 13, dex: 16, con: 14, int: 8, wis: 15, cha: 12 }
      s.abilityIncreases = [{ ability: 'wis', amount: 2, source: 'Acolyte' }, { ability: 'wis', amount: 2, source: 'ASI' }]
      s.classes = [{ class: ref('cleric'), level: 3, hitPointRolls: [7, null] }]
      s.species = ref('dwarf')
      s.skillProficiencies = ['insight', 'perception']
      s.skillExpertise = ['perception']
      s.equipment = wear('breastplate', 'shield')
      s.adjustments = [
        { target: 'hpPerLevel', value: 1, note: 'Dwarven Toughness' },
        { target: 'ac', value: 1, note: 'Ring of Protection' },
        { target: 'allSaves', value: 1, note: 'Ring of Protection' },
        { target: 'initiative', value: 2, note: 'Alert' },
        { target: 'speed', value: -40, note: 'Slowed' },
        { target: 'passivePerception', value: 5, note: 'Observant' },
        { target: 'spellSaveDc', value: 1, note: 'Amulet' },
      ]
    }), facts(DWARF)],
    ['a monk / barbarian at Con 3, so levels floor at 1 hit point', sheet((s) => {
      s.baseScores.con = 3
      s.classes = levels(['monk', 2], ['barbarian', 2])
    }), facts()],
    ['plate below its Strength, warlock / paladin', sheet((s) => {
      s.baseScores.str = 10
      s.classes = levels(['paladin', 2], ['warlock', 3])
      s.equipment = wear('plate-plus-1', 'shield')
    }), facts(HUMAN)],
  ]

  it.each(cases)('%s', (_name, s, f) => {
    const d = deriveSheet(s, f)
    expect(total(d.armorClass.parts)).toBe(d.armorClass.value)
    expect(total(d.breakdown.hitPointMax)).toBe(d.hitPoints.max)
    expect(total(d.breakdown.initiative)).toBe(d.initiative)
    expect(total(d.breakdown.speed)).toBe(d.speed)
    expect(total(d.breakdown.passivePerception)).toBe(d.passivePerception)
    expect(total(d.breakdown.proficiencyBonus)).toBe(d.proficiencyBonus)
    for (const a of Object.values(d.abilities)) expect(total(a.parts)).toBe(a.score)
    for (const c of Object.values(d.savingThrows)) expect(total(c.parts)).toBe(c.modifier)
    for (const k of Object.values(d.skills)) expect(total(k.parts)).toBe(k.modifier)
    for (const c of d.spellcasting.byClass) {
      expect(total(c.saveDcParts)).toBe(c.saveDc)
      expect(total(c.attackParts)).toBe(c.attackBonus)
    }
  })

  it('reads as the design says: "AC 16 = Scale Mail 14 + Dex 0 + Shield 2"', () => {
    const scaleMail: ItemFacts = { name: 'Scale Mail', weight: 45,
      armor: { category: 'medium', base: 14, addsDex: true, dexCap: 2, stealthDisadvantage: true } }
    const f = facts()
    ;(f.items as Map<string, ItemFacts>).set(refKey(ref('scale-mail', 'equipment')), scaleMail)
    const d = deriveSheet(sheet((s) => { s.equipment = wear('scale-mail', 'shield') }), f)
    expect(d.armorClass.parts).toEqual([
      { label: 'Scale Mail', value: 14 },
      { label: 'Dexterity (medium armour: max +2)', value: 0 },
      { label: 'Shield', value: 2 },
    ])
  })

  it('hit points name the die, Constitution and each bonus by its note', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.con = 14
      s.classes = [{ class: ref('cleric'), level: 3, hitPointRolls: [7] }]
      s.adjustments = [{ target: 'hpPerLevel', value: 1, note: 'Dwarven Toughness' }]
    }), facts(DWARF))
    expect(d.breakdown.hitPointMax).toEqual([
      { label: 'Cleric level 1 (d8 maximum)', value: 8 },
      { label: 'Cleric levels 2–3 (d8: 7 + 5)', value: 12 },
      { label: 'Constitution (+2 × 3)', value: 6 },
      { label: 'Dwarven Toughness (+1 × 3)', value: 3 },
    ])
    expect(d.hitPoints.max).toBe(29)
  })

  it('an increase stopped at its maximum says so, and counts only what it added', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.wis = 19
      s.abilityIncreases = [{ ability: 'wis', amount: 2, source: 'ASI (4)' }]
    }), facts())
    expect(d.abilities.wis.parts).toEqual([
      { label: 'Base score', value: 19 },
      { label: 'ASI (4) (+2, stopped at 20)', value: 1 },
    ])
  })
})

describe('feats and species traits the derivation applies itself', () => {
  it('Alert adds the Proficiency Bonus to Initiative, and says so', () => {
    const d = deriveSheet(sheet((s) => {
      s.baseScores.dex = 14
      s.classes = levels(['rogue', 5])
      s.feats = [ref('alert')]
    }), facts())
    expect(d.initiative).toBe(2 + 3)
    expect(d.breakdown.initiative).toContainEqual({ label: 'Alert (Proficiency Bonus)', value: 3 })
  })

  it('Defense adds 1 in armour and nothing unarmoured', () => {
    const armoured = deriveSheet(sheet((s) => { s.feats = [ref('defense')]; s.equipment = wear('leather') }), facts())
    expect(armoured.armorClass.value).toBe(11 + 0 + 1)
    const bare = deriveSheet(sheet((s) => { s.feats = [ref('defense')] }), facts())
    expect(bare.armorClass.value).toBe(10)
  })

  it('Dwarven Toughness comes from the species, +1 per level', () => {
    const d = deriveSheet(sheet((s) => {
      s.classes = levels(['fighter', 3])
      s.species = ref('dwarf')
    }), facts(DWARF))
    expect(d.breakdown.hitPointMax).toContainEqual({ label: 'Dwarven Toughness (+1 × 3)', value: 3 })
    // …but not when the species did not resolve: left out, as everything unresolved is.
    const unresolved = deriveSheet(sheet((s) => { s.classes = levels(['fighter', 3]); s.species = ref('dwarf') }), facts())
    expect(unresolved.breakdown.hitPointMax.some((p) => p.label.startsWith('Dwarven'))).toBe(false)
  })

  it('a homebrew feat with an SRD slug for an id is not mistaken for the SRD one', () => {
    const d = deriveSheet(sheet((s) => { s.feats = [{ source: 'entity', id: 'alert' }] }), facts())
    expect(d.initiative).toBe(0)
  })
})
