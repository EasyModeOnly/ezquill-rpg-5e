import { refKey, type Sheet, type SheetRef } from './sheet'

/**
 * The words a sheet prints around its numbers: FORMATS, not rules. They live
 * here so the ezQuill app's sheet page and Party cards and the MCP connector's
 * party tools print the same line (ezquill T:965, T:1050).
 */

/** "+3", "−1", "+0": a true minus sign, as the SRD prints it. */
export function formatSigned(n: number): string {
  return n < 0 ? `−${-n}` : `+${n}`
}

/** "life-domain" → "Life Domain", for a ref whose entry did not load. */
export function humaniseSlug(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/** A ref's display name: the entry's, else its slug made readable. */
export function refName(ref: SheetRef, names: ReadonlyMap<string, string>): string {
  return names.get(refKey(ref)) ?? (ref.source === 'entity' ? 'Homebrew' : humaniseSlug(ref.id))
}

/** "Dwarf · Cleric 3 (Life Domain) / Rogue 1 · Acolyte"; empty parts left out. */
export function sheetSummary(sheet: Sheet, names: ReadonlyMap<string, string>): string {
  const classes = sheet.classes
    .map((c) => `${refName(c.class, names)} ${c.level}${c.subclass ? ` (${refName(c.subclass, names)})` : ''}`)
    .join(' / ')
  return [
    sheet.species && refName(sheet.species, names),
    classes || 'No class yet',
    sheet.background && refName(sheet.background, names),
  ]
    .filter(Boolean)
    .join(' · ')
}

const UNRESOLVED_KIND: Record<string, string> = {
  class: 'a class',
  item: 'an item',
  species: 'a species',
}

/**
 * The derive module's `unresolved` entries ("item rules:equipment/mithral-plate")
 * as a reader would say them: "Mithral Plate (an item)".
 */
export function describeUnresolved(entry: string): string {
  const m = /^(\w+) (rules|entity):(?:[\w-]+\/)?(.+)$/.exec(entry)
  if (!m) return entry
  const [, kind, source, id] = m
  const what = UNRESOLVED_KIND[kind] ?? kind
  return source === 'entity' ? `a homebrew entry (${what})` : `“${humaniseSlug(id)}” (${what})`
}
