/**
 * The rules FACTS a sheet's derivation needs, resolved by the caller from
 * whatever its refs point at: an SRD rules entry, or a homebrew entity with
 * the same `data` shape (plan §3.6).
 *
 * `deriveSheet` takes these rather than fetching them, so it stays pure: the
 * sheet page, play mode and the AI each resolve the refs their own way (an
 * API call, a cached list, a server-side read) and then all compute the same
 * numbers. The `*FromRules` adapters read an entry as `cmd/rules-import`
 * shapes it (camelCase keys; see api/internal/core/rules/importer/open5e.go),
 * and return undefined for anything they cannot read, never a guess.
 */

import {
  ABILITIES,
  type Ability,
  CLASS_WEAPON_TRAINING,
  HIT_DICE,
  type HitDie,
  SIZES,
  type Size,
  SPELLCASTING_ABILITY,
  UNARMORED_DEFENSE,
  WEAPON_PROPERTIES,
  type WeaponProperty,
  type WeaponTraining,
} from './character-tables'

export type CasterType = 'none' | 'full' | 'half' | 'pact'

export interface ClassFacts {
  name: string
  hitDie: HitDie
  /** The two saving throws the class gives when it is the STARTING class. */
  savingThrows: Ability[]
  caster: CasterType
  spellcastingAbility?: Ability
  unarmoredDefense?: { ability: Ability; allowsShield: boolean }
  /**
   * Cantrips and prepared spells by class level (index 0 is level 1), from
   * the class table's "Cantrips" and "Prepared Spells" columns. Absent for a
   * class without them.
   */
  spellCounts?: { cantrips: number[]; prepared: number[] }
  /**
   * The weapons the class makes a character proficient with: `starting` when
   * it is the character's first class, `multiclass` when it is taken later.
   * Absent for a class the tables do not know (homebrew): no proficiency is
   * assumed for it.
   */
  weaponTraining?: { starting: WeaponTraining; multiclass: WeaponTraining }
}

export type ArmorCategory = 'light' | 'medium' | 'heavy' | 'shield'

export interface ArmorFacts {
  category: ArmorCategory
  /** The AC (a shield's +2 is its base). */
  base: number
  addsDex: boolean
  /** Medium armour's Dexterity cap (2). */
  dexCap?: number
  strengthRequired?: number
  stealthDisadvantage: boolean
}

/**
 * A weapon's statistics (SRD 5.2, "Weapons"). `damageDice` is as the entry
 * prints it: "1d8", or a flat "1" (the Blowgun).
 */
export interface WeaponFacts {
  category: 'simple' | 'martial'
  /**
   * Melee or Ranged, as the SRD's weapon table groups it. A thrown Melee
   * weapon (a Dagger) stays a Melee weapon; it gains a thrown attack.
   */
  type: 'melee' | 'ranged'
  damageDice: string
  damageType: string
  properties: WeaponProperty[]
  /** The Versatile property's two-handed dice ("1d10"). */
  versatileDice?: string
  /** Normal and long range in feet, for a Ranged weapon or a Thrown one. */
  range?: { normal: number; long: number }
  /** The weapon's mastery property ("Sap"), for whoever has Weapon Mastery. */
  mastery?: string
}

export interface ItemFacts {
  name: string
  /** Pounds, per item. */
  weight: number
  armor?: ArmorFacts
  /** A magic armour's or shield's bonus: the +1 of "Plate Armor (+1)". */
  armorBonus?: number
  weapon?: WeaponFacts
  /**
   * A magic weapon's bonus to attack and damage rolls: the +1 of "Dagger
   * (+1)". Named magic weapons whose bonus is in their prose only (a Holy
   * Avenger's +3) carry none: the derivation does not read prose.
   */
  weaponBonus?: number
}

export interface SpeciesFacts {
  name: string
  /** The sizes the species may be; the sheet's `size` picks when there are two. */
  sizes: Size[]
  speed: number
}

/** Everything a sheet's refs resolved to, keyed by `refKey`. */
export interface ResolvedFacts {
  classes: ReadonlyMap<string, ClassFacts>
  items: ReadonlyMap<string, ItemFacts>
  species?: SpeciesFacts
}

