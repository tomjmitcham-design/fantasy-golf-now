// The game's state and actions. Today it lives in the browser (localStorage) so the whole
// game can be played and tested without a server. The same shapes map onto the Supabase
// tables in supabase/migrations, which replace this file's storage when we go online.
import { GOLFERS } from '../data/golfers'
import { NUM_GW, tournamentForGw } from '../data/schedule'
import { chipAvailable } from '../engine/chips'
import { RULES } from '../engine/rules'
import { scoreGolferWeek, teedOff, type GolferWeekBreakdown } from '../engine/scoring'
import { scoreTeamWeek, type GolferWeek, type TeamWeekResult } from '../engine/team'
import { newSquad, nextFreeTransfers, quoteTransfers, squadValue, type Squad, type TransferPlan } from '../engine/transfers'
import type { ChipName, Lineup, PlayerEventResult } from '../engine/types'
import { mockField, mockSnapshot, rng } from '../feed/mockFeed'
import type { EventSnapshot } from '../feed/feed'
import { source } from './source'

export const golfer = (id: number) => GOLFERS[id - 1]
export const price = (id: number) => source()?.price(id) ?? Math.round(golfer(id).price * 10)

export interface GwEntry {
  gw: number
  lineup: Lineup
  squad: Squad
  chip: ChipName | null
  transfers: number
  hits: number
}

export interface TransferLog {
  gw: number
  out: number
  in: number
  outPrice: number
  inPrice: number
}

export interface Manager {
  id: string
  name: string
  team: string
  squad: Squad
  lineup: Lineup
  freeTransfers: number
  /** Transfers made for the upcoming deadline so far. */
  pending: { transfers: number; hits: number; chip: ChipName | null; backup: { squad: Squad; lineup: Lineup } | null }
  chips: { chip: ChipName; gw: number }[]
  history: GwEntry[]
  transferLog: TransferLog[]
  /** Online mode: points per gameweek as stored by the scoring job (other managers). */
  remotePoints?: number[]
  remoteTransfers?: number
}

export type Phase = 'pre_deadline' | 'live' | 'season_over'

export interface Clock {
  gw: number
  phase: Phase
  thru: { round: number; hole: number }
}

export interface League {
  id: string
  name: string
  kind: 'classic' | 'h2h'
  code: string
  members: string[]
  startGw: number
  admin: string
}

export interface GameState {
  version: 1
  clock: Clock
  me: Manager | null
  leagues: League[]
  /** Set when playing online (Supabase). */
  online?: {
    email: string
    others: Manager[]
    /** Per gameweek (index 0 = GW1): average, highest, number of managers, my GW rank, my overall rank. */
    summary: { avg: number | null; top: number | null; count: number | null; gwRank: number | null; overallRank: number | null }[]
  }
}

// ---------------------------------------------------------------- feed + points

const snapCache = new Map<string, EventSnapshot>()
export function snapshot(gw: number, clock: Clock): EventSnapshot {
  const online = source()?.snapshot(gw)
  if (online) return online
  const state = gw < clock.gw || clock.phase === 'season_over' ? 'final' : gw === clock.gw && clock.phase === 'live' ? 'live' : 'upcoming'
  const key = `${gw}:${state}:${clock.thru.round}:${clock.thru.hole}`
  let s = snapCache.get(key)
  if (!s) {
    s = mockSnapshot(gw, state, clock.thru)
    snapCache.set(key, s)
  }
  return s
}

const weekCache = new Map<EventSnapshot, Map<number, GolferWeek & { res: PlayerEventResult; bd: GolferWeekBreakdown }>>()
export function golferWeeks(s: EventSnapshot) {
  let m = weekCache.get(s)
  if (!m) {
    m = new Map()
    for (const r of s.results) {
      const bd = scoreGolferWeek(r)
      m.set(r.golferId, { teed: teedOff(r), points: bd.points, res: r, bd })
    }
    weekCache.set(s, m)
  }
  return m
}

export const fieldFor = (gw: number) => source()?.field(gw) ?? new Set(mockField(tournamentForGw(gw)))

export function entryScore(e: GwEntry, clock: Clock): TeamWeekResult {
  return scoreTeamWeek(e.lineup, golferWeeks(snapshot(e.gw, clock)), e.chip, e.hits)
}

// ---------------------------------------------------------------- rival managers (made up)

