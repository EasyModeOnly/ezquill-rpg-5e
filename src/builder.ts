/**
 * The character builder's model (epic E:77, T:965; D:50 §2): what a person
 * has chosen so far, the sheet those choices make, and what is still missing.
 *
 * Pure. The builder page keeps `BuilderChoices` in state, shows
 * `deriveSheet(buildSheet(choices))` as its live summary, and enables Create
 * once `builderProblems` is empty. The sheet it writes is a stored sheet
 * (`./sheet`), so it holds choices only, as every sheet does.
 *
 * Starting above level 1 walks the level-ups (DEC:260 answer 9): the level 1
 * sheet, then `applyLevelUp` once per level in the chosen class, with the
 * fixed hit point value each time and the subclass, ASIs and Epic Boon the
 * person picked, so a character built at 5 is exactly one levelled up four
 * times. It adds "Starting Equipment at Higher Levels": the table's gold,
 * with its 1d10 rolled here; its magic items are the GM's to give.
 */

import { ABILITIES, type Ability, SKILLS, type Size, type Skill } from './character-tables'
import {
  BACKGROUND_BUILD,
  CLASS_BUILD,
  type EquipmentPackage,
  POINT_BUY_BUDGET,
  POINT_BUY_COST,
  SPECIES_BUILD,
  STANDARD_ARRAY,
} from './builder-tables'
import { emptySheet, type EquipmentLine, type Sheet, type SheetRef } from './sheet'
import { deriveSheet, type DerivedSheet } from './derive'
import type { ClassFacts } from './facts'
import { applyLevelUp, higherLevelStart, levelUpProblems, type LevelUpChoice } from './level-up'

export type ScoreMethod = 'standard' | 'pointBuy' | 'roll' | 'typed'

/** The background's increase: +2 to one and +1 to another, or +1 to all three. */
export type BackgroundIncrease = { mode: 'twoOne'; plusTwo?: Ability; plusOne?: Ability } | { mode: 'oneEach' }

export interface BuilderChoices {
  classSlug?: string
  classSkills: Skill[]
  classTools: string[]
  /** The Fighter's Fighting Style feat (CLASS_BUILD levelOneFeat). */
  classFeat?: string
  backgroundSlug?: string
  backgroundTools: string[]
  speciesSlug?: string
  /** Only for a species with two sizes; the caller passes the sizes it allows. */
  size?: Size
  speciesSkills: Skill[]
  /** Versatile's Origin feat. */
  speciesFeat?: string
  /** Two besides Common. */
  languages: string[]
  scoreMethod: ScoreMethod
  /** Unassigned is undefined; the standard array assigns each number once. */
  baseScores: Partial<Record<Ability, number>>
  /** Six sets of four d6, when the scores were rolled in the app. */
  rolls: number[][]
  increase: BackgroundIncrease
  classPackage?: 'A' | 'B' | 'C'
  backgroundPackage?: 'A' | 'B' | 'C'
  /** A package's "of your choice" items, keyed by `packageChoiceKey`. */
  packageChoices: Record<string, string>
  /** 1 to 20. Above 1, `levelUps[i]` is what level i + 2 brought. */
  startingLevel: number
  levelUps: LevelUpChoice[]
  /** The 1d10 of "Starting Equipment at Higher Levels", once rolled. */
  higherLevelRoll?: number
  /** SRD spell slugs from the class's list: cantrips, and level 1+ spells prepared. */
  cantrips: string[]
  preparedSpells: string[]
}

/** How many cantrips and prepared spells the class table gives at a class level, and the highest spell level castable. */
export interface SpellNeeds {
  cantrips: number
  prepared: number
  maxSpellLevel: number
}

/**
 * What the Spells step asks for, from the class's facts (its table's columns)
 * and the highest slot the derived sheet has. Undefined for a class without
 * spells, or before its facts load.
 */
export function spellNeedsFor(
  facts: ClassFacts | undefined,
  classLevel: number,
  derived: Pick<DerivedSheet, 'spellcasting'> | null
): SpellNeeds | undefined {
  if (!facts?.spellCounts || classLevel < 1) return undefined
  const i = Math.min(20, classLevel) - 1
  const slots = derived?.spellcasting.slots ?? []
  const maxSpellLevel = Math.max(slots.length, derived?.spellcasting.pactMagic?.slotLevel ?? 0)
  return { cantrips: facts.spellCounts.cantrips[i], prepared: facts.spellCounts.prepared[i], maxSpellLevel }
}

