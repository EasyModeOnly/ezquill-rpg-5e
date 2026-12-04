import { EDITED_KEYS, editProblems, withEdits } from '../sheet-edit'
import { emptySheet, readSheet } from '../sheet'

/** Edit changes choices, never numbers (D:50 §3). */

describe('editProblems', () => {
  it('a clean sheet has none', () => {
    expect(editProblems(emptySheet())).toEqual([])
  })

  it('every bonus needs a note and a non-zero whole value', () => {
    const s = emptySheet()
    s.adjustments = [{ target: 'ac', value: 1, note: ' ' }, { target: 'ac', value: 0, note: 'Nothing' }]
    expect(editProblems(s)).toEqual([
      'Every bonus says where it comes from: give it a note.',
      'A bonus is a whole number other than 0.',
    ])
  })

  it('scores 1–30, quantities of at least one, coins not negative, expertise only with proficiency', () => {
    const s = emptySheet()
    s.baseScores.str = 31
    s.equipment = [{ item: { source: 'rules', id: 'rope', kind: 'equipment' }, quantity: 0, equipped: false, attuned: false }]
    s.coins.gp = -1
    s.skillExpertise = ['stealth']
    expect(editProblems(s)).toEqual([
      'Base scores are whole numbers from 1 to 30.',
      'Carry at least one of each item, or remove it.',
      'Coins are whole numbers, 0 or more.',
      'Expertise needs proficiency in the same skill.',
    ])
  })
})

describe('withEdits', () => {
  it('replaces only what Edit edits, keeping play, classes and unknown keys as stored', () => {
    const stored = {
      classes: [{ class: { source: 'rules', id: 'cleric' }, level: 3 }],
      play: { damage: 9 },
      fromANewerClient: true,
      baseScores: { str: 8 },
    }
    const edited = readSheet(stored)
    edited.baseScores.str = 14
    edited.adjustments = [{ target: 'ac', value: 1, note: 'Ring of Protection' }]
    const out = withEdits(stored, edited)
    expect(out.play).toEqual({ damage: 9 })
    expect(out.classes).toBe(stored.classes)
    expect(out.fromANewerClient).toBe(true)
    expect((out.baseScores as { str: number }).str).toBe(14)
    expect(out.adjustments).toEqual([{ target: 'ac', value: 1, note: 'Ring of Protection' }])
    expect(EDITED_KEYS).not.toContain('classes')
    expect(EDITED_KEYS).not.toContain('play')
  })
})
