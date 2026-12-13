// Season statistics per golfer, from finished gameweeks.
import { GOLFERS } from '../data/golfers'
import { golferWeeks, managers, snapshot, type GameState } from './game'

export interface GolferSeason {
  id: number
  total: number
  form: number
  events: number
  cuts: number
  top10: number
  wins: number
  birdies: number
  eagles: number
  bogeyFree: number
  selectedBy: number
  weeks: { gw: number; points: number; position: number | null; status: string; rounds: number[] }[]
}

let memo: { key: string; v: Map<number, GolferSeason> } | null = null

export function finishedGws(s: GameState): number[] {
  const last = s.clock.phase === 'season_over' ? s.clock.gw : s.clock.gw - 1
  return Array.from({ length: Math.max(0, last) }, (_, i) => i + 1)
}

export function golferSeasons(s: GameState): Map<number, GolferSeason> {
  const owners = managers(s)
  const key = JSON.stringify([s.clock, s.me?.squad.players.map((p) => p.golferId)])
  if (memo?.key === key) return memo.v
  const out = new Map<number, GolferSeason>()
  for (const g of GOLFERS) {
    const owned = owners.filter((m) => m.squad.players.some((p) => p.golferId === g.id)).length
    out.set(g.id, { id: g.id, total: 0, form: 0, events: 0, cuts: 0, top10: 0, wins: 0, birdies: 0, eagles: 0, bogeyFree: 0, selectedBy: owners.length ? (owned / owners.length) * 100 : 0, weeks: [] })
  }
  for (const gw of finishedGws(s)) {
    for (const [id, w] of golferWeeks(snapshot(gw, s.clock))) {
      const x = out.get(id)!
      x.total += w.points
      x.events++
      if (w.res.status === 'finished') x.cuts++
      if (w.res.position != null && w.res.status === 'finished' && w.res.position <= 10) x.top10++
      if (w.res.position === 1 && w.res.status === 'finished') x.wins++
      for (const r of w.res.rounds) for (const h of r.holes) { if (h.strokes - h.par === -1) x.birdies++; if (h.strokes - h.par <= -2) x.eagles++ }
      x.bogeyFree += w.bd.rounds.filter((r) => r.bogeyFree > 0).length
      x.weeks.push({ gw, points: w.points, position: w.res.position, status: w.res.status, rounds: w.res.rounds.map((r) => r.holes.reduce((a, h) => a + h.strokes, 0)) })
    }
  }
  for (const x of out.values()) {
    const last4 = x.weeks.slice(-4)
    x.form = last4.length ? last4.reduce((a, w) => a + w.points, 0) / last4.length : 0
  }
  memo = { key, v: out }
  return out
}