export function emptyChoices(): BuilderChoices {
  return {
    classSkills: [],
    classTools: [],
    backgroundTools: [],
    speciesSkills: [],
    languages: [],
    scoreMethod: 'standard',
    baseScores: {},
    rolls: [],
    increase: { mode: 'twoOne' },
    packageChoices: {},
    startingLevel: 1,
    levelUps: [],
    cantrips: [],
    preparedSpells: [],
  }
}

/** The level-up choice for each level above 1, sized to the starting level. */
export function levelUpsFor(c: BuilderChoices): LevelUpChoice[] {
  return Array.from({ length: Math.max(0, c.startingLevel - 1) }, (_, i) => ({
    ...(c.levelUps[i] ?? { hitPoints: null }),
    classSlug: c.classSlug,
    hitPoints: null,
  }))
}

const NO_FACTS = { classes: new Map(), items: new Map() }

/** The level 1 sheet and each level after it, in order: [level 1, level 2, …]. */
function sheetsByLevel(c: BuilderChoices): Sheet[] {
  const out = [buildLevelOne(c)]
  if (!c.classSlug) return out
  for (const choice of levelUpsFor(c)) out.push(applyLevelUp(out[out.length - 1], choice))
  return out
}

export const packageChoiceKey = (source: 'class' | 'background', pkg: string, index: number) =>
  `${source}:${pkg}:${index}`

const rules = (id: string, kind?: string): SheetRef => ({ source: 'rules', id, ...(kind ? { kind } : {}) })
const label = (slug: string) =>
  slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

/** The skills granted without a choice (the background's two), for disabling them elsewhere. */
export function grantedSkills(c: BuilderChoices): Skill[] {
  return c.backgroundSlug ? [...(BACKGROUND_BUILD[c.backgroundSlug]?.skills ?? [])] : []
}

export function pointBuySpent(scores: Partial<Record<Ability, number>>): number {
  return ABILITIES.reduce((n, a) => n + (POINT_BUY_COST[scores[a] ?? 8] ?? 0), 0)
}

/** A 4d6 ability roll's total: its highest three dice. */
export const rollTotal = (dice: readonly number[]) =>
  [...dice].sort((a, b) => b - a).slice(0, 3).reduce((n, d) => n + d, 0)

function packageOf(source: 'class' | 'background', slug: string | undefined, key: string | undefined) {
  if (!slug || !key) return undefined
  const table = source === 'class' ? CLASS_BUILD[slug]?.equipment : BACKGROUND_BUILD[slug]?.equipment
  return table?.find((p) => p.key === key)
}

/** The sheet the choices make, at the starting level. Fields not chosen yet are simply absent. */
export function buildSheet(c: BuilderChoices): Sheet {
  const sheets = sheetsByLevel(c)
  const sheet = sheets[sheets.length - 1]
  if (c.classSlug) {
    const cls = rules(c.classSlug)
    sheet.spells = [...c.cantrips, ...c.preparedSpells].map((slug) => ({ spell: rules(slug), class: cls, prepared: true }))
  }
  const extra = higherLevelStart(c.startingLevel)
  if (extra && c.classSlug) {
    sheet.coins = { ...sheet.coins, gp: sheet.coins.gp + extra.gp + (c.higherLevelRoll ?? 0) * extra.rollTimes }
  }
  return sheet
}

