/**
 * A GM's own monsters, spells and magic items (T:966, design D:50 §8), read as
 * the rules entries they imitate.
 *
 * A homebrew stat block is an ENTITY of kind `monster`, `spell` or
 * `magic_item` whose `profile.authored` holds the keys an SRD rules entry's
 * `data` holds (the registry in lib/types/core/entity-types.ts declares them),
 * plus `body`, the prose. So it is read here into the same `{ kind, name,
 * body, data }` the Rules API serves, and everything downstream — the stat
 * block renderer, an encounter's XP, a sheet's armour — reads one shape.
 *
 * Pure: no I/O, no React.
 *
 * **Customise** copies an SRD entry into the campaign as such an entity, and
 * stamps `metadata.customisedFrom` with where it came from and the source's
 * attribution, VERBATIM. Its text began as SRD text, so it must keep carrying
 * the CC-BY notice wherever it is shown, even on a server with no rules
 * loaded; one written from scratch carries none.
 */

import { parseChallengeRating, type ChallengeRating } from './encounter'

export const HOMEBREW_KINDS = ['monster', 'spell', 'magic_item'] as const
export type HomebrewKind = (typeof HOMEBREW_KINDS)[number]

export function isHomebrewKind(kind: unknown): kind is HomebrewKind {
  return typeof kind === 'string' && (HOMEBREW_KINDS as readonly string[]).includes(kind)
}

/** Where a customised entry came from, and the notice its licence requires. */
export interface CustomisedFrom {
  kind: HomebrewKind
  slug: string
  /** The SRD entry's name: "Zombie". */
  name: string
  sourceName: string
  /** Verbatim from the source, as the Rules panel shows it. */
  attribution: string
  licenseUrl?: string
}

/** What a homebrew entity reads as: the Rules API's entry shape, plus where it came from. */
export interface HomebrewEntry {
  kind: HomebrewKind
  name: string
  body: string
  data: Record<string, unknown>
  customisedFrom?: CustomisedFrom
}

/** The part of an entity this reads (an `Entity` fits). */
export interface EntityLike {
  id: string
  kind: string
  name: string
  profile?: Record<string, unknown> | null
  metadata?: Record<string, unknown> | null
}

/** The part of a rules entry Customise copies (rules.service's `RulesEntry` fits). */
export interface RulesEntryLike {
  kind: string
  slug: string
  name: string
  body: string
  data: Record<string, unknown>
  source: { name: string; attribution: string; licenseUrl?: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Keys under `profile.authored` that are bookkeeping, not stat block. */
const NOT_DATA = new Set(['body', '$schema'])

export function readCustomisedFrom(metadata: unknown): CustomisedFrom | undefined {
  if (!isRecord(metadata)) return undefined
  const c = metadata.customisedFrom
  if (
    !isRecord(c) ||
    !isHomebrewKind(c.kind) ||
    typeof c.slug !== 'string' ||
    typeof c.name !== 'string' ||
    typeof c.attribution !== 'string' ||
    c.attribution === ''
  ) {
    return undefined
  }
  return {
    kind: c.kind,
    slug: c.slug,
    name: c.name,
    sourceName: typeof c.sourceName === 'string' ? c.sourceName : '',
    attribution: c.attribution,
    ...(typeof c.licenseUrl === 'string' && c.licenseUrl ? { licenseUrl: c.licenseUrl } : {}),
  }
}

/** A homebrew entity as a rules entry, or undefined for any other kind. */
export function homebrewEntry(entity: EntityLike): HomebrewEntry | undefined {
  if (!isHomebrewKind(entity.kind)) return undefined
  const authored = isRecord(entity.profile?.authored) ? entity.profile.authored : {}
  const data: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(authored)) {
    if (!NOT_DATA.has(key)) data[key] = value
  }
  const customisedFrom = readCustomisedFrom(entity.metadata)
  return {
    kind: entity.kind,
    name: entity.name,
    body: typeof authored.body === 'string' ? authored.body : '',
    data,
    ...(customisedFrom ? { customisedFrom } : {}),
  }
}

/**
 * A homebrew entry by entity id, as a sheet's refs need it (`source: 'entity'`).
 * The caller builds it from whatever it has loaded; undefined is "not here",
 * which the sheet shows as unresolved rather than guessing.
 */
export type HomebrewLookup = (entityId: string) => HomebrewEntry | undefined

/** A lookup over loaded entities, homebrew kinds only. */
export function homebrewLookup(entities: readonly EntityLike[]): HomebrewLookup {
  const byId = new Map<string, HomebrewEntry>()
  for (const e of entities) {
    const entry = homebrewEntry(e)
    if (entry) byId.set(e.id, entry)
  }
  return (id) => byId.get(id)
}

/** A homebrew monster's challenge rating, as it reads now. Undefined for none, or for another kind. */
export function homebrewChallengeRating(entity: EntityLike): ChallengeRating | undefined {
  if (entity.kind !== 'monster') return undefined
  return parseChallengeRating(homebrewEntry(entity)?.data.challengeRating)
}

/**
 * Keys an SRD entry's `data` carries that a homebrew copy must NOT keep:
 * `traits` and `actions` are structured copies of what the body already says,
 * and would go stale the moment the GM edits the body; `seeAlso` points at
 * other SRD entries by anchor text this copy no longer promises to contain;
 * `classes` lists SRD classes by slug, which says who may learn an SRD spell,
 * not this one.
 */
const NOT_COPIED = new Set(['traits', 'actions', 'seeAlso', 'classes', 'castingOptions'])

/** What `createEntity` is sent for Customise. */
export interface CustomiseInput {
  kind: HomebrewKind
  name: string
  profile: { authored: Record<string, unknown> }
  metadata: { customisedFrom: CustomisedFrom }
}

/**
 * An SRD entry as a new homebrew entity to change. Undefined for a kind that
 * cannot be homebrewed in 1.2 (classes, species, backgrounds: DEC:260 Q8).
 */
export function customiseFromRules(entry: RulesEntryLike): CustomiseInput | undefined {
  if (!isHomebrewKind(entry.kind)) return undefined
  const authored: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(entry.data)) {
    if (!NOT_COPIED.has(key) && !NOT_DATA.has(key)) authored[key] = value
  }
  // The SRD stores 0.25; the form offers "1/4", the way a stat block prints it.
  const cr = parseChallengeRating(authored.challengeRating)
  if (cr !== undefined) authored.challengeRating = cr
  if (entry.body.trim()) authored.body = entry.body.trim()
  return {
    kind: entry.kind,
    name: entry.name,
    profile: { authored },
    metadata: {
      customisedFrom: {
        kind: entry.kind,
        slug: entry.slug,
        name: entry.name,
        sourceName: entry.source.name,
        attribution: entry.source.attribution,
        ...(entry.source.licenseUrl ? { licenseUrl: entry.source.licenseUrl } : {}),
      },
    },
  }
}
