/**
 * Resolving a sheet's refs into the facts `deriveSheet` needs, given a way to
 * fetch one rules entry.
 *
 * Pure apart from the fetcher it is handed: the browser passes the Rules API
 * through `apiClient` (lib/services/sheet-facts.service.ts), the server passes
 * the same API with the caller's own token (lib/server/campaign-dm-party.ts).
 * Both then compute the same numbers, which is the point of `deriveSheet`
 * taking facts rather than fetching them.
 *
 * A homebrew ref (`source: 'entity'`, T:966) is resolved through `homebrew`, a
 * lookup over the campaign's own magic items and spells; it reads the same
 * `data` an SRD entry does. A ref neither resolves is left out, and the
 * derivation reports it as unresolved.
 */

import {
  classFactsFromRules,
  itemFactsFromRules,
  speciesFactsFromRules,
  type ClassFacts,
  type EntryLike,
  type ItemFacts,
  type ResolvedFacts,
} from './facts'
import type { HomebrewLookup } from './homebrew'
import { refKey, type Sheet, type SheetRef } from './sheet'

/** The rules kinds a sheet names. A subset of rules.service's `RulesKind`. */
export type SheetRulesKind =
  | 'class'
  | 'subclass'
  | 'species'
  | 'background'
  | 'equipment'
  | 'magic_item'
  | 'spell'
  | 'feat'

/**
 * One rules entry by kind and slug: undefined when there is none. Anything
 * else (no rules loaded, the network) may throw, and the throw is the
 * caller's to handle.
 */
export type FetchRulesEntry = (kind: SheetRulesKind, slug: string) => Promise<EntryLike | undefined>

export interface SheetFacts {
  facts: ResolvedFacts
  /** Display names by `refKey`, for every ref that resolved. */
  names: ReadonlyMap<string, string>
}

export interface ResolveOptions {
  homebrew?: HomebrewLookup
  /**
   * Skip the refs that only NAME something (subclass, background, spells,
   * feats): none of them changes a derived number. For a reader that needs the
   * numbers and not the sheet page's labels, it is most of the requests.
   */
  derivationOnly?: boolean
}

/** The rules kind an equipment line's ref points at: ordinary gear unless it says otherwise. */
const itemKind = (ref: SheetRef): SheetRulesKind => (ref.kind === 'magic_item' ? 'magic_item' : 'equipment')

export async function resolveFactsWith(
  sheet: Sheet,
  fetchEntry: FetchRulesEntry,
  options: ResolveOptions = {}
): Promise<SheetFacts> {
  const { homebrew, derivationOnly = false } = options
  const names = new Map<string, string>()
  const classes = new Map<string, ClassFacts>()
  const items = new Map<string, ItemFacts>()
  let species: ResolvedFacts['species']

  /** A GM's own entry the sheet names, when the caller has it loaded. */
  const fromHomebrew = (ref: SheetRef) => {
    if (ref.source !== 'entity') return undefined
    const entry = homebrew?.(ref.id)
    if (entry) names.set(refKey(ref), entry.name)
    return entry
  }

  const fromRules = async (ref: SheetRef | undefined, kind: SheetRulesKind) => {
    if (!ref || ref.source !== 'rules') return undefined
    const entry = await fetchEntry(kind, ref.id)
    if (entry) names.set(refKey(ref), entry.name)
    return entry
  }

  const work: Promise<unknown>[] = []
  for (const c of sheet.classes) {
    work.push(
      fromRules(c.class, 'class').then((e) => {
        const f = e && classFactsFromRules(e)
        if (f) classes.set(refKey(c.class), f)
      })
    )
    if (c.subclass && !derivationOnly) work.push(fromRules(c.subclass, 'subclass'))
  }
  for (const line of sheet.equipment) {
    const own = fromHomebrew(line.item)
    if (own) items.set(refKey(line.item), itemFactsFromRules({ slug: line.item.id, name: own.name, data: own.data }))
    work.push(
      fromRules(line.item, itemKind(line.item)).then((e) => {
        if (e) items.set(refKey(line.item), itemFactsFromRules(e))
      })
    )
  }
  work.push(
    fromRules(sheet.species, 'species').then((e) => {
      species = e ? speciesFactsFromRules(e) : undefined
    })
  )
  if (!derivationOnly) {
    work.push(fromRules(sheet.background, 'background'))
    for (const s of sheet.spells) {
      fromHomebrew(s.spell)
      work.push(fromRules(s.spell, 'spell'))
    }
    for (const f of sheet.feats) work.push(fromRules(f, 'feat'))
  }

  await Promise.all(work)
  return { facts: { classes, items, ...(species ? { species } : {}) }, names }
}
