/**
 * THE derivation of a 5e character sheet (epic E:77, task T:963): a stored
 * sheet's choices, plus the rules facts its refs resolve to, in; every number
 * on the sheet out. Ability modifiers, proficiency bonus, saves, skills,
 * initiative, AC, hit points, speed, passive Perception, spellcasting DC and
 * attack, spell slots (multiclass and Pact Magic), carrying capacity, and
 * each equipped weapon's attacks (`./attacks`).
 *
 * It is the ONLY place those numbers are computed. The sheet, play mode and
 * the AI co-DM all call it, so they cannot disagree, and nothing stores its
 * output (see `./sheet` for why).
 *
 * Pure: no I/O, no React, no clock, no randomness. The rules it applies are
 * SRD 5.2's; the tables are in `./character-tables`, and the sentence of the
 * SRD each step follows is quoted beside it.
 *
 * What it cannot know, it says. A ref with no resolved facts is reported in
 * `unresolved` and left out of the numbers it would have changed, rather than
 * guessed at: an AC of 10 that is really "the armour did not load" must look
 * different from an AC of 10.
 */

import {
  ABILITIES,
  ABILITY_NAMES,
  type Ability,
  CARRY_PER_STRENGTH,
  FEAT_EFFECTS,
  SPECIES_EFFECTS,
  type HitDie,
  MAX_CHARACTER_LEVEL,
  PACT_MAGIC,
  SKILL_ABILITY,
  SKILLS,
  type Size,
  type Skill,
  SPELL_SLOTS,
  abilityModifier,
  fixedHitPoints,
  proficiencyBonusFor,
} from './character-tables'
import { deriveAttacks, type EquippedWeapon, type WeaponAttack } from './attacks'
import type { ArmorFacts, ClassFacts, ItemFacts, ResolvedFacts } from './facts'
import { type AdjustmentTarget, type Sheet, refKey } from './sheet'

/**
 * One term of a number's sum: "Scale Mail 14", "Dexterity +0", "Alert +2".
 * Every number with a breakdown is EXACTLY the sum of its parts (the tests
 * hold every derivation to that), so the sheet's "why is this 16?" is the
 * calculation itself, not a second account of it that could drift.
 */
export interface Part {
  label: string
  value: number
}

export interface AbilityResult {
  score: number
  modifier: number
  /** The score's parts: the base, then each increase as far as it got. */
  parts: Part[]
}

export interface CheckResult {
  modifier: number
  proficient: boolean
  parts: Part[]
}

export interface SkillResult {
  ability: Ability
  modifier: number
  proficiency: 'none' | 'proficient' | 'expertise'
  parts: Part[]
}

/**
 * Armour worn without proficiency is NOT checked: armour proficiencies are not
 * on the sheet yet (they come with the builder, T:965).
 */
export interface ArmorClassResult {
  value: number
  /** How it was reached: "Chain Mail + Shield", "Unarmored Defense (Barbarian)", "Unarmored". */
  basis: string
  stealthDisadvantage: boolean
  /** Heavy armour worn below its Strength requirement: Speed drops by 10 feet. */
  strengthShortfall: boolean
  parts: Part[]
}

export interface SpellcastingResult {
  /** One per class with Spellcasting or Pact Magic, in the sheet's class order. */
  byClass: {
    classKey: string
    className: string
    ability: Ability
    saveDc: number
    attackBonus: number
    saveDcParts: Part[]
    attackParts: Part[]
  }[]
  /** Spell slots per spell level from Spellcasting (index 0 is level 1); empty without it. */
  slots: number[]
  pactMagic?: { slots: number; slotLevel: number }
}

