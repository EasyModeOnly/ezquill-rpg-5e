/**
 * Weapon attacks (ezquill T:1114): each equipped weapon's attack bonus and
 * damage, from the sheet's choices and the weapon's rules facts. Part of the
 * derivation, so never stored (E:77): `deriveSheet` calls this and returns
 * the result as `attacks`, which is what a character card, the GM's seat view
 * and an AI player read.
 *
 * SRD 5.2, "Making an Attack" and "Weapons":
 *
 *  - Attack bonus = the ability modifier + the Proficiency Bonus if proficient
 *    with the weapon. Damage = the weapon's dice + the same ability modifier.
 *  - "A melee attack with a weapon uses Strength"; "a ranged attack with a
 *    weapon uses Dexterity".
 *  - Finesse: "you use your choice of your Strength or Dexterity modifier for
 *    the attack and damage rolls", and the sheet takes the better one.
 *  - Thrown: "you can throw the weapon to make a ranged attack … If the weapon
 *    is a Melee weapon, use the same ability modifier for the attack and
 *    damage rolls that you use for a melee attack with that weapon."
 *  - Versatile: the damage in parentheses "when the weapon is used with two
 *    hands to make a melee attack", offered beside the one-handed roll.
 *  - A +N magic weapon adds N to attack and damage rolls.
 *
 * Every number is the exact sum of its parts, as everywhere in `./derive`.
 */

import { ABILITY_NAMES, type Ability, type WeaponTraining } from './character-tables'
import type { AbilityResult, Part } from './derive'
import type { WeaponFacts } from './facts'

export type AttackMode = 'melee' | 'ranged' | 'thrown'

/** A damage roll: dice plus a flat modifier, of one damage type. */
export interface DamageRoll {
  /** As the weapon prints it: "1d8", or a flat "1". */
  dice: string
  /** The flat part, which is exactly the sum of `parts`. */
  modifier: number
  /** Lower case, as the rules entries name it: "slashing". */
  type: string
  parts: Part[]
}

export interface WeaponAttack {
  /** The equipment line's `refKey`, so a card can tie the attack to the item. */
  itemKey: string
  name: string
  mode: AttackMode
  ability: Ability
  proficient: boolean
  attackBonus: number
  attackParts: Part[]
  damage: DamageRoll
  /** A Versatile weapon's melee damage with two hands. */
  twoHanded?: DamageRoll
  /** Melee only: 5 feet, or 10 with the Reach property. */
  reach?: number
  /** Ranged and thrown: normal and long range in feet. */
  range?: { normal: number; long: number }
  /** The weapon's properties, for the card to name ("finesse", "light"). */
  properties: WeaponFacts['properties']
  mastery?: string
}

/** One equipped weapon, as `deriveSheet` resolved it. */
export interface EquippedWeapon {
  itemKey: string
  name: string
  weapon: WeaponFacts
  /** The +N of a magic weapon. */
  bonus?: number
}

export interface AttackContext {
  abilities: Record<Ability, AbilityResult>
  proficiencyBonus: number
  /** Every class's weapon training that applies to this character. */
  training: WeaponTraining[]
  /** Bonuses to attack rolls with Ranged weapons (the Archery fighting style). */
  rangedAttackParts: Part[]
}

/** Whether any of the character's training covers this weapon. */
export function isProficientWith(weapon: WeaponFacts, training: readonly WeaponTraining[]): boolean {
  return training.some((t) => {
    if (weapon.category === 'simple') return t.simple
    if (t.martial === true || t.martial === false) return t.martial
    return t.martial.some((p) => weapon.properties.includes(p))
  })
}

/**
 * The ability an attack uses. Finesse takes the better of Strength and
 * Dexterity (Strength on a tie, which changes no number).
 */
function abilityFor(weapon: WeaponFacts, abilities: Record<Ability, AbilityResult>): Ability {
  if (weapon.properties.includes('finesse')) {
    return abilities.dex.modifier > abilities.str.modifier ? 'dex' : 'str'
  }
  // A thrown Melee weapon keeps its melee ability: Strength.
  return weapon.type === 'ranged' ? 'dex' : 'str'
}

/**
 * The attacks a set of equipped weapons gives: one per way each can be used.
 * A Melee weapon gives a melee attack, and a thrown one too if it has the
 * Thrown property; a Ranged weapon gives a ranged attack. A weapon listed on
 * two equipment lines is attacked with once.
 */
export function deriveAttacks(weapons: readonly EquippedWeapon[], ctx: AttackContext): WeaponAttack[] {
  const seen = new Set<string>()
  const out: WeaponAttack[] = []
  for (const w of weapons) {
    if (seen.has(w.itemKey)) continue
    seen.add(w.itemKey)
    const modes: AttackMode[] =
      w.weapon.type === 'ranged' ? ['ranged'] : w.weapon.properties.includes('thrown') ? ['melee', 'thrown'] : ['melee']
    for (const mode of modes) out.push(attackWith(w, mode, ctx))
  }
  return out
}

const sum = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0)

function attackWith(w: EquippedWeapon, mode: AttackMode, ctx: AttackContext): WeaponAttack {
  const { weapon } = w
  const ability = abilityFor(weapon, ctx.abilities)
  const abilityPart: Part = { label: ABILITY_NAMES[ability], value: ctx.abilities[ability].modifier }
  const magic: Part[] = w.bonus ? [{ label: 'Magic bonus', value: w.bonus }] : []
  const proficient = isProficientWith(weapon, ctx.training)

  const attackParts: Part[] = [
    abilityPart,
    ...(proficient ? [{ label: 'Proficiency', value: ctx.proficiencyBonus }] : []),
    ...magic,
    // Only a Ranged WEAPON: a thrown Dagger is a ranged attack with a Melee weapon.
    ...(weapon.type === 'ranged' ? ctx.rangedAttackParts : []),
  ]
  const damageParts: Part[] = [abilityPart, ...magic]
  const roll = (dice: string): DamageRoll => ({
    dice,
    modifier: sum(damageParts),
    type: weapon.damageType,
    parts: damageParts,
  })

  return {
    itemKey: w.itemKey,
    name: w.name,
    mode,
    ability,
    proficient,
    attackBonus: sum(attackParts),
    attackParts,
    damage: roll(weapon.damageDice),
    ...(mode === 'melee' && weapon.versatileDice ? { twoHanded: roll(weapon.versatileDice) } : {}),
    ...(mode === 'melee' ? { reach: weapon.properties.includes('reach') ? 10 : 5 } : {}),
    ...(mode !== 'melee' && weapon.range ? { range: weapon.range } : {}),
    properties: weapon.properties,
    ...(weapon.mastery ? { mastery: weapon.mastery } : {}),
  }
}
