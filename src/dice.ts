/**
 * Dice (T:967, design D:50 §9): the notation, the roll and its record.
 *
 * NOTATION. Terms joined by + and -: a number (`5`), or dice `NdM` with N
 * optional (`d20` is `1d20`), `d%` for d100, and an optional keep or drop:
 * `kh3` / `k3` keep the highest 3, `kl1` keep the lowest 1, `dl1` drop the
 * lowest 1, `dh1` drop the highest 1. So `4d6kh3` is an ability score,
 * `2d6+3` a weapon's damage, `1d20+5` a check. Case and spaces do not matter.
 *
 * ADVANTAGE AND DISADVANTAGE are a mode, not notation, because they are about
 * the d20 and nothing else: the first lone `1d20` term becomes `2d20kh1`
 * (advantage) or `2d20kl1` (disadvantage). A roll with no lone d20 ignores the
 * mode, and its record says it was ignored rather than claiming it applied.
 *
 * RANDOMNESS is the platform's `crypto.getRandomValues`, never `Math.random`,
 * with rejection sampling so no face is favoured (`cryptoDie`). Every roll
 * takes a `die` for tests.
 *
 * LIMITS keep a typo from freezing the tab: at most 100 dice in a term,
 * 1,000 sides, 20 terms.
 */

export const MAX_DICE = 100
export const MAX_SIDES = 1000
export const MAX_TERMS = 20

export type RollMode = 'normal' | 'advantage' | 'disadvantage'

export type Keep = { which: 'highest' | 'lowest'; count: number }

export type DiceTerm =
  | { kind: 'dice'; sign: 1 | -1; count: number; sides: number; keep?: Keep }
  | { kind: 'number'; sign: 1 | -1; value: number }

export type Parsed = { ok: true; terms: DiceTerm[] } | { ok: false; error: string }

/** A fair roll of one die with `sides` faces: 1 to `sides`. */
export type Die = (sides: number) => number

/**
 * One fair die from the platform's cryptographic source. A 32-bit draw is
 * rejected above the largest multiple of `sides`, so every face is equally
 * likely; at most 1,000 sides the rejection is vanishingly rare.
 */
export function cryptoDie(sides: number): number {
  if (!Number.isInteger(sides) || sides < 1 || sides > 2 ** 32) throw new RangeError(`no die has ${sides} sides`)
  const range = 2 ** 32
  const limit = range - (range % sides)
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return (buf[0] % sides) + 1
  }
}

const TERM = /^(\d*)d(\d+|%)(?:(kh|kl|k|dh|dl)(\d+))?$/

export function parseDice(text: string): Parsed {
  const src = text.replace(/\s+/g, '').toLowerCase()
  if (!src) return { ok: false, error: 'Type some dice, like 1d20+5.' }
  const parts = src.match(/[+-]?[^+-]+/g)
  // Anything the split dropped (a trailing or doubled sign) is not notation.
  if (!parts || parts.join('') !== src || /[+-]$/.test(src)) return { ok: false, error: `“${text.trim()}” isn’t dice notation.` }
  if (parts.length > MAX_TERMS) return { ok: false, error: `At most ${MAX_TERMS} terms in one roll.` }
  const terms: DiceTerm[] = []
  for (const raw of parts) {
    const sign: 1 | -1 = raw.startsWith('-') ? -1 : 1
    const body = raw.replace(/^[+-]/, '')
    if (/^\d+$/.test(body)) {
      terms.push({ kind: 'number', sign, value: Number(body) })
      continue
    }
    const m = TERM.exec(body)
    if (!m) return { ok: false, error: `“${body}” isn’t dice notation.` }
    const count = m[1] === '' ? 1 : Number(m[1])
    const sides = m[2] === '%' ? 100 : Number(m[2])
    if (count < 1) return { ok: false, error: 'Roll at least one die.' }
    if (count > MAX_DICE) return { ok: false, error: `At most ${MAX_DICE} dice at once.` }
    if (sides < 2 || sides > MAX_SIDES) return { ok: false, error: `A die has 2 to ${MAX_SIDES} sides.` }
    let keep: Keep | undefined
    if (m[3]) {
      const n = Number(m[4])
      const kept = m[3].startsWith('k') ? n : count - n
      const which: Keep['which'] = m[3] === 'kl' || m[3] === 'dh' ? 'lowest' : 'highest'
      if (kept < 1 || kept > count) return { ok: false, error: `“${body}” keeps ${kept < 1 ? 'no' : 'more'} dice than it rolls.` }
      keep = { which, count: kept }
    }
    terms.push({ kind: 'dice', sign, count, sides, ...(keep ? { keep } : {}) })
  }
  return { ok: true, terms }
}

