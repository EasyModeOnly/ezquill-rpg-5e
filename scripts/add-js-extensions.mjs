/**
 * Gives every relative import in the built output its `.js` extension.
 *
 * The sources import `./tables`, which is what the app's bundler, Jest and
 * the root tsconfig (moduleResolution "bundler") all expect. Node's ESM loader
 * resolves only a full file name, so the published JS must say `./tables.js`.
 * Rewriting the output, rather than the sources, keeps the app's 90-odd
 * importers and its tooling exactly as they were. Declarations get the same
 * treatment, so a consumer on moduleResolution "nodenext" resolves them too.
 *
 * Usage: node scripts/add-js-extensions.mjs <dir>
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RELATIVE = /(\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+?)\2/g;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(js|d\.ts)$/.test(name)) rewrite(path);
  }
}

function rewrite(path) {
  const before = readFileSync(path, 'utf8');
  const after = before.replace(RELATIVE, (match, lead, quote, spec) =>
    /\.(js|json)$/.test(spec) ? match : `${lead}${quote}${spec}.js${quote}`
  );
  if (after !== before) writeFileSync(path, after);
}

const dir = process.argv[2];
if (!dir) {
  console.error('usage: add-js-extensions.mjs <dir>');
  process.exit(1);
}
walk(dir);