const FIRST = ['Dan', 'Priya', 'Jamie', 'Chris', 'Sam', 'Alex', 'Ollie', 'Megan', 'Tariq', 'Harriet', 'Luke', 'Ben', 'Gemma', 'Ravi', 'Callum', 'Sophie', 'Kieran', 'Nadia', 'Josh', 'Ellie', 'Marcus', 'Hannah', 'Zara', 'Liam', 'Amir', 'Georgia', 'Rob', 'Freya', 'Will', 'Anya', 'Craig', 'Noor', 'Fin', 'Isla', 'Theo', 'Maya', 'Owen', 'Leah', 'Kofi', 'Ruth']
const TEAMS = ['Real Mulligan', 'Fairway to Heaven', 'Inter Parmy', 'Sporting Lisbunker', 'Borussia Birdiemund', 'Eagle Eyed', 'Chip Off The Old Block', 'Hole in Wun', 'Par Saint-Germain', 'Shank Redemption', 'Tee Total', 'AC Slicelan', 'Bunker Hill United', 'Putt Hutt', 'Grip It and Rip It', 'Albatross Rovers', 'Back Nine Bandits', 'Yips Ahoy', 'Divot Dynamo', 'Sand Wedge Wanderers', 'Dogleg Athletic', 'Lip Out Lions', 'Pin High FC', 'The Shankshire', 'Green Jacket Jacks', 'Bogey Nights', 'Bayern Birdie', 'Olympique Lie', 'Club Fore Brugge', 'Atletico Mid-Iron', 'Wolves of Wedge Street', 'Fore Play FC', 'Slice Girls', 'Tiger Feet', 'Course Correction', 'Links Lovers', 'Out of Bounds XI', 'The Drive Thru', 'Approach Shot FC', 'Clubhouse Legends']
export const NUM_BOTS = 40

function randomSquad(r: () => number): number[] {
  const pool = GOLFERS.filter((g) => g.status !== 'LIV' || r() < 0.3)
  for (let tries = 0; tries < 500; tries++) {
    const prem = pool.filter((g) => g.price >= 10)
    const mid = pool.filter((g) => g.price >= 6.5 && g.price < 10)
    const cheap = pool.filter((g) => g.price < 6.5)
    const pick = (arr: typeof pool, n: number, taken: Set<number>) => {
      const out: number[] = []
      while (out.length < n) {
        const g = arr[Math.floor(r() * arr.length)]
        if (!taken.has(g.id)) { taken.add(g.id); out.push(g.id) }
      }
      return out
    }
    const taken = new Set<number>()
    const ids = [...pick(prem, 2 + Math.floor(r() * 2), taken), ...pick(mid, 5, taken)]
    ids.push(...pick(cheap, 15 - ids.length, taken))
    const cost = ids.reduce((s, id) => s + price(id), 0)
    if (cost <= RULES.budget && cost >= RULES.budget - 40) return ids
  }
  throw new Error('no squad')
}

/** Best-available lineup: in-field golfers first, most expensive first; captain = priciest in field. */
export function autoLineup(ids: number[], gw: number): Lineup {
  const f = fieldFor(gw)
  const sorted = [...ids].sort((a, b) => Number(f.has(b)) - Number(f.has(a)) || price(b) - price(a))
  return { order: sorted, captain: sorted[0], vice: sorted[1] }
}

const botCache = new Map<number, Manager[]>()
/** Bots replay the season up to (not including) `upToGw`: one transfer a week to swap out a non-player. */
export function bots(upToGw: number): Manager[] {
  const hit = botCache.get(upToGw)
  if (hit) return hit
  const out: Manager[] = []
  for (let b = 0; b < NUM_BOTS; b++) {
    const r = rng(9000 + b)
    let squad = newSquad(randomSquad(r), price)
    const m: Manager = {
      id: 'bot' + b, name: FIRST[b % FIRST.length], team: TEAMS[b % TEAMS.length], squad,
      lineup: autoLineup(squad.players.map((p) => p.golferId), 1), freeTransfers: 1,
      pending: { transfers: 0, hits: 0, chip: null, backup: null }, chips: [], history: [], transferLog: [],
    }
    for (let gw = 1; gw < Math.min(upToGw, NUM_GW + 1); gw++) {
      let transfers = 0
      if (gw > 1) {
        const f = fieldFor(gw)
        const ids = squad.players.map((p) => p.golferId)
        const outId = ids.filter((id) => !f.has(id)).sort((a, z) => price(z) - price(a))[0]
        if (outId && r() < 0.8) {
          const budget = squad.bank + price(outId)
          const cands = [...f].filter((id) => !ids.includes(id) && price(id) <= budget).sort((a, z) => price(z) - price(a)).slice(0, 8)
          const inId = cands[Math.floor(r() * cands.length)]
          if (inId) {
            const q = quoteTransfers(squad, { out: [outId], in: [inId] }, price, m.freeTransfers, false)
            if (q.ok && q.hitPoints === 0) { squad = q.newSquad!; transfers = 1; m.transferLog.push({ gw, out: outId, in: inId, outPrice: price(outId), inPrice: price(inId) }) }
          }
        }
      }
      const lineup = autoLineup(squad.players.map((p) => p.golferId), gw)
      let chip: ChipName | null = null
      const t = tournamentForGw(gw)
      if (t.type === 'maj' && r() < 0.35) chip = r() < 0.5 ? 'stacked_field' : 'captain_fantastic'
      if (chip && !chipAvailable(chip, gw, m.chips).ok) chip = null
      if (chip) m.chips.push({ chip, gw })
      m.history.push({ gw, lineup, squad, chip, transfers, hits: 0 })
      m.freeTransfers = nextFreeTransfers(m.freeTransfers, transfers, chip)
    }
    m.squad = squad
    m.lineup = autoLineup(squad.players.map((p) => p.golferId), Math.min(upToGw, NUM_GW))
    out.push(m)
  }
  botCache.set(upToGw, out)
  return out
}

