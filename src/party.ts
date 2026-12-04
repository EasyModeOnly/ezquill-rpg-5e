/**
 * A campaign's TEST PARTY (task #1005, design D:48 answer 1): the party an
 * encounter's difficulty is measured against before anyone is seated.
 *
 * Seats arrive with player characters (E:77); until then there is no real
 * party, and a difficulty needs one, so the game master states one for the
 * whole campaign: "4 characters, level 3". It is a statement, so it is
 * stored (`projects.metadata.campaign.testParty`), and written through its
 * own endpoint, never a project PATCH, because PATCH assigns `metadata` whole.
 *
 * Unset, the party is the DEFAULT (four characters at level 1, where most
 * campaigns start) and says so wherever it is shown, so a rating is never
 * presented as measured against a party the GM chose when they did not.
 *
 * Pure: no I/O, no React.
 */

import { MAX_LEVEL, MIN_LEVEL } from './tables';
import type { EncounterRating } from './encounter';

export interface TestParty {
  /** How many characters, 1 to MAX_PARTY_SIZE. */
  size: number;
  /** Their level, 1 to 20. Every member is the same level: it is a test. */
  level: number;
}

export const MIN_PARTY_SIZE = 1;
export const MAX_PARTY_SIZE = 12;

export const DEFAULT_TEST_PARTY: Readonly<TestParty> = { size: 4, level: 1 };

/**
 * The party an encounter is measured against, and where it came from.
 *
 * Once anyone is seated, the SEATED party replaces the test party (DEC:260
 * answer 3): its levels are the active seats' own, one per character, so
 * `level` is only the lowest of them, for the few places that print one
 * number. The test party is kept beside it as `whatIf`, to ask "what if four
 * level 5s walked in?" without unseating anybody.
 */
export interface CampaignParty extends TestParty {
  /** 'test': the GM set it. 'default': nobody has. 'seated': the active seats. */
  source: 'test' | 'default' | 'seated';
  /** The seated characters' levels, one each; absent for a test or default party. */
  levels?: number[];
  /** The test (or default) party, kept as "What if" once a party is seated. */
  whatIf?: CampaignParty;
}

/**
 * The party seated in a campaign: the active seats' character levels. A seat
 * with no class yet has no level, so it is left out rather than counted as
 * level 1. Nobody active (or nobody with a class) is no seated party, and the
 * test party stands.
 */
export function seatedPartyOf(seatLevels: readonly number[], testParty: CampaignParty): CampaignParty {
  const levels = seatLevels.filter((l) => Number.isInteger(l) && l >= MIN_LEVEL).map((l) => Math.min(MAX_LEVEL, l));
  if (levels.length === 0) return testParty;
  return { size: levels.length, level: Math.min(...levels), levels, source: 'seated', whatIf: testParty };
}

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

/** Whether a value is exactly a valid test party. The endpoint refuses anything else. */
export function isTestParty(value: unknown): value is TestParty {
  if (typeof value !== 'object' || value === null) return false;
  const { size, level } = value as Record<string, unknown>;
  return isWhole(size, MIN_PARTY_SIZE, MAX_PARTY_SIZE) && isWhole(level, MIN_LEVEL, MAX_LEVEL);
}

/**
 * The campaign's party, read from a project's metadata. A missing or invalid
 * value reads as the default, labelled so: `metadata` is an opaque blob, so
 * the reader checks rather than casts.
 */
export function campaignPartyOf(metadata: Record<string, unknown> | null | undefined): CampaignParty {
  const campaign = metadata?.campaign;
  const party = typeof campaign === 'object' && campaign !== null ? (campaign as Record<string, unknown>).testParty : undefined;
  return isTestParty(party) ? { size: party.size, level: party.level, source: 'test' } : { ...DEFAULT_TEST_PARTY, source: 'default' };
}

/** The levels `assessEncounter` takes: one per character. */
export const partyLevelsOf = (party: TestParty | CampaignParty): number[] =>
  'levels' in party && party.levels ? [...party.levels] : Array.from({ length: party.size }, () => party.level);

/** "level 3", or "levels 2–5" for a seated party of mixed levels. */
function levelsPhrase(party: TestParty | CampaignParty): string {
  const levels = partyLevelsOf(party);
  const lo = Math.min(...levels);
  const hi = Math.max(...levels);
  return lo === hi ? `level ${lo}` : `levels ${lo}\u2013${hi}`;
}

/** "4 characters, level 3"; "3 characters, levels 2–5". */
export const describeParty = (party: TestParty | CampaignParty): string =>
  `${party.size} ${party.size === 1 ? 'character' : 'characters'}, ${levelsPhrase(party)}`;

/**
 * "a party of 4 at level 3", for a sentence ("Moderate for a party of 4 at
 * level 3"). A default party says so ("the default party of 4 at level 1"),
 * so a rating in the draft never reads as measured against a party the GM chose.
 */
export const partyPhrase = (party: TestParty | CampaignParty): string => {
  if ('source' in party && party.source === 'seated') {
    return party.size === 1
      ? `the seated character at ${levelsPhrase(party)}`
      : `the seated party of ${party.size} at ${levelsPhrase(party)}`;
  }
  if ('source' in party && party.source === 'default') {
    return party.size === 1
      ? `the default party of one at level ${party.level}`
      : `the default party of ${party.size} at level ${party.level}`;
  }
  return party.size === 1 ? `one character at level ${party.level}` : `a party of ${party.size} at level ${party.level}`;
};

/** What the party is called beside it: the GM's test party, or the default one. */
export const partySourceLabel = (party: CampaignParty): string =>
  party.source === 'seated' ? 'seated party' : party.source === 'test' ? 'test party' : 'default test party';

/** A rating as a person reads it. Plain words, never a warning: a deadly fight can be on purpose. */
export const RATING_LABELS: Record<EncounterRating, string> = {
  trivial: 'Trivial',
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  'beyond-high': 'Beyond high',
};

/**
 * The verdict: "Moderate", or "Moderate, at least" when a combatant was not
 * counted, since the total can only be higher. Null rating (no party) reads
 * as nothing at all.
 */
export function ratingVerdict(rating: EncounterRating | null, unresolved: number): string | null {
  if (rating === null) return null;
  return unresolved > 0 ? `${RATING_LABELS[rating]}, at least` : RATING_LABELS[rating];
}
