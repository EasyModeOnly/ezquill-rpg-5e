import { resolveFactsWith, type FetchRulesEntry } from '../resolve-facts'
import { readSheet, refKey } from '../sheet'

/**
 * The ref resolution both the browser and the server's DM context share
 * (T:987): which refs are asked for, and what comes back.
 */

const ENTRIES: Record<string, { slug: string; name: string; data: Record<string, unknown> }> = {
  'class/fighter': { slug: 'fighter', name: 'Fighter', data: { hitDie: 'd10', savingThrows: ['str', 'con'], casterType: 'NONE' } },
  'subclass/champion': { slug: 'champion', name: 'Champion', data: {} },
  'background/soldier': { slug: 'soldier', name: 'Soldier', data: {} },
  'equipment/chain-mail': { slug: 'chain-mail', name: 'Chain Mail', data: { weight: 55, armor: { acBase: 16 } } },
  'species/dwarf': { slug: 'dwarf', name: 'Dwarf', data: { traits: [{ type: 'SIZE', desc: 'Medium' }, { type: 'SPEED', desc: '30 feet' }] } },
  'feat/alert': { slug: 'alert', name: 'Alert', data: {} },
}

const sheet = readSheet({
  classes: [{ class: { source: 'rules', id: 'fighter' }, subclass: { source: 'rules', id: 'champion' }, level: 3, hitPointRolls: [] }],
  species: { source: 'rules', id: 'dwarf' },
  background: { source: 'rules', id: 'soldier' },
  feats: [{ source: 'rules', id: 'alert' }],
  equipment: [
    { item: { source: 'rules', id: 'chain-mail', kind: 'equipment' }, quantity: 1, equipped: true },
    { item: { source: 'entity', id: 'hb1', kind: 'magic_item' }, quantity: 1, equipped: false },
  ],
})

function fetcher(): { fetch: FetchRulesEntry; asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    fetch: async (kind, slug) => {
      asked.push(`${kind}/${slug}`)
      return ENTRIES[`${kind}/${slug}`]
    },
  }
}

describe('resolveFactsWith', () => {
  it('resolves classes, items and species, and names every ref it read', async () => {
    const { fetch, asked } = fetcher()
    const homebrew = (id: string) =>
      id === 'hb1' ? { kind: 'magic_item' as const, name: 'Gull Charm', body: '', data: { weight: 0 } } : undefined
    const { facts, names } = await resolveFactsWith(sheet, fetch, { homebrew })

    expect(facts.classes.get(refKey({ source: 'rules', id: 'fighter' }))?.hitDie).toBe(10)
    expect(facts.items.get(refKey({ source: 'rules', id: 'chain-mail', kind: 'equipment' }))?.armor?.base).toBe(16)
    expect(facts.items.get(refKey({ source: 'entity', id: 'hb1', kind: 'magic_item' }))?.name).toBe('Gull Charm')
    expect(facts.species?.speed).toBe(30)
    expect(names.get(refKey({ source: 'rules', id: 'soldier' }))).toBe('Soldier')
    expect(asked).toEqual(expect.arrayContaining(['subclass/champion', 'background/soldier', 'feat/alert']))
  })

  it('asks only for what moves a number when told to', async () => {
    const { fetch, asked } = fetcher()
    const { facts } = await resolveFactsWith(sheet, fetch, { derivationOnly: true })
    expect(asked.sort()).toEqual(['class/fighter', 'equipment/chain-mail', 'species/dwarf'])
    expect(facts.classes.size).toBe(1)
  })

  it('leaves out what it cannot find rather than guessing', async () => {
    const { facts } = await resolveFactsWith(sheet, async () => undefined)
    expect(facts.classes.size).toBe(0)
    expect(facts.species).toBeUndefined()
  })
})
