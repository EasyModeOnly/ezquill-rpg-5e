# @ezquill/rpg-5e

The 5e-compatible rules math [ezQuill](https://ezquill.com) computes, as one
pure, dependency-free package. The ezQuill web app and the ezQuill MCP
connector both use it, so an agent and the app report the same encounter
difficulty and the same armor class.

- **Encounters** (`encounter`, `party`): an encounter's stored shape, and its
  difficulty against the party actually seated or a stated test party, by the
  SRD 5.2 XP budgets. There is no group multiplier: SRD 5.2 dropped it.
- **Character sheets** (`sheet`, `derive`, `attacks`, `play`, `sheet-edit`,
  `level-up`, `builder`): a sheet stores CHOICES, and every number on it is
  derived by `deriveSheet` from those choices and the rules facts it resolves
  to, each equipped weapon's attack bonus and damage included (`attacks`).
  What happens at the table is `play`: damage, healing, slots, conditions,
  and Death Saving Throws at 0 Hit Points (`rollDeathSave`, `stabilize`,
  `deathState`; damage and healing apply the SRD's death rules themselves).
- **Sheet wording** (`format`): the summary line ("Dwarf · Fighter 3 ·
  Soldier"), signed modifiers with a true minus, an attack line ("Longsword,
  melee: +5 to hit, 1d8 + 3 slashing"), and an unresolved rules reference
  said the way a reader would.
- **Initiative and dice** (`initiative`, `dice`): dice draw from the
  platform's `crypto.getRandomValues`, never `Math.random`.

```js
import { assessEncounter, partyLevelsOf, DEFAULT_TEST_PARTY } from '@ezquill/rpg-5e';

assessEncounter(
  { combatants: [{ ref: { source: 'rules', id: 'goblin-warrior' }, count: 4, cr: '1/4' }] },
  partyLevelsOf(DEFAULT_TEST_PARTY)
);
// { totalXp: 200, budgets: { low: 200, moderate: 300, high: 400 }, rating: 'low', unresolved: 0 }
```

Each module is also its own entry point: `@ezquill/rpg-5e/encounter`.

Node 20 or later, ES modules only. Types are included.

## Licence and attribution

The code is Apache-2.0. The tables it computes with come from the System
Reference Document 5.2 under CC-BY-4.0; see [NOTICE](./NOTICE) for the
attribution and what was changed. Anything that shows numbers from this
package alongside SRD text must carry that attribution too.

## Developing

```sh
npm ci
npm run check   # type-check, tests (Vitest), then build and load dist/ in plain Node
```

The sources are TypeScript in `src/`, with extensionless relative imports;
`npm run build` compiles them to `dist/` and adds the `.js` Node's ESM loader
needs. Keep the module pure: no I/O, no framework, no dependency.

Forgejo is this repo's primary home and runs CI; GitHub is its push mirror,
which runs `publish.yml`. Pull requests go to Forgejo.

## Releasing

Bump `version` in `package.json` in the PR that changes behaviour. When it
merges and reaches the GitHub mirror, `publish.yml` checks it, then **stages**
that version on npm through trusted publishing (no token). It is not
installable until a maintainer approves it with 2FA:

```sh
npm stage list @ezquill/rpg-5e
npm stage approve <stage-id>
```

A merge without a bump stages nothing. Consumers (the ezQuill app and its MCP
connector) pin an EXACT version, so bump them after approving.