export interface DerivedSheet {
  level: number
  proficiencyBonus: number
  abilities: Record<Ability, AbilityResult>
  savingThrows: Record<Ability, CheckResult>
  skills: Record<Skill, SkillResult>
  initiative: number
  armorClass: ArmorClassResult
  hitPoints: { max: number; current: number; temp: number }
  /** Hit Point Dice by die size, as the multiclassing rules track them. */
  hitDice: { die: HitDie; count: number }[]
  speed: number
  size: Size
  passivePerception: number
  spellcasting: SpellcastingResult
  carrying: { capacity: number; dragLiftPush: number; carried: number; overCapacity: boolean }
  /** Each equipped weapon's attacks, in equipment order (T:1114). */
  attacks: WeaponAttack[]
  /** Refs the facts did not resolve, and other things the numbers could not account for. */
  unresolved: string[]
  /** The parts of the numbers that are not records of their own (each sums exactly). */
  breakdown: {
    proficiencyBonus: Part[]
    initiative: Part[]
    hitPointMax: Part[]
    speed: Part[]
    passivePerception: Part[]
  }
}

/** A bonus shows under its own note (D:50 §3), or as "Bonus" when it has none. */
const adjustmentParts = (sheet: Sheet, target: AdjustmentTarget): Part[] =>
  sheet.adjustments.filter((a) => a.target === target).map((a) => ({ label: a.note.trim() || 'Bonus', value: a.value }))

const sum = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0)

const signed = (n: number) => (n < 0 ? `\u2212${-n}` : `+${n}`)

/**
 * Ability scores: the base plus each increase, an increase stopping at its
 * own maximum (20 unless it says otherwise, as an Epic Boon's 30 does).
 * Applied in order, so two increases that together pass 20 stop at 20.
 */
function abilityScores(sheet: Sheet): Record<Ability, AbilityResult> {
  const scores = { ...sheet.baseScores }
  const parts = Object.fromEntries(
    ABILITIES.map((a) => [a, [{ label: 'Base score', value: sheet.baseScores[a] }]])
  ) as Record<Ability, Part[]>
  for (const inc of sheet.abilityIncreases) {
    const cap = inc.max ?? 20
    const before = scores[inc.ability]
    scores[inc.ability] = Math.max(before, Math.min(cap, before + inc.amount))
    const gained = scores[inc.ability] - before
    const source = inc.source.trim() || 'Increase'
    parts[inc.ability].push({
      label: gained === inc.amount ? source : `${source} (${signed(inc.amount)}, stopped at ${cap})`,
      value: gained,
    })
  }
  return Object.fromEntries(
    ABILITIES.map((a) => [a, { score: scores[a], modifier: abilityModifier(scores[a]), parts: parts[a] }])
  ) as Record<Ability, AbilityResult>
}