/** The terms as notation again, in the parser's own spelling. */
export function formatDice(terms: readonly DiceTerm[]): string {
  return terms
    .map((t, i) => {
      const sign = t.sign < 0 ? '-' : i === 0 ? '' : '+'
      if (t.kind === 'number') return `${sign}${t.value}`
      const keep = t.keep ? `k${t.keep.which === 'highest' ? 'h' : 'l'}${t.keep.count}` : ''
      return `${sign}${t.count}d${t.sides}${keep}`
    })
    .join('')
}

/** The terms with the mode applied to the first lone d20, and whether it applied. */
export function withMode(terms: readonly DiceTerm[], mode: RollMode): { terms: DiceTerm[]; applied: boolean } {
  const out = [...terms]
  if (mode === 'normal') return { terms: out, applied: false }
  const i = out.findIndex((t) => t.kind === 'dice' && t.sides === 20 && t.count === 1 && !t.keep)
  if (i < 0) return { terms: out, applied: false }
  out[i] = { ...(out[i] as Extract<DiceTerm, { kind: 'dice' }>), count: 2, keep: { which: mode === 'advantage' ? 'highest' : 'lowest', count: 1 } }
  return { terms: out, applied: true }
}

export type RolledTerm =
  | { kind: 'dice'; sign: 1 | -1; sides: number; dice: { value: number; kept: boolean }[]; subtotal: number }
  | { kind: 'number'; sign: 1 | -1; value: number }

export interface Roll {
  id: string
  /** What it was for ("Maren · Insight"), or absent for a typed roll. */
  label?: string
  /** The notation as asked, before the mode was applied. */
  notation: string
  /** The mode asked for, and whether a d20 took it. */
  mode: RollMode
  modeApplied: boolean
  terms: RolledTerm[]
  total: number
  at: number
}

let seq = 0

/** Roll parsed terms. `die` is for tests; the default is `cryptoDie`. */
export function rollTerms(
  terms: readonly DiceTerm[],
  opts: { mode?: RollMode; label?: string; die?: Die; now?: number } = {}
): Roll {
  const mode = opts.mode ?? 'normal'
  const die = opts.die ?? cryptoDie
  const applied = withMode(terms, mode)
  const rolled: RolledTerm[] = applied.terms.map((t) => {
    if (t.kind === 'number') return t
    const values = Array.from({ length: t.count }, () => die(t.sides))
    const keptIdx = keptIndexes(values, t.keep)
    const dice = values.map((value, i) => ({ value, kept: keptIdx.has(i) }))
    return { kind: 'dice', sign: t.sign, sides: t.sides, dice, subtotal: dice.reduce((n, d) => n + (d.kept ? d.value : 0), 0) }
  })
  const total = rolled.reduce((n, t) => n + t.sign * (t.kind === 'number' ? t.value : t.subtotal), 0)
  const at = opts.now ?? Date.now()
  return {
    id: `${at}-${++seq}`,
    ...(opts.label ? { label: opts.label } : {}),
    notation: formatDice(terms),
    mode,
    modeApplied: applied.applied,
    terms: rolled,
    total,
    at,
  }
}

/** Parse and roll; the parser's refusal when the notation is not dice. */
export function roll(
  notation: string,
  opts: { mode?: RollMode; label?: string; die?: Die; now?: number } = {}
): { ok: true; roll: Roll } | { ok: false; error: string } {
  const parsed = parseDice(notation)
  if (!parsed.ok) return parsed
  return { ok: true, roll: rollTerms(parsed.terms, opts) }
}

/** A d20 check with a modifier, as a sheet's skill, save or attack rolls it. */
export function checkNotation(modifier: number): string {
  return modifier === 0 ? '1d20' : `1d20${modifier > 0 ? '+' : '-'}${Math.abs(modifier)}`
}

/** Which dice a keep holds: ties go to the earlier die, so the record is stable. */
function keptIndexes(values: readonly number[], keep: Keep | undefined): Set<number> {
  if (!keep) return new Set(values.map((_, i) => i))
  const order = values
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (keep.which === 'highest' ? b.v - a.v : a.v - b.v) || a.i - b.i)
  return new Set(order.slice(0, keep.count).map((x) => x.i))
}