function buildLevelOne(c: BuilderChoices): Sheet {
  const sheet = emptySheet()
  const cls = c.classSlug ? CLASS_BUILD[c.classSlug] : undefined
  const bg = c.backgroundSlug ? BACKGROUND_BUILD[c.backgroundSlug] : undefined

  if (c.classSlug) sheet.classes = [{ class: rules(c.classSlug), level: 1, hitPointRolls: [] }]
  if (c.speciesSlug) sheet.species = rules(c.speciesSlug)
  if (c.size) sheet.size = c.size
  if (c.backgroundSlug) sheet.background = rules(c.backgroundSlug)

  for (const a of ABILITIES) sheet.baseScores[a] = c.baseScores[a] ?? 10
  if (c.scoreMethod === 'roll') sheet.abilityRolls = c.rolls.map((r) => [...r])

  if (bg && c.backgroundSlug) {
    const source = label(c.backgroundSlug)
    if (c.increase.mode === 'oneEach') {
      sheet.abilityIncreases = bg.abilities.map((ability) => ({ ability, amount: 1, source }))
    } else {
      if (c.increase.plusTwo) sheet.abilityIncreases.push({ ability: c.increase.plusTwo, amount: 2, source })
      if (c.increase.plusOne) sheet.abilityIncreases.push({ ability: c.increase.plusOne, amount: 1, source })
    }
  }

  const skills = new Set<Skill>([...grantedSkills(c), ...c.classSkills, ...c.speciesSkills])
  sheet.skillProficiencies = SKILLS.filter((s) => skills.has(s))

  sheet.feats = [bg?.feat.slug, c.speciesFeat, c.classFeat].filter((f): f is string => !!f).map((f) => rules(f))
  sheet.toolProficiencies = [...new Set([...(cls?.tools.fixed ?? []), ...c.classTools, ...(bg?.tools.fixed ?? []),
    ...c.backgroundTools])]
  sheet.languages = ['Common', ...c.languages.filter((l) => l !== 'Common')]

  // Equipment: both packages' items, one line per slug (two packages' Daggers
  // are one stack), armour worn.
  const lines = new Map<string, EquipmentLine>()
  const add = (slug: string, quantity: number, equipped: boolean) => {
    const line = lines.get(slug)
    if (line) {
      line.quantity += quantity
      line.equipped = line.equipped || equipped
    } else {
      lines.set(slug, { item: rules(slug, 'equipment'), quantity, equipped, attuned: false })
    }
  }
  const take = (source: 'class' | 'background', pkg: EquipmentPackage | undefined) => {
    if (!pkg) return
    for (const i of pkg.items) add(i.slug, i.quantity, i.equipped === true)
    pkg.choices.forEach((_, index) => {
      const picked = c.packageChoices[packageChoiceKey(source, pkg.key, index)]
      if (picked) add(picked, 1, false)
    })
    sheet.otherGear.push(...pkg.other.map((o) => ({ ...o })))
    sheet.coins.gp += pkg.gp
  }
  take('class', packageOf('class', c.classSlug, c.classPackage))
  take('background', packageOf('background', c.backgroundSlug, c.backgroundPackage))
  sheet.equipment = [...lines.values()]
  return sheet
}

export type BuilderStep = 'class' | 'origin' | 'scores' | 'details' | 'equipment' | 'spells'

export interface BuilderProblem {
  step: BuilderStep
  message: string
}

/**
 * What is still missing or wrong, by step. Empty means the character can be
 * created. `speciesSizes` is what the chosen species allows (from its rules
 * entry); `name` is the identity's, asked for at Details.
 */