export function deriveSheet(sheet: Sheet, facts: ResolvedFacts): DerivedSheet {
  const unresolved: string[] = []

  // "Your Proficiency Bonus is based on your total character level, not your
  // level in a particular class."
  const level = Math.min(MAX_CHARACTER_LEVEL, sheet.classes.reduce((n, c) => n + c.level, 0))
  const pb = proficiencyBonusFor(Math.max(1, level))
  const abilities = abilityScores(sheet)
  const mod = (a: Ability) => abilities[a].modifier

  const classes: { facts: ClassFacts; key: string; level: number; rolls: (number | null)[] }[] = []
  for (const c of sheet.classes) {
    const key = refKey(c.class)
    const f = facts.classes.get(key)
    if (f) classes.push({ facts: f, key, level: c.level, rolls: c.hitPointRolls })
    else unresolved.push(`class ${key}`)
  }
  const starting = sheet.classes.length > 0 ? facts.classes.get(refKey(sheet.classes[0].class)) : undefined
  // The starting class's FIRST entry: what it alone gives (level 1 hit
  // points, saving throws, its full weapon proficiencies) is given once.
  const startingClassKey = sheet.classes.length > 0 ? refKey(sheet.classes[0].class) : undefined
  const isStarting = (c: (typeof classes)[number]) =>
    c.key === startingClassKey && c === classes.find((x) => x.key === startingClassKey)

  // Saving throws: the STARTING class's two ("When you gain your first level
  // in a class other than your initial class, you gain only some of the new
  // class's starting proficiencies"; saving throws are not among them), plus
  // any a feat added.
  const saveProficient = new Set<Ability>([...(starting?.savingThrows ?? []), ...sheet.extraSaveProficiencies])
  const savingThrows = Object.fromEntries(
    ABILITIES.map((a) => {
      const proficient = saveProficient.has(a)
      const parts: Part[] = [
        { label: ABILITY_NAMES[a], value: mod(a) },
        ...(proficient ? [{ label: 'Proficiency', value: pb }] : []),
        ...adjustmentParts(sheet, 'allSaves'),
        ...adjustmentParts(sheet, `save:${a}`),
      ]
      return [a, { proficient, modifier: sum(parts), parts }]
    })
  ) as Record<Ability, CheckResult>

  // Skills: ability modifier, plus the Proficiency Bonus if proficient, twice
  // it with Expertise.
  const proficientSkills = new Set(sheet.skillProficiencies)
  const expertSkills = new Set(sheet.skillExpertise)
  const skills = Object.fromEntries(
    SKILLS.map((s) => {
      const ability = SKILL_ABILITY[s]
      const proficiency: SkillResult['proficiency'] = expertSkills.has(s)
        ? 'expertise'
        : proficientSkills.has(s)
          ? 'proficient'
          : 'none'
      const parts: Part[] = [
        { label: ABILITY_NAMES[ability], value: mod(ability) },
        ...(proficiency === 'expertise'
          ? [{ label: 'Expertise (twice Proficiency)', value: 2 * pb }]
          : proficiency === 'proficient'
            ? [{ label: 'Proficiency', value: pb }]
            : []),
        ...adjustmentParts(sheet, `skill:${s}`),
      ]
      return [s, { ability, proficiency, modifier: sum(parts), parts }]
    })
  ) as Record<Skill, SkillResult>

  // "Passive Perception = 10 + Wisdom (Perception) check modifier."
  const passiveParts: Part[] = [
    { label: 'Base', value: 10 },
    { label: 'Perception', value: skills.perception.modifier },
    ...adjustmentParts(sheet, 'passivePerception'),
  ]
  const passivePerception = sum(passiveParts)

  // "Initiative. Write your Dexterity modifier."
  // Feats the derivation applies itself (FEAT_EFFECTS): only SRD refs, by slug.
  const featEffects = sheet.feats
    .filter((f) => f.source === 'rules' && FEAT_EFFECTS[f.id])
    .map((f) => ({ slug: f.id, ...FEAT_EFFECTS[f.id] }))
  const featName = (slug: string) => slug.charAt(0).toUpperCase() + slug.slice(1)
  const initiativeParts: Part[] = [
    { label: 'Dexterity', value: mod('dex') },
    ...featEffects
      .filter((e) => e.initiativeProficiency)
      .map((e) => ({ label: `${featName(e.slug)} (Proficiency Bonus)`, value: pb })),
    ...adjustmentParts(sheet, 'initiative'),
  ]
  const initiative = sum(initiativeParts)

  // Equipment.
  const items: { key: string; facts: ItemFacts; quantity: number; equipped: boolean }[] = []
  for (const line of sheet.equipment) {
    const key = refKey(line.item)
    const f = facts.items.get(key)
    if (f) items.push({ key, facts: f, quantity: line.quantity, equipped: line.equipped })
    else unresolved.push(`item ${key}`)
  }

  const armoredParts: Part[] = featEffects
    .filter((e) => e.armoredAc)
    .map((e) => ({ label: featName(e.slug), value: e.armoredAc as number }))
  const armorClass = deriveArmorClass(
    items,
    classes.map((c) => c.facts),
    abilities,
    adjustmentParts(sheet, 'ac'),
    armoredParts
  )

  // Hit points. Level 1: the starting class's die maximum + Con. Every level
  // after: a roll or the fixed value, + Con, "minimum of 1". The current Con
  // modifier is used for every level, which is what the rules do when it
  // changes ("increase all the numbers on your character sheet").
  //
  // The breakdown keeps the dice and Constitution apart: a class's part is
  // its die values, and Constitution's is what it actually added once each
  // level's "minimum of 1" applied, so the parts still sum exactly.
  const con = mod('con')
  const hpParts: Part[] = []
  let conGained = 0
  let conLevels = 0
  for (const c of classes) {
    const first = isStarting(c)
    const later: number[] = []
    for (let i = 0; i < c.level; i++) {
      let gained: number
      if (first && i === 0) {
        gained = c.facts.hitDie
        hpParts.push({ label: `${c.facts.name} level 1 (d${c.facts.hitDie} maximum)`, value: gained })
      } else {
        const roll = c.rolls[first ? i - 1 : i]
        gained = typeof roll === 'number' ? Math.min(c.facts.hitDie, Math.max(1, roll)) : fixedHitPoints(c.facts.hitDie)
        later.push(gained)
      }
      conGained += Math.max(1, gained + con) - gained
      conLevels++
    }
    if (later.length > 0) {
      const from = first ? 2 : 1
      const span = later.length === 1 ? `level ${from}` : `levels ${from}\u2013${from + later.length - 1}`
      hpParts.push({ label: `${c.facts.name} ${span} (d${c.facts.hitDie}: ${later.join(' + ')})`, value: later.reduce((n, v) => n + v, 0) })
    }
  }
  if (conLevels > 0) hpParts.push({ label: `Constitution (${signed(con)} \u00d7 ${conLevels})`, value: conGained })
  // A species trait that adds hit points per level (SPECIES_EFFECTS), only
  // once the species resolved: an unresolved one is left out everywhere.
  const speciesEffect =
    sheet.species?.source === 'rules' && facts.species ? SPECIES_EFFECTS[sheet.species.id] : undefined
  const perLevel = [
    ...(speciesEffect?.hpPerLevel ? [speciesEffect.hpPerLevel] : []),
    ...adjustmentParts(sheet, 'hpPerLevel'),
  ]
  for (const p of perLevel) {
    hpParts.push({ label: `${p.label} (${signed(p.value)} \u00d7 ${level})`, value: p.value * level })
  }
  hpParts.push(...adjustmentParts(sheet, 'hpMax'))
  const floor = level > 0 ? 1 : 0
  if (sum(hpParts) < floor) hpParts.push({ label: 'Minimum', value: floor - sum(hpParts) })
  const hpMax = sum(hpParts)

  // "If you are a level 5 Cleric / level 5 Paladin … you have five d8 Hit
  // Dice and five d10 Hit Dice."
  const diceBySize = new Map<HitDie, number>()
  for (const c of classes) diceBySize.set(c.facts.hitDie, (diceBySize.get(c.facts.hitDie) ?? 0) + c.level)
  const hitDice = [...diceBySize.entries()].sort((a, b) => b[0] - a[0]).map(([die, count]) => ({ die, count }))

  // Size and speed come from the species; a heavy armour worn short of its
  // Strength requirement costs 10 feet.
  let size: Size = 'medium'
  const speedParts: Part[] = []
  if (sheet.species && facts.species) {
    const sp = facts.species
    size = sheet.size && sp.sizes.includes(sheet.size) ? sheet.size : sp.sizes[0]
    speedParts.push({ label: sp.name, value: sp.speed })
  } else {
    if (sheet.species) unresolved.push(`species ${refKey(sheet.species)}`)
    speedParts.push({ label: 'No species yet', value: 30 })
  }
  if (armorClass.strengthShortfall) speedParts.push({ label: 'Heavy armour below its Strength', value: -10 })
  speedParts.push(...adjustmentParts(sheet, 'speed'))
  if (sum(speedParts) < 0) speedParts.push({ label: 'Not below 0', value: -sum(speedParts) })
  const speed = sum(speedParts)

  const spellcasting = deriveSpellcasting(classes, abilities, pb, adjustmentParts(sheet, 'spellSaveDc'),
    adjustmentParts(sheet, 'spellAttack'))

  // Weapon attacks: equipped weapons only ("Worn or wielded"). A class gives
  // its full weapon proficiencies as the starting class and only its
  // multiclass ones otherwise.
  const weapons: EquippedWeapon[] = items
    .filter((i) => i.equipped && i.facts.weapon)
    .map((i) => ({
      itemKey: i.key,
      name: i.facts.name,
      weapon: i.facts.weapon!,
      ...(i.facts.weaponBonus ? { bonus: i.facts.weaponBonus } : {}),
    }))
  const attacks = deriveAttacks(weapons, {
    abilities,
    proficiencyBonus: pb,
    training: classes.flatMap((c) => {
      const t = c.facts.weaponTraining
      return t ? [isStarting(c) ? t.starting : t.multiclass] : []
    }),
    rangedAttackParts: featEffects
      .filter((e) => e.rangedWeaponAttack)
      .map((e) => ({ label: featName(e.slug), value: e.rangedWeaponAttack as number })),
  })

  // Carrying Capacity: Strength × the size's multiplier; drag, lift or push
  // twice that.
  const perStr = CARRY_PER_STRENGTH[size]
  const capacity = abilities.str.score * perStr
  const carried = items.reduce((n, i) => n + i.facts.weight * i.quantity, 0)

  return {
    level,
    proficiencyBonus: pb,
    abilities,
    savingThrows,
    skills,
    initiative,
    armorClass,
    hitPoints: {
      max: hpMax,
      current: Math.max(0, hpMax - sheet.play.damage),
      temp: sheet.play.tempHitPoints,
    },
    hitDice,
    speed,
    size,
    passivePerception,
    spellcasting,
    carrying: { capacity, dragLiftPush: capacity * 2, carried, overCapacity: carried > capacity },
    attacks,
    unresolved,
    breakdown: {
      proficiencyBonus: [{ label: `Character level ${Math.max(1, level)}`, value: pb }],
      initiative: initiativeParts,
      hitPointMax: hpParts,
      speed: speedParts,
      passivePerception: passiveParts,
    },
  }
}

