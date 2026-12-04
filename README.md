# @ezquill/rpg-5e

The 5e-compatible rules math [ezQuill](https://ezquill.com) computes, as one
pure, dependency-free package. The ezQuill web app and the ezQuill MCP
connector both use it, so an agent and the app report the same encounter
difficulty and the same armor class.

- **Encounters** (`encounter`, `party`): an encounter's stored shape, and its
  difficulty against the party actually seated or a stated test party, by the
  SRD 5.2 XP budgets. There is no group multiplier: SRD 5.2 dropped it.
- **Character sheets** (`sheet`, `derive`, `play`, `sheet-edit`, `level-up`,
  `builder`): a sheet stores CHOICES, and every number on it is derived by
  `deriveSheet` from those choices and the rules facts it resolves to.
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

## Where it lives

In the ezQuill repository, `packages/rpg-5e`. The app compiles its sources
directly; `npm run build` here makes the published `dist/`. Changes are made
there, never in a consumer.
