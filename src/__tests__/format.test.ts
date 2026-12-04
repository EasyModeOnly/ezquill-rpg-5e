import { emptySheet } from '../sheet'
import { describeUnresolved, formatSigned, humaniseSlug, refName, sheetSummary } from '../format'

describe('format', () => {
  it('signs with a true minus', () => {
    expect([formatSigned(3), formatSigned(0), formatSigned(-1)]).toEqual(['+3', '+0', '−1'])
  })

  it('summarises species, classes with subclasses, and background', () => {
    const s = emptySheet()
    s.species = { source: 'rules', id: 'dwarf' }
    s.background = { source: 'rules', id: 'acolyte' }
    s.classes = [
      { class: { source: 'rules', id: 'cleric' }, subclass: { source: 'rules', id: 'life-domain' }, level: 3, hitPointRolls: [] },
      { class: { source: 'entity', id: 'e1' }, level: 1, hitPointRolls: [] },
    ]
    const names = new Map([['rules:cleric', 'Cleric'], ['rules:dwarf', 'Dwarf']])
    expect(sheetSummary(s, names)).toBe('Dwarf · Cleric 3 (Life Domain) / Homebrew 1 · Acolyte')
    expect(sheetSummary(emptySheet(), names)).toBe('No class yet')
  })

  it('names a ref by its entry, else its slug, else Homebrew', () => {
    const names = new Map([['rules:fighter', 'Fighter']])
    expect(refName({ source: 'rules', id: 'fighter' }, names)).toBe('Fighter')
    expect(refName({ source: 'rules', id: 'battle-master' }, names)).toBe('Battle Master')
    expect(refName({ source: 'entity', id: 'e1' }, names)).toBe('Homebrew')
  })

  it('says an unresolved ref the way a reader would', () => {
    expect(describeUnresolved('item rules:equipment/mithral-plate')).toBe('“Mithral Plate” (an item)')
    expect(describeUnresolved('class rules:artificer')).toBe('“Artificer” (a class)')
    expect(describeUnresolved('item entity:magic_item/e9')).toBe('a homebrew entry (an item)')
    expect(describeUnresolved('not an entry')).toBe('not an entry')
    expect(humaniseSlug('sleight-of-hand')).toBe('Sleight Of Hand')
  })
})