// ---------------------------------------------------------------- state + actions

const KEY = 'golf-gaffer-v1'

export function initialState(): GameState {
  return { version: 1, clock: { gw: 1, phase: 'pre_deadline', thru: { round: 0, hole: 0 } }, me: null, leagues: defaultLeagues() }
}

function defaultLeagues(): League[] {
  return [
    { id: 'lads', name: 'The Clubhouse', kind: 'classic', code: 'CLUB27', members: ['me', ...Array.from({ length: 14 }, (_, i) => 'bot' + i)], startGw: 1, admin: 'bot0' },
    { id: 'work', name: 'Office H2H', kind: 'h2h', code: 'H2HOFF', members: ['me', ...Array.from({ length: 8 }, (_, i) => 'bot' + (14 + i))], startGw: 1, admin: 'bot14' },
  ]
}

export function load(): GameState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s?.version === 1) return s
  } catch { /* fall through */ }
  return initialState()
}
export const save = (s: GameState) => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* storage unavailable: play on without saving */ } }

export function createTeam(s: GameState, name: string, team: string, ids: number[]): GameState {
  const squad = newSquad(ids, price)
  const me: Manager = {
    id: 'me', name, team, squad, lineup: autoLineup(ids, s.clock.gw), freeTransfers: 1,
    pending: { transfers: 0, hits: 0, chip: null, backup: null }, chips: [], history: [], transferLog: [],
  }
  return { ...s, me }
}

export const unlimitedTransfers = (s: GameState) =>
  s.clock.gw === 1 || s.me?.pending.chip === 'wildcard' || s.me?.pending.chip === 'mulligan'

export function makeTransfers(s: GameState, plan: TransferPlan): GameState {
  const me = s.me!
  const free = Math.max(0, me.freeTransfers - me.pending.transfers)
  const q = quoteTransfers(me.squad, plan, price, free, unlimitedTransfers(s))
  if (!q.ok) throw new Error(q.errors.join(' '))
  const ids = q.newSquad!.players.map((p) => p.golferId)
  // Keep the lineup order: incoming golfers take the outgoing golfers' slots.
  const order = me.lineup.order.map((id) => (plan.out.includes(id) ? plan.in[plan.out.indexOf(id)] : id))
  const fix = (id: number) => (ids.includes(id) ? id : order[0])
  const lineup = { order, captain: fix(me.lineup.captain), vice: fix(me.lineup.vice) }
  if (lineup.vice === lineup.captain) lineup.vice = order.find((x) => x !== lineup.captain)!
  const log = plan.out.map((o, i) => ({ gw: s.clock.gw, out: o, in: plan.in[i], outPrice: price(o), inPrice: price(plan.in[i]) }))
  return {
    ...s,
    me: {
      ...me, squad: q.newSquad!, lineup, transferLog: [...me.transferLog, ...log],
      pending: { ...me.pending, transfers: me.pending.transfers + (unlimitedTransfers(s) ? 0 : q.count), hits: me.pending.hits + q.hitPoints },
    },
  }
}

export function setLineup(s: GameState, lineup: Lineup): GameState {
  const starters = lineup.order.slice(0, RULES.starters)
  if (!starters.includes(lineup.captain) || !starters.includes(lineup.vice)) throw new Error('Captain and vice-captain must be in your starting 9.')
  if (lineup.captain === lineup.vice) throw new Error('Captain and vice-captain must be different golfers.')
  return { ...s, me: { ...s.me!, lineup } }
}

