import {
  DEFAULT_TEST_PARTY,
  campaignPartyOf,
  describeParty,
  isTestParty,
  partyLevelsOf,
  partyPhrase,
  partySourceLabel,
  ratingVerdict,
  seatedPartyOf,
} from '../party';

describe('the test party', () => {
  it('reads the GM’s party from metadata', () => {
    expect(campaignPartyOf({ campaign: { testParty: { size: 5, level: 3 } } })).toEqual({ size: 5, level: 3, source: 'test' });
  });

  it('reads anything missing or invalid as the default, labelled so', () => {
    for (const metadata of [undefined, null, {}, { campaign: 'x' }, { campaign: { testParty: { size: 0, level: 3 } } },
      { campaign: { testParty: { size: 4, level: 21 } } }, { campaign: { testParty: { size: 2.5, level: 3 } } }]) {
      const party = campaignPartyOf(metadata as Record<string, unknown> | null | undefined);
      expect(party).toEqual({ ...DEFAULT_TEST_PARTY, source: 'default' });
      expect(partySourceLabel(party)).toBe('default test party');
    }
  });

  it('accepts only whole sizes 1–12 and levels 1–20', () => {
    expect(isTestParty({ size: 1, level: 1 })).toBe(true);
    expect(isTestParty({ size: 12, level: 20 })).toBe(true);
    expect(isTestParty({ size: 13, level: 1 })).toBe(false);
    expect(isTestParty({ size: 4 })).toBe(false);
    expect(isTestParty({ size: '4', level: 3 })).toBe(false);
  });

  it('gives one level per character', () => {
    expect(partyLevelsOf({ size: 3, level: 5 })).toEqual([5, 5, 5]);
  });

  it('describes a party in plain words', () => {
    expect(describeParty({ size: 4, level: 3 })).toBe('4 characters, level 3');
    expect(describeParty({ size: 1, level: 2 })).toBe('1 character, level 2');
    expect(partyPhrase({ size: 4, level: 3 })).toBe('a party of 4 at level 3');
    expect(partyPhrase({ size: 1, level: 2 })).toBe('one character at level 2');
    expect(partyPhrase({ size: 4, level: 3, source: 'test' })).toBe('a party of 4 at level 3');
    expect(partyPhrase({ size: 4, level: 1, source: 'default' })).toBe('the default party of 4 at level 1');
  });

  it('says "at least" when a combatant was not counted, and nothing without a party', () => {
    expect(ratingVerdict('moderate', 0)).toBe('Moderate');
    expect(ratingVerdict('moderate', 1)).toBe('Moderate, at least');
    expect(ratingVerdict('beyond-high', 0)).toBe('Beyond high');
    expect(ratingVerdict(null, 2)).toBeNull();
  });
});

describe('the seated party (E:77, DEC:260 answer 3)', () => {
  const test = { size: 4, level: 5, source: 'test' as const };

  it('replaces the test party once anyone with a class is active, keeping it as What if', () => {
    const p = seatedPartyOf([3, 5, 3], test);
    expect(p).toMatchObject({ source: 'seated', size: 3, level: 3, levels: [3, 5, 3], whatIf: test });
    expect(partyLevelsOf(p)).toEqual([3, 5, 3]);
    expect(describeParty(p)).toBe('3 characters, levels 3–5');
    expect(partyPhrase(p)).toBe('the seated party of 3 at levels 3–5');
    expect(partySourceLabel(p)).toBe('seated party');
  });

  it('a seat with no class yet is not counted, and nobody seated leaves the test party', () => {
    expect(seatedPartyOf([0, 4], test)).toMatchObject({ levels: [4], size: 1 });
    expect(seatedPartyOf([], test)).toBe(test);
    expect(seatedPartyOf([0], test)).toBe(test);
    expect(partyPhrase(seatedPartyOf([2], test))).toBe('the seated character at level 2');
  });
});
