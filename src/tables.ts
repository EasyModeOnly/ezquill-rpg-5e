/**
 * The 5e encounter-building tables, compatible with SRD 5.2 (the 2024 fifth-
 * edition rules).
 *
 * Checked against the SRD 5.2 PDF (T:963, 2026-12-01): every XP by challenge
 * rating and every XP budget per character below matches the SRD's
 * "Experience Points by Challenge Rating" and "XP Budget per Character"
 * tables. (They were first entered from knowledge of the rules, before a
 * licence-clean source was in hand; T:958 found one.)
 *
 * They are DATA, and this is the only place they live. Nothing else in the app
 * should hold a second copy of a CR's XP or a level's budget: a second copy is
 * how one of them silently disagrees with the other after a correction.
 */

/**
 * Every challenge rating the table defines. A string because three of them are
 * fractions, and a stored "1/4" reads back exactly where 0.25 invites a float
 * comparison (and 0.125 a rounding one). Parse anything else with
 * `parseChallengeRating`.
 */
export const CHALLENGE_RATINGS = [
  '0', '1/8', '1/4', '1/2',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
] as const

export type ChallengeRating = (typeof CHALLENGE_RATINGS)[number]

/**
 * Experience points by challenge rating.
 *
 * CR 0 is 10 XP here. Some CR 0 stat blocks give 0 XP because the creature has
 * no effective attacks, but that is a choice the STAT BLOCK makes, not the
 * table: a resolver that knows the creature can return 0 for it, and the table
 * stays what the rules print.
 */
export const XP_BY_CR: Readonly<Record<ChallengeRating, number>> = {
  '0': 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
}

export const DIFFICULTIES = ['low', 'moderate', 'high'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const MIN_LEVEL = 1
export const MAX_LEVEL = 20

/**
 * XP budget PER CHARACTER, by character level, for each difficulty. The
 * encounter's budget is the sum of this over every seated character.
 *
 * There is deliberately NO multiplier for the number of monsters. The 2014
 * method scaled total XP up by a factor for groups of creatures; the 2024 /
 * SRD 5.2 method dropped it, and the budget is compared against plain summed
 * XP. Adding one back would make every multi-monster encounter read a band too
 * hard. Do not "fix" this.
 *
 * Index 0 is level 1.
 */
export const XP_BUDGET_PER_CHARACTER: ReadonlyArray<Readonly<Record<Difficulty, number>>> = [
  { low: 50, moderate: 75, high: 100 }, // 1
  { low: 100, moderate: 150, high: 200 }, // 2
  { low: 150, moderate: 225, high: 400 }, // 3
  { low: 250, moderate: 375, high: 500 }, // 4
  { low: 500, moderate: 750, high: 1100 }, // 5
  { low: 600, moderate: 1000, high: 1400 }, // 6
  { low: 750, moderate: 1300, high: 1700 }, // 7
  { low: 1000, moderate: 1700, high: 2100 }, // 8
  { low: 1300, moderate: 2000, high: 2600 }, // 9
  { low: 1600, moderate: 2300, high: 3100 }, // 10
  { low: 1900, moderate: 2900, high: 4100 }, // 11
  { low: 2200, moderate: 3700, high: 4700 }, // 12
  { low: 2600, moderate: 4200, high: 5400 }, // 13
  { low: 2900, moderate: 4900, high: 6200 }, // 14
  { low: 3300, moderate: 5400, high: 7800 }, // 15
  { low: 3800, moderate: 6100, high: 9800 }, // 16
  { low: 4500, moderate: 7200, high: 11700 }, // 17
  { low: 5000, moderate: 8700, high: 14200 }, // 18
  { low: 5500, moderate: 10700, high: 17200 }, // 19
  { low: 6400, moderate: 13200, high: 22000 }, // 20
]

/**
 * Below this fraction of the LOW budget an encounter is rated "trivial".
 *
 * This one is NOT from the rules: SRD 5.2 names three difficulties and nothing
 * beneath Low. It is ezQuill's own line, so a GM sees that a lone goblin
 * against a level-10 party is not a "low" fight in any useful sense. Kept here,
 * beside the rules' numbers, so it is tuned in one place — but it is ours.
 */
export const TRIVIAL_FRACTION_OF_LOW = 0.5
