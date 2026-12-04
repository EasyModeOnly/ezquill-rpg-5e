import {
  checkNotation,
  cryptoDie,
  formatDice,
  MAX_DICE,
  MAX_SIDES,
  parseDice,
  roll,
  rollTerms,
  withMode,
  type DiceTerm,
} from '../dice'

/** A die that returns these values in turn. */
const sequence = (...values: number[]) => {
  let i = 0
  return () => values[i++]
}

const terms = (text: string): DiceTerm[] => {
  const p = parseDice(text)
  if (!p.ok) throw new Error(p.error)
  return p.terms
}

describe('parseDice', () => {
  it('reads dice, numbers and signs, and writes them back in its own spelling', () => {
    expect(terms('2d6+3')).toEqual([
      { kind: 'dice', sign: 1, count: 2, sides: 6 },
      { kind: 'number', sign: 1, value: 3 },
    ])
    expect(formatDice(terms(' D20 - 1 '))).toBe('1d20-1')
    expect(formatDice(terms('d%'))).toBe('1d100')
    expect(formatDice(terms('1d8+1d6+2'))).toBe('1d8+1d6+2')
    expect(formatDice(terms('-2+1d4'))).toBe('-2+1d4')
  })

  it('reads keep and drop as how many are kept', () => {
    expect(terms('4d6kh3')[0]).toMatchObject({ keep: { which: 'highest', count: 3 } })
    expect(terms('4d6k3')[0]).toMatchObject({ keep: { which: 'highest', count: 3 } })
    expect(terms('2d20kl1')[0]).toMatchObject({ keep: { which: 'lowest', count: 1 } })
    expect(terms('4d6dl1')[0]).toMatchObject({ keep: { which: 'highest', count: 3 } })
    expect(terms('4d6dh1')[0]).toMatchObject({ keep: { which: 'lowest', count: 3 } })
  })

  it('refuses what is not dice, and what would freeze the tab', () => {
    for (const bad of ['', 'hello', '2d', '1d20+', '1d20++2', 'd1', '0d6', '3d6kh4', '3d6dl3', '1d6*2']) {
      expect(parseDice(bad).ok).toBe(false)
    }
    expect(parseDice(`${MAX_DICE + 1}d6`)).toEqual({ ok: false, error: `At most ${MAX_DICE} dice at once.` })
    expect(parseDice(`1d${MAX_SIDES + 1}`).ok).toBe(false)
    expect(parseDice(Array(21).fill('1').join('+')).ok).toBe(false)
  })
})

describe('rolling', () => {
  it('totals kept dice and numbers, and records every die', () => {
    const r = rollTerms(terms('4d6kh3+2'), { die: sequence(1, 6, 3, 5) })
    expect(r.total).toBe(6 + 3 + 5 + 2)
    expect(r.terms[0]).toMatchObject({
      kind: 'dice',
      dice: [
        { value: 1, kept: false },
        { value: 6, kept: true },
        { value: 3, kept: true },
        { value: 5, kept: true },
      ],
    })
    expect(rollTerms(terms('1d8-1d4-1'), { die: sequence(5, 3) }).total).toBe(5 - 3 - 1)
  })

  it('keeps the earlier die on a tie, so the record is stable', () => {
    const r = rollTerms(terms('2d20kh1'), { die: sequence(9, 9) })
    expect(r.terms[0]).toMatchObject({ dice: [{ value: 9, kept: true }, { value: 9, kept: false }] })
  })

  it('advantage and disadvantage take the first lone d20, and only that', () => {
    const adv = rollTerms(terms('1d20+5'), { mode: 'advantage', die: sequence(16, 7) })
    expect(adv.total).toBe(21)
    expect(adv.modeApplied).toBe(true)
    expect(adv.notation).toBe('1d20+5')
    const dis = rollTerms(terms('1d20+5'), { mode: 'disadvantage', die: sequence(16, 7) })
    expect(dis.total).toBe(12)
    // No lone d20: the mode is recorded as not applied, never faked.
    const damage = rollTerms(terms('2d6'), { mode: 'advantage', die: sequence(3, 4) })
    expect(damage).toMatchObject({ total: 7, modeApplied: false })
    expect(withMode(terms('2d20kh1'), 'advantage').applied).toBe(false)
  })

  it('labels a roll and refuses bad notation through roll()', () => {
    const ok = roll(checkNotation(5), { label: 'Maren · Insight', die: sequence(10) })
    expect(ok).toMatchObject({ ok: true, roll: { label: 'Maren · Insight', total: 15, notation: '1d20+5' } })
    expect(roll('nope').ok).toBe(false)
  })

  it('writes a check with its modifier', () => {
    expect(checkNotation(0)).toBe('1d20')
    expect(checkNotation(3)).toBe('1d20+3')
    expect(checkNotation(-1)).toBe('1d20-1')
  })
})

describe('cryptoDie', () => {
  it('stays inside its faces and reaches both ends, across sizes', () => {
    for (const sides of [2, 4, 6, 20, 100, 1000]) {
      const seen = new Set<number>()
      const draws = sides === 1000 ? 20000 : 4000
      for (let i = 0; i < draws; i++) {
        const v = cryptoDie(sides)
        expect(Number.isInteger(v) && v >= 1 && v <= sides).toBe(true)
        seen.add(v)
      }
      expect(seen.has(1)).toBe(true)
      expect(seen.has(sides)).toBe(true)
    }
  })

  it('is roughly uniform: every face of a d6 within 15% of its share', () => {
    const n = 60000
    const counts = Array(6).fill(0)
    for (let i = 0; i < n; i++) counts[cryptoDie(6) - 1]++
    for (const c of counts) expect(Math.abs(c - n / 6)).toBeLessThan((n / 6) * 0.15)
  })

  it('refuses a die that cannot exist', () => {
    expect(() => cryptoDie(0)).toThrow(RangeError)
    expect(() => cryptoDie(2.5)).toThrow(RangeError)
  })
})
