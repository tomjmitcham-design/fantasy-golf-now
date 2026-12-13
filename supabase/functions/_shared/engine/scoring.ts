// Turns a golfer's hole-by-hole scorecard into game points.
import { SCORING } from './rules.ts'
import type { HoleScore, PlayerEventResult, RoundCard } from './types.ts'

export function holeUnits(h: HoleScore): number {
  const d = h.strokes - h.par
  const s = SCORING.hole
  if (d <= -3) return s.betterThanEagle
  if (h.strokes === 1) return s.betterThanEagle // hole-in-one on a par 3 is "better than eagle"
  if (d === -2) return s.eagle
  if (d === -1) return s.birdie
  if (d === 0) return s.par
  if (d === 1) return s.bogey
  if (d === 2) return s.doubleBogey
  return s.tripleOrWorse
}

export interface RoundBreakdown {
  round: number
  holeUnits: number
  bogeyFree: number
  streaks: number
  lowRound: number
  bounceBacks: number
  strokes: number
  complete: boolean
}

export function roundBreakdown(r: RoundCard): RoundBreakdown {
  const holes = [...r.holes].sort((a, b) => a.hole - b.hole)
  const complete = holes.length === 18
  const b = SCORING.bonus
  let hu = 0
  let streaks = 0
  let run = 0
  let bounce = 0
  let strokes = 0
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i]
    strokes += h.strokes
    hu += holeUnits(h)
    const d = h.strokes - h.par
    // A run of 3+ birdies-or-better earns the streak bonus once (assumption: a run of 6 counts once).
    if (d < 0) {
      run++
      if (run === 3) streaks++
    } else run = 0
    if (i > 0 && d < 0 && holes[i - 1].strokes - holes[i - 1].par > 0) bounce++
  }
  const noDropped = holes.every((h) => h.strokes <= h.par)
  return {
    round: r.round,
    holeUnits: hu,
    bogeyFree: complete && noDropped ? b.bogeyFreeRound : 0,
    streaks: streaks * b.threeBirdieStreak,
    lowRound: complete && strokes <= 64 ? b.roundOf64OrBetter : 0,
    bounceBacks: bounce * b.bounceBack,
    strokes,
    complete,
  }
}

export function finishUnits(position: number | null): number {
  if (position == null) return 0
  for (const [worst, u] of SCORING.finish) if (position <= worst) return u
  return 0
}

export interface GolferWeekBreakdown {
  rounds: RoundBreakdown[]
  allFourUnder70: number
  finish: number
  totalUnits: number
  /** Points in tenths, rounded half up: 73 = 7.3 pts. */
  points: number
}

/** Units -> tenths of a point, halves rounded up (units / 40 points = units / 4 tenths). */
export const unitsToTenths = (units: number) => Math.floor(units / 4 + 0.5)

export function scoreGolferWeek(res: PlayerEventResult): GolferWeekBreakdown {
  const rounds = res.rounds.map(roundBreakdown)
  const four = rounds.length === 4 && rounds.every((r) => r.complete && r.strokes < 70)
  const allFourUnder70 = four ? SCORING.bonus.allFourUnder70 : 0
  // Only players who complete the event get finishing points (no points for WD, DQ or missed cut).
  const finish = res.status === 'finished' ? finishUnits(res.position) : 0
  const totalUnits =
    rounds.reduce((s, r) => s + r.holeUnits + r.bogeyFree + r.streaks + r.lowRound + r.bounceBacks, 0) +
    allFourUnder70 +
    finish
  return { rounds, allFourUnder70, finish, totalUnits, points: unitsToTenths(totalUnits) }
}

/** Did the golfer tee off? (Drives auto-subs and the vice-captain rule.) */
export const teedOff = (res: PlayerEventResult | undefined) =>
  !!res && res.status !== 'not_entered' && res.status !== 'wd_before' && res.rounds.some((r) => r.holes.length > 0)
