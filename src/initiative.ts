/**
 * Initiative at the table (epic E:79, T:981): the order combatants act in,
 * whose turn comes next, condition durations and the coarse health the party
 * sees. Pure, so the DM's screen and the player's apply the same rules.
 *
 * The server stores the order AS SENT (`campaign_play_state.combatants`,
 * migration 000094) and never re-sorts it: `orderCombatants` sorts a fresh
 * roll, and the DM may then move a tie by hand. `nextTurn` and `healthOf`
 * mirror the API (api/internal/core/playstate/turn.go Advance, and the
 * player projection in api/internal/core/play/play_state.go), so the screen
 * can preview the click; the two are tested against the same cases.
 *
 * SRD 5.2, "Initiative": combatants act in descending initiative order. Ties
 * are the DM's to settle; the usual table rule, and this default, is the
 * higher Dexterity first, which is what `tiebreak` carries.
 */

export type CombatantKind = 'seat' | 'monster' | 'npc'

/** A condition on a monster or NPC. A PC's are on its sheet. */
export interface TimedCondition {
  /** An SRD condition id ("prone") or the DM's own words ("marked"). */
  name: string
  /** Counts down at the end of its bearer's turn; gone at 0. Absent: until removed. */
  roundsLeft?: number
  /** Absent is true: most conditions are visible at the table. */
  visibleToParty?: boolean
}

/** What these rules need of a combatant; the services' types satisfy it. */
export interface InitiativeCombatant {
  id: string
  kind: CombatantKind
  /** The rolled total; absent until rolled. */
  initiative?: number
  /** Orders equal initiatives, higher first (the Dexterity score or modifier). */
  tiebreak: number
  /** A monster's or NPC's; on a PC, the DM screen's hint of its derived maximum. */
  maxHp?: number
  /** A monster's or NPC's damage taken. A PC's is on its sheet. */
  damage?: number
  conditions?: TimedCondition[]
  /**
   * A PC's condition clock (T:1036): rounds left per condition name. The
   * conditions are its sheet's; this holds only how long each lasts, and the
   * server takes a condition off the sheet when its clock runs out.
   */
  conditionRounds?: Record<string, number>
  /**
   * Off the players' screen entirely (D:52 Q4): not in their order, not
   * counted, and on its turn they see no active marker. Monsters and NPCs only.
   */
  hiddenFromParty?: boolean
}

export interface TurnState<C extends InitiativeCombatant> {
  /** 0 while initiative is being rolled. */
  round: number
  turnIndex: number
  combatants: C[]
}

export type Health = 'healthy' | 'bloodied' | 'down'

/**
 * The initiative order: highest initiative first, unrolled combatants last,
 * ties by the higher tiebreak, then by id so the order never flickers.
 * Returns a new array; the input is not touched.
 */