/** The part of a rules entry the adapters read (rules.service's RulesEntry fits). */
export interface EntryLike {
  slug: string
  name: string
  data: Record<string, unknown>
}

const isAbility = (v: unknown): v is Ability => (ABILITIES as readonly unknown[]).includes(v)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

const CASTER: Record<string, CasterType> = { NONE: 'none', FULL: 'full', HALF: 'half', PACT: 'pact' }

/** A class entry's facts; undefined when its hit die or caster type is unreadable. */
export function classFactsFromRules(entry: EntryLike): ClassFacts | undefined {
  const die = Number(String(entry.data.hitDie ?? '').replace(/^d/i, ''))
  if (!(HIT_DICE as readonly number[]).includes(die)) return undefined
  const caster = CASTER[String(entry.data.casterType ?? '').toUpperCase()]
  if (!caster) return undefined
  const saves = Array.isArray(entry.data.savingThrows) ? entry.data.savingThrows.filter(isAbility) : []
  const spellAbility = SPELLCASTING_ABILITY[entry.slug]
  const unarmored = UNARMORED_DEFENSE[entry.slug]
  const cantrips = columnOf(entry, 'Cantrips')
  const prepared = columnOf(entry, 'Prepared Spells')
  return {
    name: entry.name,
    hitDie: die as HitDie,
    savingThrows: saves,
    caster,
    ...(caster !== 'none' && spellAbility ? { spellcastingAbility: spellAbility } : {}),
    ...(unarmored ? { unarmoredDefense: unarmored } : {}),
    ...(prepared ? { spellCounts: { cantrips: cantrips ?? Array(20).fill(0), prepared } } : {}),
    ...(CLASS_WEAPON_TRAINING[entry.slug] ? { weaponTraining: CLASS_WEAPON_TRAINING[entry.slug] } : {}),
  }
}

/**
 * A class table column ("Cantrips") as twenty numbers, level 1 first, from
 * the feature that carries it (`column: [{level, value}]`). Undefined when the
 * class has no such column or any level is unreadable.
 */
function columnOf(entry: EntryLike, name: string): number[] | undefined {
  const features = Array.isArray(entry.data.features) ? (entry.data.features as Record<string, unknown>[]) : []
  const col = features.find((f) => f.name === name && Array.isArray(f.column))?.column as
    | { level?: unknown; value?: unknown }[]
    | undefined
  if (!col) return undefined
  const out = Array.from({ length: 20 }, (_, i) => {
    const row = col.find((r) => Number(r.level) === i + 1)
    const n = Number(String(row?.value ?? '').replace(/[^\d]/g, ''))
    return row && Number.isFinite(n) ? n : NaN
  })
  return out.some(Number.isNaN) ? undefined : out
}

/**
 * An equipment or magic item entry's facts. Armour is read from the embedded
 * `armor` object: a Shield is the one with base 2 and no Dexterity; heavy
 * armour adds no Dexterity; medium caps it; light adds all of it.
 */
export function itemFactsFromRules(entry: EntryLike): ItemFacts {
  const facts: ItemFacts = { name: entry.name, weight: num(entry.data.weight) ?? 0 }
  const a = entry.data.armor
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    const armor = a as Record<string, unknown>
    const base = num(armor.acBase)
    if (base !== undefined) {
      const addsDex = armor.acAddDexmod === true
      const dexCap = num(armor.acCapDexmod)
      const isShield = /\bshield\b/i.test(entry.name) && !addsDex && base <= 3
      facts.armor = {
        category: isShield ? 'shield' : !addsDex ? 'heavy' : dexCap !== undefined ? 'medium' : 'light',
        base,
        addsDex,
        ...(dexCap !== undefined ? { dexCap } : {}),
        ...(num(armor.strengthScoreRequired) !== undefined ? { strengthRequired: num(armor.strengthScoreRequired) } : {}),
        stealthDisadvantage: armor.grantsStealthDisadvantage === true,
      }
      const bonus = magicBonus(entry.name)
      if (bonus) facts.armorBonus = bonus
    }
  }
  const weapon = weaponFactsFrom(entry)
  if (weapon) {
    facts.weapon = weapon
    const bonus = magicBonus(entry.name)
    if (bonus) facts.weaponBonus = bonus
  }
  return facts
}

