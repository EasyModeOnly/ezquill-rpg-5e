/**
 * The PUBLISHED build, loaded the way a consumer loads it: plain Node ESM,
 * by package name (Node resolves a package's own name through `exports`), no
 * bundler, no TypeScript. The behaviour is tested against the sources in
 * src/__tests__ under the app's Jest; this proves the build is loadable and is
 * the same code: that every relative import got its `.js`, that no `@/` alias
 * leaked into it, and that the subpath and barrel entries resolve.
 *
 * Run with `npm run verify`, which builds first.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);

test('no app alias and no extensionless relative import in the build', () => {
  for (const name of readdirSync(dist)) {
    const text = readFileSync(new URL(name, dist), 'utf8');
    assert.doesNotMatch(text, /from ['"]@\//, `${name} imports an @/ alias`);
    for (const [, spec] of text.matchAll(/from ['"](\.{1,2}\/[^'"]+)['"]/g)) {
      assert.match(spec, /\.js$/, `${name} imports ${spec} without .js`);
    }
  }
});

test('the barrel and a subpath load, and agree', async () => {
  const all = await import('@ezquill/rpg-5e');
  const encounter = await import('@ezquill/rpg-5e/encounter');
  assert.equal(all.assessEncounter, encounter.assessEncounter);
  assert.equal(typeof all.deriveSheet, 'function');
  assert.equal(typeof all.readSheet, 'function');
});

test('an encounter is rated as the app rates it', async () => {
  const { assessEncounter, partyLevelsOf, DEFAULT_TEST_PARTY } = await import('@ezquill/rpg-5e');
  // Four goblin warriors (CR 1/4, 50 XP each) against four level-1s: 200 XP
  // over a Low budget of 200 is exactly Low (a budget is a ceiling).
  const result = assessEncounter(
    { combatants: [{ ref: { source: 'rules', id: 'goblin-warrior' }, count: 4, cr: '1/4' }] },
    partyLevelsOf(DEFAULT_TEST_PARTY)
  );
  assert.deepEqual(result, { totalXp: 200, budgets: { low: 200, moderate: 300, high: 400 }, rating: 'low', unresolved: 0 });
});

test('a sheet round-trips through readSheet, and dice draw from crypto', async () => {
  const { emptySheet, readSheet, cryptoDie } = await import('@ezquill/rpg-5e');
  const sheet = emptySheet();
  assert.deepEqual(readSheet(JSON.parse(JSON.stringify(sheet))), sheet);
  for (let i = 0; i < 200; i++) {
    const face = cryptoDie(20);
    assert.ok(Number.isInteger(face) && face >= 1 && face <= 20);
  }
});