export function orderCombatants<C extends InitiativeCombatant>(combatants: readonly C[]): C[] {
  return [...combatants].sort((a, b) => {
    const ia = a.initiative ?? Number.NEGATIVE_INFINITY
    const ib = b.initiative ?? Number.NEGATIVE_INFINITY
    if (ia !== ib) return ib - ia
    if (a.tiebreak !== b.tiebreak) return b.tiebreak - a.tiebreak
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

/**
 * Whether a combatant takes its turn. A monster or NPC at 0 hit points is
 * skipped; a PC never is, since at 0 it still rolls death saves.
 */
export function combatantActs(c: InitiativeCombatant): boolean {
  if (c.kind === 'seat') return true
  const max = c.maxHp ?? 0
  return !(max > 0 && (c.damage ?? 0) >= max)
}

/** The conditions after their bearer's turn ends: durations down by one, expired ones gone. */
export function tickConditions(conditions: readonly TimedCondition[]): TimedCondition[] {
  const out: TimedCondition[] = []
  for (const c of conditions) {
    if (c.roundsLeft === undefined) {
      out.push(c)
    } else if (c.roundsLeft - 1 > 0) {
      out.push({ ...c, roundsLeft: c.roundsLeft - 1 })
    }
  }
  return out
}

/**
 * One advance, as the server records it for Previous turn (T:1040,
 * api/internal/core/playstate TurnRecord): turns by combatant id, the
 * durations ticked with their value BEFORE, the monster conditions removed
 * with their index, and a PC's clocks that ran out. `sheetRemoved` is the
 * server's alone (it writes the sheet) and is only carried through here.
 */
export interface TurnRecord {
  fromRound: number
  fromTurn: number
  fromId?: string
  toRound: number
  toId: string
  ticked?: { name: string; roundsLeft: number }[]
  removed?: { index: number; condition: TimedCondition }[]
  expired?: string[]
  sheetRemoved?: { index: number; name: string }[]
}

/**
 * The fight one turn on, as POST …/play-state/next-turn computes it.
 *
 * Round 0 starts round 1 at the first combatant who acts. Otherwise the
 * combatant whose turn ends has its conditions ticked (a PC's clock too), and
 * the turn passes to the next who acts, wrapping into the next round. When
 * nobody acts, it moves by one anyway.
 */
export function nextTurn<C extends InitiativeCombatant>(state: TurnState<C>): TurnState<C> {
  return advanceTurn(state)?.state ?? state
}

/** `nextTurn` with the record of what it did (playstate.Advance); null for an empty fight. */
export function advanceTurn<C extends InitiativeCombatant>(
  state: TurnState<C>
): { state: TurnState<C>; record: TurnRecord } | null {
  const n = state.combatants.length
  if (n === 0) return null
  const current = state.turnIndex >= 0 && state.turnIndex < n ? state.turnIndex : 0
  const record: TurnRecord = {
    fromRound: state.round,
    fromTurn: current,
    fromId: state.combatants[current].id,
    toRound: 0,
    toId: '',
  }
  let next: TurnState<C>
  if (state.round === 0) {
    const k = nextActing(state.combatants, -1)
    next = { ...state, round: 1, turnIndex: k % n }
  } else {
    const combatants = state.combatants.map((c, i) => (i === current ? tick(c, record) : c))
    const k = nextActing(combatants, current)
    next = { ...state, combatants, round: state.round + Math.floor(k / n), turnIndex: k % n }
  }
  record.toRound = next.round
  record.toId = next.combatants[next.turnIndex].id
  return { state: next, record }
}

function tick<C extends InitiativeCombatant>(c: C, record: TurnRecord): C {
  if (c.kind === 'seat') {
    if (!c.conditionRounds || Object.keys(c.conditionRounds).length === 0) return c
    const rounds: Record<string, number> = {}
    for (const name of Object.keys(c.conditionRounds).sort()) {
      const left = c.conditionRounds[name]
      if (left <= 1) {
        ;(record.expired ??= []).push(name)
      } else {
        ;(record.ticked ??= []).push({ name, roundsLeft: left })
        rounds[name] = left - 1
      }
    }
    const { conditionRounds: _old, ...rest } = c
    return Object.keys(rounds).length > 0 ? { ...c, conditionRounds: rounds } : (rest as C)
  }
  if (!c.conditions || c.conditions.length === 0) return c
  c.conditions.forEach((cond, index) => {
    if (cond.roundsLeft === undefined) return
    if (cond.roundsLeft - 1 > 0) (record.ticked ??= []).push({ name: cond.name, roundsLeft: cond.roundsLeft })
    else (record.removed ??= []).push({ index, condition: cond })
  })
  return { ...c, conditions: tickConditions(c.conditions) }
}

/**
 * The advance `record` describes, undone (POST …/play-state/previous-turn,
 * playstate.Rewind): round and turn back, durations given back, removed
 * monster conditions put back where they were. Null when the fight no longer
 * stands where that advance left it (another round, another combatant
 * acting, or the one it gives the turn back to has left).
 */
export function rewindTurn<C extends InitiativeCombatant>(state: TurnState<C>, record: TurnRecord): TurnState<C> | null {
  const n = state.combatants.length
  const at = state.combatants[state.turnIndex]
  if (n === 0 || state.round !== record.toRound || !at || at.id !== record.toId) return null
  let from = record.fromTurn
  if (record.fromId) {
    from = state.combatants.findIndex((c) => c.id === record.fromId)
    if (from < 0) return null
  } else if (from < 0 || from >= n) {
    from = 0
  }
  let combatants = state.combatants
  if (record.fromRound > 0) {
    combatants = state.combatants.map((c, i) => {
      if (i !== from) return c
      if (c.kind === 'seat') {
        const rounds: Record<string, number> = { ...(c.conditionRounds ?? {}) }
        for (const t of record.ticked ?? []) rounds[t.name] = t.roundsLeft
        for (const name of record.expired ?? []) rounds[name] = 1
        const { conditionRounds: _old, ...rest } = c
        return Object.keys(rounds).length > 0 ? { ...c, conditionRounds: rounds } : (rest as C)
      }
      let conditions = (c.conditions ?? []).map((cond) => {
        const t = record.ticked?.find((x) => x.name === cond.name)
        return t ? { ...cond, roundsLeft: t.roundsLeft } : cond
      })
      for (const r of record.removed ?? []) {
        if (conditions.some((x) => x.name === r.condition.name)) continue
        const idx = Math.min(Math.max(r.index, 0), conditions.length)
        conditions = [...conditions.slice(0, idx), r.condition, ...conditions.slice(idx)]
      }
      return { ...c, conditions }
    })
  }
  return { ...state, combatants, round: record.fromRound, turnIndex: from }
}

/**
 * The turn pointer back by one, restoring nothing (playstate.StepBack): what
 * Previous turn does with no advance to undo. Round 1's first turn and round
 * 0 stay where they are.
 */
export function stepBack<C extends InitiativeCombatant>(state: TurnState<C>): TurnState<C> {
  const n = state.combatants.length
  if (n === 0 || state.round < 1) return state
  if (state.turnIndex >= n) return { ...state, turnIndex: n - 1 }
  if (state.turnIndex > 0) return { ...state, turnIndex: state.turnIndex - 1 }
  if (state.round === 1) return state
  return { ...state, round: state.round - 1, turnIndex: n - 1 }
}

function nextActing(combatants: readonly InitiativeCombatant[], from: number): number {
  const n = combatants.length
  for (let step = 1; step <= n; step++) {
    if (combatantActs(combatants[(from + step) % n])) return from + step
  }
  return from + 1
}

/**
 * The coarse health the party reads: "down" at 0 hit points, "bloodied" at
 * half the maximum or below, "healthy" otherwise, including when no maximum
 * is known. A PC with no maximum known is "down" when unconscious or dead.
 */
export function healthOf(
  maxHp: number | undefined,
  damage: number | undefined,
  opts: { unconscious?: boolean; dead?: boolean } = {}
): Health {
  if (opts.dead || isDown(maxHp, damage) || (!(maxHp !== undefined && maxHp > 0) && opts.unconscious)) return 'down'
  if (isBloodied(maxHp, damage)) return 'bloodied'
  return 'healthy'
}

/** At 0 hit points: damage at or past a known maximum. */
export function isDown(maxHp: number | undefined, damage: number | undefined): boolean {
  return maxHp !== undefined && maxHp > 0 && (damage ?? 0) >= maxHp
}

/**
 * "Bloodied": current hit points at or below half the maximum, rounded down
 * (current ≤ floor(max/2)), and not yet down. No known maximum is never
 * bloodied. The API's playstate.Bloodied is the same rule.
 */
export function isBloodied(maxHp: number | undefined, damage: number | undefined): boolean {
  if (maxHp === undefined || maxHp <= 0 || isDown(maxHp, damage)) return false
  return maxHp - Math.max(0, damage ?? 0) <= Math.floor(maxHp / 2)
}

/**
 * The combatants the party sees, in order: a combatant the DM marked
 * `hiddenFromParty` is left out entirely, as the player projection does.
 */
export function partyOrder<C extends InitiativeCombatant>(combatants: readonly C[]): C[] {
  return combatants.filter((c) => !c.hiddenFromParty)
}

/** The conditions the party sees on a monster or NPC. */
export function visibleConditions(conditions: readonly TimedCondition[] | undefined): TimedCondition[] {
  return (conditions ?? []).filter((c) => c.visibleToParty !== false)
}
