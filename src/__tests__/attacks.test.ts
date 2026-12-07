import { deriveSheet } from '../derive'
import { isProficientWith, type WeaponAttack } from '../attacks'
import { attackSummary, formatDamageRoll } from '../format'
import { CLASS_WEAPON_TRAINING } from '../character-tables'
import { emptySheet, refKey, type Sheet, type SheetRef } from '../sheet'
import type { ClassFacts, ItemFacts, ResolvedFacts, WeaponFacts } from '../facts'

/**
 * Weapon attacks (T:1114), through `deriveSheet` as every reader gets them.
 * Weapon facts are written out as `itemFactsFromRules` produces them from the
 * imported entries (sheet-facts.test.ts covers that step).
 */

const ref = (id: string, kind = 'equipment'): SheetRef => ({ source: 'rules', id, kind })
const cls = (id: string): SheetRef => ({ source: 'rules', id })

const klass = (name: string, slug: string, hitDie: 6 | 8 | 10 | 12): ClassFacts => ({
  name, hitDie, savingThrows: [], caster: 'none', weaponTraining: CLASS_WEAPON_TRAINING[slug],
})
const CLASSES: Record<string, ClassFacts> = {
  fighter: klass('Fighter', 'fighter', 10),
  rogue: klass('Rogue', 'rogue', 8),
  monk: klass('Monk', 'monk', 8),
  wizard: klass('Wizard', 'wizard', 6),
  homebrew: { name: 'Homebrew', hitDie: 8, savingThrows: [], caster: 'none' },
}

const w = (f: Partial<WeaponFacts> & Pick<WeaponFacts, 'category' | 'damageDice' | 'damageType'>): WeaponFacts => ({
  type: 'melee', properties: [], ...f,
})
const ITEMS: Record<string, ItemFacts> = {
  longsword: { name: 'Longsword', weight: 3, weapon: w({ category: 'martial', damageDice: '1d8',
    damageType: 'slashing', properties: ['versatile'], versatileDice: '1d10', mastery: 'Sap' }) },
  rapier: { name: 'Rapier', weight: 2, weapon: w({ category: 'martial', damageDice: '1d8', damageType: 'piercing',
    properties: ['finesse'] }) },
  dagger: { name: 'Dagger', weight: 1, weapon: w({ category: 'simple', damageDice: '1d4', damageType: 'piercing',
    properties: ['finesse', 'light', 'thrown'], range: { normal: 20, long: 60 } }) },
  handaxe: { name: 'Handaxe', weight: 2, weapon: w({ category: 'simple', damageDice: '1d6', damageType: 'slashing',
    properties: ['light', 'thrown'], range: { normal: 20, long: 60 } }) },
  longbow: { name: 'Longbow', weight: 2, weapon: w({ category: 'martial', type: 'ranged', damageDice: '1d8',
    damageType: 'piercing', properties: ['ammunition', 'heavy', 'two-handed'], range: { normal: 150, long: 600 } }) },
  dart: { name: 'Dart', weight: 0.25, weapon: w({ category: 'simple', type: 'ranged', damageDice: '1d4',
    damageType: 'piercing', properties: ['finesse', 'thrown'], range: { normal: 20, long: 60 } }) },
  scimitar: { name: 'Scimitar', weight: 3, weapon: w({ category: 'martial', damageDice: '1d6', damageType: 'slashing',
    properties: ['finesse', 'light'] }) },
  glaive: { name: 'Glaive', weight: 6, weapon: w({ category: 'martial', damageDice: '1d10', damageType: 'slashing',
    properties: ['heavy', 'reach', 'two-handed'] }) },
  'longsword-plus-2': { name: 'Longsword (+2)', weight: 3, weaponBonus: 2, weapon: w({ category: 'martial',
    damageDice: '1d8', damageType: 'slashing', properties: ['versatile'], versatileDice: '1d10' }) },
  rope: { name: 'Rope', weight: 5 },
}

function facts(): ResolvedFacts {
  return {
    classes: new Map(Object.entries(CLASSES).map(([id, f]) => [refKey(cls(id)), f])),
    items: new Map(Object.entries(ITEMS).map(([id, f]) => [refKey(ref(id)), f])),
  }
}

/** A sheet: STR 16 (+3), DEX 14 (+2) unless changed; level 1 (Proficiency +2). */
function attacksOf(edit: (s: Sheet) => void, classes: [string, number][] = [['fighter', 1]]): WeaponAttack[] {
  const s = emptySheet()
  s.baseScores.str = 16
  s.baseScores.dex = 14
  s.classes = classes.map(([id, level]) => ({ class: cls(id), level, hitPointRolls: [] }))
  edit(s)
  return deriveSheet(s, facts()).attacks
}