/**
 * Armor Class. "If you have multiple ways to calculate your Armor Class, you
 * can benefit from only one at a time", so every way the character qualifies
 * for is computed and the best is taken:
 *
 *  - unarmoured: 10 + Dex;
 *  - each class's Unarmored Defense, while wearing no armour (the Monk's also
 *    needs no Shield);
 *  - the equipped body armour: its base, plus Dex as it allows.
 *
 * A Shield's +2 is added to whichever way allows it. Two suits equipped at
 * once is not a state the rules have, so the better one counts.
 */
function deriveArmorClass(
  items: { facts: ItemFacts; equipped: boolean }[],
  classes: ClassFacts[],
  abilities: Record<Ability, AbilityResult>,
  adjustments: Part[],
  /** Bonuses that apply only while wearing armour (the Defense feat). */
  armoredParts: Part[] = []
): ArmorClassResult {
  const dex = abilities.dex.modifier
  const equippedArmor = items.filter((i) => i.equipped && i.facts.armor)
  const shield = equippedArmor
    .filter((i) => i.facts.armor!.category === 'shield')
    .sort((a, b) => shieldValue(b.facts) - shieldValue(a.facts))[0]
  const suits = equippedArmor.filter((i) => i.facts.armor!.category !== 'shield')

  type Way = { parts: Part[]; basis: string; stealth: boolean; shortfall: boolean; allowsShield: boolean }
  // A suit's way carries armoredParts; the unarmoured ways never do.
  const ways: Way[] = []
  const dexterity: Part = { label: 'Dexterity', value: dex }
  if (suits.length === 0) {
    ways.push({ parts: [{ label: 'Unarmored', value: 10 }, dexterity], basis: 'Unarmored', stealth: false,
      shortfall: false, allowsShield: true })
    for (const c of classes) {
      if (!c.unarmoredDefense) continue
      const { ability, allowsShield } = c.unarmoredDefense
      if (!allowsShield && shield) continue
      ways.push({
        parts: [
          { label: `Unarmored Defense (${c.name})`, value: 10 },
          dexterity,
          { label: ABILITY_NAMES[ability], value: abilities[ability].modifier },
        ],
        basis: `Unarmored Defense (${c.name})`,
        stealth: false,
        shortfall: false,
        allowsShield,
      })
    }
  }
  for (const s of suits) {
    const a = s.facts.armor as ArmorFacts
    const parts: Part[] = [{ label: s.facts.name, value: a.base }]
    if (a.addsDex) {
      parts.push(a.dexCap !== undefined
        ? { label: `Dexterity (${a.category} armour: max ${signed(a.dexCap)})`, value: Math.min(dex, a.dexCap) }
        : dexterity)
    }
    if (s.facts.armorBonus) parts.push({ label: 'Magic bonus', value: s.facts.armorBonus })
    parts.push(...armoredParts)
    ways.push({
      parts,
      basis: s.facts.name,
      stealth: a.stealthDisadvantage,
      shortfall: a.strengthRequired !== undefined && abilities.str.score < a.strengthRequired,
      allowsShield: true,
    })
  }

  const withShield = (w: Way) => sum(w.parts) + (w.allowsShield && shield ? shieldValue(shield.facts) : 0)
  const best = ways.reduce((a, b) => (withShield(b) > withShield(a) ? b : a))
  const shieldCounts = best.allowsShield && shield
  const parts = [
    ...best.parts,
    ...(shieldCounts ? [{ label: shield.facts.name, value: shieldValue(shield.facts) }] : []),
    ...adjustments,
  ]
  return {
    value: sum(parts),
    basis: shieldCounts ? `${best.basis} + ${shield.facts.name}` : best.basis,
    stealthDisadvantage: best.stealth,
    strengthShortfall: best.shortfall,
    parts,
  }
}