export function toggleChip(s: GameState, chip: ChipName): GameState {
  const me = s.me!
  if (me.pending.chip === chip) {
    // Cancelling a Wildcard/Mulligan after transfers isn't allowed (FPL rule).
    if ((chip === 'wildcard' || chip === 'mulligan') && me.transferLog.some((t) => t.gw === s.clock.gw))
      throw new Error('You have made transfers with this chip active, so it can no longer be cancelled.')
    return { ...s, me: { ...me, pending: { ...me.pending, chip: null, backup: null } } }
  }
  if (me.pending.chip) throw new Error('Only one chip per gameweek.')
  const ok = chipAvailable(chip, s.clock.gw, me.chips)
  if (!ok.ok) throw new Error(ok.reason)
  const backup = chip === 'mulligan' ? { squad: me.squad, lineup: me.lineup } : null
  // Playing a Wildcard/Mulligan refunds hits already taken this week (as FPL does).
  const pending = { ...me.pending, chip, backup, ...(chip === 'wildcard' || chip === 'mulligan' ? { hits: 0, transfers: 0 } : {}) }
  return { ...s, me: { ...me, pending } }
}

/** Demo control: the deadline passes and the event starts. */
export function passDeadline(s: GameState): GameState {
  if (!s.me) throw new Error('Pick a squad first.')
  const me = s.me
  const entry: GwEntry = { gw: s.clock.gw, lineup: me.lineup, squad: me.squad, chip: me.pending.chip, transfers: me.pending.transfers, hits: me.pending.hits }
  const chips = me.pending.chip ? [...me.chips, { chip: me.pending.chip, gw: s.clock.gw }] : me.chips
  return { ...s, clock: { ...s.clock, phase: 'live', thru: { round: 1, hole: 0 } }, me: { ...me, history: [...me.history, entry], chips } }
}

/** Demo control: play on through the event, 9 holes at a time. */
export function advancePlay(s: GameState, holes = 9): GameState {
  let { round, hole } = s.clock.thru
  hole += holes
  while (hole > 18) { round++; hole -= 18 }
  if (round > 4 || (round === 4 && hole >= 18)) return finishGameweek(s)
  return { ...s, clock: { ...s.clock, thru: { round, hole } } }
}

export function finishGameweek(s: GameState): GameState {
  const me = s.me!
  const p = me.pending
  let squad = me.squad
  let lineup = me.lineup
  if (p.chip === 'mulligan' && p.backup) ({ squad, lineup } = p.backup)
  const next = s.clock.gw + 1
  const ft = s.clock.gw === 1 ? 1 : nextFreeTransfers(me.freeTransfers, p.transfers, p.chip)
  const clock: Clock = next > NUM_GW ? { gw: NUM_GW, phase: 'season_over', thru: { round: 4, hole: 18 } } : { gw: next, phase: 'pre_deadline', thru: { round: 0, hole: 0 } }
  return { ...s, clock, me: { ...me, squad, lineup, freeTransfers: ft, pending: { transfers: 0, hits: 0, chip: null, backup: null } } }
}

/** Demo control: auto-play whole gameweeks with the current squad (auto lineup) until `gw`. */
export function fastForward(s: GameState, gw: number): GameState {
  let st = s
  while (st.clock.phase !== 'season_over' && st.clock.gw < gw) {
    if (st.clock.phase === 'pre_deadline') {
      st = { ...st, me: { ...st.me!, lineup: autoLineup(st.me!.squad.players.map((p) => p.golferId), st.clock.gw) } }
      st = passDeadline(st)
    }
    st = finishGameweek(st)
  }
  return st
}

// ---------------------------------------------------------------- read models

export function managers(s: GameState): Manager[] {
  if (s.online) return [...(s.me ? [s.me] : []), ...s.online.others]
  const upTo = s.clock.phase === 'pre_deadline' ? s.clock.gw : s.clock.gw + 1
  return [...(s.me ? [s.me] : []), ...bots(upTo)]
}

/** Net points per gameweek for a manager (tenths). Index 0 = GW1. */
export function gwPoints(m: Manager, clock: Clock): number[] {
  if (m.remotePoints) return m.remotePoints
  return m.history.map((e) => entryScore(e, clock).total)
}

export const squadValueOf = (m: Manager) => squadValue(m.squad, price)
export const transfersQuote = (s: GameState, plan: TransferPlan) =>
  quoteTransfers(s.me!.squad, plan, price, Math.max(0, s.me!.freeTransfers - s.me!.pending.transfers), unlimitedTransfers(s))

/** Deadline: Thursday of the event week, 90 minutes before a ~12:40 UK first tee (guess until real tee times). */
export function deadlineOf(gw: number): Date {
  const t = tournamentForGw(gw)
  const d = new Date(t.monday + 'T11:10:00Z')
  d.setUTCDate(d.getUTCDate() + 3)
  return d
}

export const RULE_SUMMARY = RULES