const wield = (...ids: string[]) =>
  ids.map((id) => ({ item: ref(id), quantity: 1, equipped: true, attuned: false }))

const sum = (parts: { value: number }[]) => parts.reduce((n, p) => n + p.value, 0)

describe('weapon attacks', () => {
  it('a Longsword: Strength and Proficiency to hit, Strength to damage, and its two-handed dice', () => {
    const [a, ...rest] = attacksOf((s) => { s.equipment = wield('longsword') })
    expect(rest).toEqual([])
    expect(a).toMatchObject({
      itemKey: 'rules:equipment/longsword', name: 'Longsword', mode: 'melee', ability: 'str', proficient: true,
      attackBonus: 5, reach: 5, mastery: 'Sap',
      damage: { dice: '1d8', modifier: 3, type: 'slashing' },
      twoHanded: { dice: '1d10', modifier: 3, type: 'slashing' },
    })
    expect(a.attackParts).toEqual([{ label: 'Strength', value: 3 }, { label: 'Proficiency', value: 2 }])
    expect(a.range).toBeUndefined()
  })

  it('Finesse takes the better of Strength and Dexterity, for attack and damage alike', () => {
    const [dexFirst] = attacksOf((s) => { s.baseScores.str = 8; s.baseScores.dex = 18; s.equipment = wield('rapier') })
    expect(dexFirst).toMatchObject({ ability: 'dex', attackBonus: 6, damage: { modifier: 4 } })
    const [strFirst] = attacksOf((s) => { s.equipment = wield('rapier') })
    expect(strFirst).toMatchObject({ ability: 'str', attackBonus: 5, damage: { modifier: 3 } })
  })

  it('a Ranged weapon uses Dexterity, however strong the archer', () => {
    const [bow] = attacksOf((s) => { s.baseScores.str = 20; s.equipment = wield('longbow') })
    expect(bow).toMatchObject({ mode: 'ranged', ability: 'dex', attackBonus: 4, damage: { dice: '1d8', modifier: 2 },
      range: { normal: 150, long: 600 } })
    expect(bow.reach).toBeUndefined()
    expect(bow.twoHanded).toBeUndefined()
  })

  it('a thrown Melee weapon gives a melee and a thrown attack, both with its melee ability', () => {
    const attacks = attacksOf((s) => { s.baseScores.dex = 18; s.equipment = wield('handaxe') })
    expect(attacks.map((a) => [a.mode, a.ability, a.attackBonus])).toEqual([['melee', 'str', 5], ['thrown', 'str', 5]])
    expect(attacks[1].range).toEqual({ normal: 20, long: 60 })
    expect(attacks[1].reach).toBeUndefined()
  })

  it('a thrown Dagger is finesse either way; a Dart is a Ranged weapon only', () => {
    const daggers = attacksOf((s) => { s.baseScores.dex = 18; s.equipment = wield('dagger') })
    expect(daggers.map((a) => [a.mode, a.ability])).toEqual([['melee', 'dex'], ['thrown', 'dex']])
    expect(attacksOf((s) => { s.equipment = wield('dart') }).map((a) => a.mode)).toEqual(['ranged'])
  })

  it('Reach makes a melee attack’s reach 10 feet', () => {
    expect(attacksOf((s) => { s.equipment = wield('glaive') })[0].reach).toBe(10)
  })

  it('a +N weapon adds N to attack and damage rolls', () => {
    const [a] = attacksOf((s) => { s.equipment = wield('longsword-plus-2') })
    expect(a).toMatchObject({ attackBonus: 7, damage: { modifier: 5 }, twoHanded: { modifier: 5 } })
    expect(a.attackParts).toContainEqual({ label: 'Magic bonus', value: 2 })
  })

  it('a negative modifier lowers the damage too', () => {
    const [a] = attacksOf((s) => { s.baseScores.str = 8; s.equipment = wield('longsword') })
    expect(a.damage.modifier).toBe(-1)
    expect(formatDamageRoll(a.damage)).toBe('1d8 − 1')
  })

  it('only equipped weapons attack, one entry per weapon however many lines name it, in equipment order', () => {
    const attacks = attacksOf((s) => {
      s.equipment = [
        ...wield('longbow'),
        { item: ref('rapier'), quantity: 1, equipped: false, attuned: false },
        ...wield('rope', 'longsword', 'longsword'),
      ]
    })
    expect(attacks.map((a) => a.name)).toEqual(['Longbow', 'Longsword'])
  })

  it('every attack and damage number is exactly the sum of its parts', () => {
    const attacks = attacksOf((s) => {
      s.feats = [{ source: 'rules', id: 'archery' }]
      s.equipment = wield('longsword-plus-2', 'dagger', 'longbow', 'dart', 'glaive')
    }, [['fighter', 5]])
    for (const a of attacks) {
      expect(a.attackBonus).toBe(sum(a.attackParts))
      expect(a.damage.modifier).toBe(sum(a.damage.parts))
      if (a.twoHanded) expect(a.twoHanded.modifier).toBe(sum(a.twoHanded.parts))
    }
  })
})

