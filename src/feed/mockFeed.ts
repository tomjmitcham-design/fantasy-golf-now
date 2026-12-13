// A made-up but realistic feed: deterministic hole-by-hole scores for every 2027 gameweek.
// Same inputs always give the same tournament, so tests and screenshots are stable.
import { GOLFERS } from '../data/golfers'
import { tournamentForGw } from '../data/schedule'
import type { HoleScore, PlayerEventResult, RoundCard, Tournament } from '../engine/types'
import type { EventSnapshot, EventState, ScoringFeed } from './feed'

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
const byPrice = [...GOLFERS].sort((a, b) => b.price - a.price || a.id - b.id)

/** Which golfers enter: stars skip some regular events; LIV players only play majors. */
export function mockField(t: Tournament): number[] {
  const r = rng(t.week * 7919 + 13)
  const pool = byPrice.filter((g) => t.type === 'maj' || g.status !== 'LIV')
  if (t.type === 'po' || t.type === 'tc') return pool.slice(0, t.fieldSize).map((g) => g.id)
  const out: number[] = []
  for (const [i, g] of pool.entries()) {
    if (out.length >= t.fieldSize) break
    let p: number
    if (t.type === 'sig') p = i < 60 ? 0.97 : i < 90 ? 0.35 : 0
    else if (t.type === 'maj') p = i < 110 ? 0.97 : 0.55
    else if (t.type === 'pla') p = i < 120 ? 0.95 : 0.3
    else p = i < 15 ? 0.3 : i < 50 ? 0.55 : 0.85 // regular events: big names often rest
    if (r() < p) out.push(g.id)
  }
  return out
}

function holeDiff(r: () => number, skill: number): number {
  // skill ~ 0 (bench fodder) .. 1 (world no.1)
  const x = r()
  const eagle = 0.012 + 0.01 * skill
  const birdie = eagle + 0.17 + 0.08 * skill
  const par = birdie + 0.62 - 0.03 * skill
  const bogey = par + 0.15 - 0.04 * skill
  const dbl = bogey + 0.03
  if (x < 0.0015) return -3
  if (x < eagle) return -2
  if (x < birdie) return -1
  if (x < par) return 0
  if (x < bogey) return 1
  if (x < dbl) return 2
  return 3
}

interface FullEvent {
  field: number[]
  /** Complete 72-hole (or 36 for cut players) cards. */
  cards: Map<number, { rounds: number[][]; wd: number | null }>
}

const cache = new Map<number, FullEvent>()

function fullEvent(gw: number): FullEvent {
  const hit = cache.get(gw)
  if (hit) return hit
  const t = tournamentForGw(gw)
  const field = mockField(t)
  const r = rng(gw * 104729 + 7)
  const cards = new Map<number, { rounds: number[][]; wd: number | null }>()
  for (const id of field) {
    const g = GOLFERS.find((x) => x.id === id)!
    const skill = Math.min(1, Math.max(0, (g.price - 45) / 105))
    const form = (r() - 0.5) * 0.5 // this week's form
    const rounds: number[][] = []
    for (let k = 0; k < 4; k++) rounds.push(PARS.map(() => holeDiff(r, Math.min(1, Math.max(0, skill + form)))))
    const wd = r() < 0.012 ? 1 + Math.floor(r() * 3) : null // withdraws during round 1..3
    cards.set(id, { rounds, wd })
  }
  const ev = { field, cards }
  cache.set(gw, ev)
  return ev
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)
const toCard = (round: number, diffs: number[], holes: number): RoundCard => ({
  round: round as 1 | 2 | 3 | 4,
  holes: diffs.slice(0, holes).map((d, i): HoleScore => ({ hole: i + 1, par: PARS[i], strokes: PARS[i] + d })),
})

/** Builds the leaderboard as it stood after `thru` (round 1-4, holes 0-18 in that round). */
export function mockSnapshot(gw: number, state: EventState, thru = { round: 4, hole: 18 }): EventSnapshot {
  const t = tournamentForGw(gw)
  const ev = fullEvent(gw)
  if (state === 'upcoming') return { gw, state, thru: { round: 0, hole: 0 }, results: [] }
  const final = state === 'final'
  const R = final ? 4 : thru.round
  const H = final ? 18 : thru.hole
  const holesIn = (k: number) => (k + 1 < R ? 18 : k + 1 === R ? H : 0)

  // Cut after round 2 once round 2 is complete.
  const cutDone = t.cutTop > 0 && (R > 2 || (R === 2 && H === 18))
  const madeCut = new Set(ev.field)
  if (cutDone) {
    const live = ev.field.filter((id) => !ev.cards.get(id)!.wd || ev.cards.get(id)!.wd! > 2)
    const tot = (id: number) => sum(ev.cards.get(id)!.rounds[0]) + sum(ev.cards.get(id)!.rounds[1])
    const sorted = [...live].sort((a, b) => tot(a) - tot(b))
    const line = sorted.length >= t.cutTop ? tot(sorted[t.cutTop - 1]) : Infinity
    madeCut.clear()
    for (const id of live) if (tot(id) <= line) madeCut.add(id)
  }

  const results: PlayerEventResult[] = ev.field.map((id) => {
    const c = ev.cards.get(id)!
    const rounds: RoundCard[] = []
    let status: PlayerEventResult['status'] = final ? 'finished' : 'playing'
    for (let k = 0; k < 4; k++) {
      if (k >= 2 && cutDone && !madeCut.has(id)) { status = 'missed_cut'; break }
      if (c.wd != null && k + 1 > c.wd && holesIn(k) > 0) { status = 'wd'; break }
      const n = holesIn(k)
      if (n === 0) break
      // A withdrawal happens 9 holes into the round.
      const holes = c.wd === k + 1 ? Math.min(n, 9) : n
      rounds.push(toCard(k + 1, c.rounds[k], holes))
      if (c.wd === k + 1 && n >= 9) { status = 'wd'; break }
    }
    return { golferId: id, status, rounds, position: null }
  })

  // Positions by total strokes among those still in it; ties share the better place.
  const inIt = results.filter((x) => x.status === 'finished' || x.status === 'playing')
  const strokes = (x: PlayerEventResult) => sum(x.rounds.flatMap((r) => r.holes.map((h) => h.strokes - h.par)))
  inIt.sort((a, b) => strokes(a) - strokes(b) || a.golferId - b.golferId)
  inIt.forEach((x, i) => {
    x.position = i > 0 && strokes(inIt[i - 1]) === strokes(x) ? inIt[i - 1].position : i + 1
  })
  // A playoff settles a tie for first: the first listed wins, the rest share 2nd.
  if (final && inIt.length > 1 && inIt[1].position === 1) {
    for (const x of inIt.slice(1)) if (x.position === 1) x.position = 2
  }
  return { gw, state, thru: { round: R, hole: H }, results }
}

/** A mock feed whose clock is set from outside (the demo controls). */
export class MockFeed implements ScoringFeed {
  readonly name = 'Mock feed (made-up scores)'
  private progress: (gw: number) => { state: EventState; thru?: { round: number; hole: number } }
  constructor(progress: (gw: number) => { state: EventState; thru?: { round: number; hole: number } }) {
    this.progress = progress
  }
  async getField(gw: number) {
    return mockField(tournamentForGw(gw))
  }
  async getEvent(gw: number) {
    const p = this.progress(gw)
    return mockSnapshot(gw, p.state, p.thru)
  }
}