const shieldValue = (f: ItemFacts) => (f.armor?.base ?? 0) + (f.armorBonus ?? 0)

/**
 * Spellcasting. Each class's save DC and attack use that class's ability
 * ("Each spell you prepare is associated with one of your classes, and you
 * use the spellcasting ability of that class"):
 *
 *   Spell save DC = 8 + spellcasting ability modifier + Proficiency Bonus
 *   Spell attack bonus = spellcasting ability modifier + Proficiency Bonus
 *
 * Slots: "all your levels in the Bard, Cleric, Druid, Sorcerer, and Wizard
 * classes" plus "half your levels (round up) in the Paladin and Ranger
 * classes", looked up in the Multiclass Spellcaster table. That is also a
 * single-class caster's own table (see SPELL_SLOTS). Pact Magic is its own
 * pool by Warlock level, never added in.
 */
function deriveSpellcasting(
  classes: { facts: ClassFacts; key: string; level: number }[],
  abilities: Record<Ability, AbilityResult>,
  pb: number,
  dcAdjustments: Part[],
  attackAdjustments: Part[]
): SpellcastingResult {
  const byClass: SpellcastingResult['byClass'] = []
  let casterLevel = 0
  let pactLevel = 0
  for (const c of classes) {
    const f = c.facts
    if (f.caster === 'none' || !f.spellcastingAbility) continue
    const ability: Part = { label: ABILITY_NAMES[f.spellcastingAbility], value: abilities[f.spellcastingAbility].modifier }
    const proficiency: Part = { label: 'Proficiency', value: pb }
    const saveDcParts = [{ label: 'Base', value: 8 }, ability, proficiency, ...dcAdjustments]
    const attackParts = [ability, proficiency, ...attackAdjustments]
    byClass.push({
      classKey: c.key,
      className: f.name,
      ability: f.spellcastingAbility,
      saveDc: sum(saveDcParts),
      attackBonus: sum(attackParts),
      saveDcParts,
      attackParts,
    })
    if (f.caster === 'full') casterLevel += c.level
    else if (f.caster === 'half') casterLevel += Math.ceil(c.level / 2)
    else if (f.caster === 'pact') pactLevel += c.level
  }
  const slots = casterLevel > 0 ? [...SPELL_SLOTS[Math.min(MAX_CHARACTER_LEVEL, casterLevel) - 1]] : []
  return {
    byClass,
    slots,
    ...(pactLevel > 0 ? { pactMagic: { ...PACT_MAGIC[Math.min(MAX_CHARACTER_LEVEL, pactLevel) - 1] } } : {}),
  }
}