export function builderProblems(
  c: BuilderChoices,
  speciesSizes: readonly Size[],
  name: string,
  spells?: SpellNeeds
): BuilderProblem[] {
  const out: BuilderProblem[] = []
  const say = (step: BuilderStep, message: string) => out.push({ step, message })
  const cls = c.classSlug ? CLASS_BUILD[c.classSlug] : undefined
  const bg = c.backgroundSlug ? BACKGROUND_BUILD[c.backgroundSlug] : undefined
  const sp = c.speciesSlug ? SPECIES_BUILD[c.speciesSlug] : undefined
  const granted = new Set(grantedSkills(c))

  if (!cls) say('class', 'Choose a class.')
  else {
    if (c.classSkills.length !== cls.skills.count) say('class', `Choose ${cls.skills.count} skills.`)
    if (c.classSkills.some((s) => granted.has(s))) say('class', 'A class skill repeats one your background gives; choose another.')
    if (cls.tools.choose && c.classTools.length !== cls.tools.choose.count) {
      say('class', `Choose ${cls.tools.choose.count} tool ${cls.tools.choose.count === 1 ? 'proficiency' : 'proficiencies'}.`)
    }
    if (cls.levelOneFeat && !c.classFeat) say('class', `Choose a ${cls.levelOneFeat.category} feat.`)
  }

  if (!bg) say('origin', 'Choose a background.')
  else if (bg.tools.choose && c.backgroundTools.length !== bg.tools.choose.count) {
    say('origin', 'Choose your background’s tool proficiency.')
  }
  if (!c.speciesSlug) say('origin', 'Choose a species.')
  else {
    if (speciesSizes.length > 1 && (!c.size || !speciesSizes.includes(c.size))) say('origin', 'Choose a size.')
    if (sp?.skillChoice && c.speciesSkills.length !== sp.skillChoice.count) say('origin', `Choose your ${sp.skillChoice.trait} skill.`)
    const taken = new Set([...granted, ...c.classSkills])
    if (c.speciesSkills.some((s) => taken.has(s))) say('origin', `Your ${sp?.skillChoice?.trait ?? 'species'} skill is one you already have; choose another.`)
    if (sp?.originFeat && !c.speciesFeat) say('origin', `Choose your ${sp.originFeat.trait} Origin feat.`)
  }
  if (c.languages.filter((l) => l !== 'Common').length !== 2) say('origin', 'Choose two languages besides Common.')

  const assigned = ABILITIES.map((a) => c.baseScores[a])
  if (assigned.some((v) => v === undefined)) say('scores', 'Give every ability a score.')
  else if (c.scoreMethod === 'standard') {
    const sorted = [...(assigned as number[])].sort((a, b) => b - a)
    if (sorted.join() !== STANDARD_ARRAY.join()) say('scores', 'Use each number of the standard array once.')
  } else if (c.scoreMethod === 'pointBuy') {
    if (assigned.some((v) => (v as number) < 8 || (v as number) > 15)) say('scores', 'Point buy scores run from 8 to 15.')
    else if (pointBuySpent(c.baseScores) > POINT_BUY_BUDGET) say('scores', `That spends more than ${POINT_BUY_BUDGET} points.`)
  } else if (assigned.some((v) => !Number.isInteger(v) || (v as number) < 3 || (v as number) > 18)) {
    say('scores', 'Rolled scores run from 3 to 18.')
  }
  if (c.scoreMethod === 'roll' && c.rolls.length !== 6) say('scores', 'Roll the six scores.')
  if (bg && c.increase.mode === 'twoOne') {
    const { plusTwo, plusOne } = c.increase
    if (!plusTwo || !plusOne) say('scores', 'Choose where your background’s +2 and +1 go.')
    else if (plusTwo === plusOne) say('scores', 'The +2 and the +1 go to two different abilities.')
    else if (!bg.abilities.includes(plusTwo) || !bg.abilities.includes(plusOne)) {
      say('scores', 'Your background raises only the abilities it names.')
    }
  }

  // Each level above 1 asks what that level asks, of the sheet as it stands then.
  if (cls && c.startingLevel > 1) {
    const sheets = sheetsByLevel(c)
    levelUpsFor(c).forEach((choice, i) => {
      const before = sheets[i]
      const scores = Object.fromEntries(
        Object.entries(deriveSheet(before, NO_FACTS).abilities).map(([a, r]) => [a, r.score])
      ) as Record<Ability, number>
      for (const m of levelUpProblems(before, choice, scores)) say('class', `Level ${i + 2}: ${m}`)
    })
    const extra = higherLevelStart(c.startingLevel)
    if (extra && extra.rollTimes > 0 && !c.higherLevelRoll) say('equipment', 'Roll the 1d10 for your higher-level starting gold.')
  }

  if (spells) {
    if (c.cantrips.length !== spells.cantrips) {
      say('spells', `Choose ${spells.cantrips} ${spells.cantrips === 1 ? 'cantrip' : 'cantrips'} (${c.cantrips.length} chosen).`)
    }
    if (c.preparedSpells.length !== spells.prepared) {
      say('spells', `Prepare ${spells.prepared} ${spells.prepared === 1 ? 'spell' : 'spells'} (${c.preparedSpells.length} chosen).`)
    }
  }

  if (!name.trim()) say('details', 'Give the character a name.')

  if (!cls || !bg) say('equipment', 'Choose a class and a background first: each brings its own equipment.')
  if (cls && !c.classPackage) say('equipment', 'Choose your class’s starting equipment.')
  if (bg && !c.backgroundPackage) say('equipment', 'Choose your background’s starting equipment.')
  for (const [source, slug, key] of [
    ['class', c.classSlug, c.classPackage],
    ['background', c.backgroundSlug, c.backgroundPackage],
  ] as const) {
    const pkg = packageOf(source, slug, key)
    pkg?.choices.forEach((choice, i) => {
      if (!c.packageChoices[packageChoiceKey(source, pkg.key, i)]) say('equipment', `Choose: ${choice.label}.`)
    })
  }
  return out
}