/** The +N in a magic item's name: "Plate Armor (+1)", "+2 Scimitar". */
function magicBonus(name: string): number | undefined {
  const m = /\(\+([1-3])\)|^\+([1-3])\s/.exec(name)
  return m ? Number(m[1] ?? m[2]) : undefined
}

const DICE = /^\d+(d\d+)?$/i

/**
 * A weapon from the entry's embedded `weapon` object (`cmd/rules-import`
 * folds Open5e's weapon record and its property assignments into it).
 * Undefined when its category, dice or damage type is unreadable.
 *
 * The data has no Melee/Ranged field: `range` is set on a thrown Dagger too.
 * A Ranged weapon is one that takes Ammunition, plus the Dart, the SRD's one
 * Ranged weapon thrown rather than fired, which only its name tells apart
 * (as a Shield is told apart above).
 */
function weaponFactsFrom(entry: EntryLike): WeaponFacts | undefined {
  const w = entry.data.weapon
  if (!w || typeof w !== 'object' || Array.isArray(w)) return undefined
  const weapon = w as Record<string, unknown>
  const damageDice = String(weapon.damageDice ?? '').trim().toLowerCase()
  const damageType = String(weapon.damageType ?? '').trim().toLowerCase()
  if (typeof weapon.isSimple !== 'boolean' || !DICE.test(damageDice) || !damageType) return undefined

  const properties: WeaponProperty[] = []
  let versatileDice: string | undefined
  let mastery: string | undefined
  for (const p of Array.isArray(weapon.properties) ? (weapon.properties as Record<string, unknown>[]) : []) {
    const slug = String(p?.slug ?? '')
    if (slug.endsWith('-mastery')) {
      mastery = String(p.name ?? '') || undefined
      continue
    }
    const name = slug.replace(/-wp$/, '') as WeaponProperty
    if (!(WEAPON_PROPERTIES as readonly string[]).includes(name)) continue
    properties.push(name)
    if (name === 'versatile') {
      const dice = String(p.detail ?? '').trim().toLowerCase()
      if (DICE.test(dice)) versatileDice = dice
    }
  }

  const ranged = properties.includes('ammunition') || /\bdart\b/i.test(entry.name)
  const normal = num(weapon.range)
  const long = num(weapon.longRange)
  return {
    category: weapon.isSimple ? 'simple' : 'martial',
    type: ranged ? 'ranged' : 'melee',
    damageDice,
    damageType,
    properties,
    ...(versatileDice ? { versatileDice } : {}),
    ...(normal && normal > 0 ? { range: { normal, long: long && long > normal ? long : normal } } : {}),
    ...(mastery ? { mastery } : {}),
  }
}

/**
 * A species entry's facts, from its Size and Speed traits ("Medium (about
 * 4–5 feet tall)", "Medium or Small", "30 feet"). Undefined when either is
 * unreadable.
 */
export function speciesFactsFromRules(entry: EntryLike): SpeciesFacts | undefined {
  const traits = Array.isArray(entry.data.traits) ? (entry.data.traits as Record<string, unknown>[]) : []
  const trait = (type: string) =>
    traits.find((t) => String(t.type ?? '').toUpperCase() === type || String(t.name ?? '').toUpperCase() === type)
  // Heights in parentheses are dropped: "Medium (about 4–7 feet tall) or
  // Small (about 2–4 feet tall)" is the sizes Medium and Small.
  const sizeText = String(trait('SIZE')?.desc ?? '').toLowerCase().replace(/\([^)]*\)/g, '')
  const sizes = SIZES.filter((s) => new RegExp(`\\b${s}\\b`).test(sizeText))
  const speed = /(\d+)\s*feet/i.exec(String(trait('SPEED')?.desc ?? ''))
  if (sizes.length === 0 || !speed) return undefined
  return { name: entry.name, sizes, speed: Number(speed[1]) }
}
