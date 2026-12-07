/**
 * @ezquill/rpg-5e: the 5e-compatible rules math ezQuill computes, shared by
 * the web app and the MCP connector (ezquill DEC:272).
 *
 * Pure: no I/O, no React, no framework. Every module is also importable on
 * its own (`@ezquill/rpg-5e/encounter`), which is how the app's code reads it.
 * This barrel is for a consumer that wants one import.
 */
export * from './tables'
export * from './encounter'
export * from './party'
export * from './character-tables'
export * from './sheet'
export * from './format'
export * from './sheet-edit'
export * from './facts'
export * from './resolve-facts'
export * from './attacks'
export * from './derive'
export * from './play'
export * from './homebrew'
export * from './initiative'
export * from './level-up'
export * from './builder-tables'
export * from './builder'
export * from './dice'