describe('weapon proficiency', () => {
  it('a Fighter is proficient with Martial weapons; a Wizard is not, and adds no Proficiency', () => {
    expect(attacksOf((s) => { s.equipment = wield('longsword') })[0].proficient).toBe(true)
    const [a] = attacksOf((s) => { s.equipment = wield('longsword') }, [['wizard', 1]])
    expect(a).toMatchObject({ proficient: false, attackBonus: 3 })
    expect(attacksOf((s) => { s.equipment = wield('dagger') }, [['wizard', 1]])[0].proficient).toBe(true)
  })

  it('a Rogue: Martial weapons with Finesse or Light only; a Monk: with Light only', () => {
    const rogue = (id: string) => attacksOf((s) => { s.equipment = wield(id) }, [['rogue', 1]])[0].proficient
    expect([rogue('rapier'), rogue('scimitar'), rogue('longsword'), rogue('longbow')]).toEqual([true, true, false, false])
    const monk = (id: string) => attacksOf((s) => { s.equipment = wield(id) }, [['monk', 1]])[0].proficient
    expect([monk('scimitar'), monk('rapier'), monk('dagger')]).toEqual([true, false, true])
  })

  it('a class taken later gives only its multiclass proficiencies', () => {
    // A Wizard who takes a level of Fighter gains Martial weapons ...
    expect(attacksOf((s) => { s.equipment = wield('longsword') }, [['wizard', 1], ['fighter', 1]])[0].proficient)
      .toBe(true)
    // ... but a Wizard who takes a level of Rogue gains no weapons at all.
    expect(attacksOf((s) => { s.equipment = wield('rapier') }, [['wizard', 1], ['rogue', 1]])[0].proficient)
      .toBe(false)
    // A Rogue's Martial proficiency comes only from starting in it.
    expect(attacksOf((s) => { s.equipment = wield('rapier') }, [['rogue', 1]])[0].proficient).toBe(true)
  })

  it('a class the tables do not know gives no proficiency rather than a guessed one', () => {
    expect(attacksOf((s) => { s.equipment = wield('dagger') }, [['homebrew', 1]])[0].proficient).toBe(false)
  })

  it('isProficientWith reads a partial Martial training by property', () => {
    const scimitar = ITEMS.scimitar.weapon!
    expect(isProficientWith(scimitar, [{ simple: true, martial: ['light'] }])).toBe(true)
    expect(isProficientWith(scimitar, [{ simple: true, martial: false }])).toBe(false)
    expect(isProficientWith(scimitar, [])).toBe(false)
  })
})

describe('the Archery fighting style', () => {
  it('adds +2 to attack rolls with Ranged weapons, not to damage, and not to a thrown Melee weapon', () => {
    const attacks = attacksOf((s) => {
      s.feats = [{ source: 'rules', id: 'archery' }]
      s.equipment = wield('longbow', 'handaxe')
    })
    const bow = attacks.find((a) => a.name === 'Longbow')!
    expect(bow.attackBonus).toBe(6)
    expect(bow.attackParts).toContainEqual({ label: 'Archery', value: 2 })
    expect(bow.damage.modifier).toBe(2)
    for (const axe of attacks.filter((a) => a.name === 'Handaxe')) expect(axe.attackBonus).toBe(5)
  })
})

describe('attackSummary', () => {
  it('says each attack the way a card or an AI player reads it', () => {
    const [sword] = attacksOf((s) => { s.equipment = wield('longsword') })
    expect(attackSummary(sword)).toBe('Longsword, melee: +5 to hit, 1d8 + 3 slashing (1d10 + 3 two-handed)')
    const [, thrown] = attacksOf((s) => { s.equipment = wield('dagger') })
    expect(attackSummary(thrown)).toBe('Dagger, thrown (20/60 ft): +5 to hit, 1d4 + 3 piercing')
    const [glaive] = attacksOf((s) => { s.equipment = wield('glaive') }, [['wizard', 1]])
    expect(attackSummary(glaive)).toBe('Glaive, melee (reach 10 ft): +3 to hit, 1d10 + 3 slashing, not proficient')
  })

  it('a zero modifier prints the dice alone', () => {
    expect(formatDamageRoll({ dice: '1d6', modifier: 0 })).toBe('1d6')
  })
})
