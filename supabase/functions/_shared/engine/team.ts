// A manager's gameweek score: auto-subs, captain/vice, chips and hits.
import { RULES } from './rules.ts'
import type { ChipName, Lineup } from './types.ts'

export interface GolferWeek {
  teed: boolean
  points: number // tenths
}

export interface TeamWeekResult {
  /** Golfers whose points count, in display order. */
  counted: number[]
  /** [starter out, bench player in] */
  subs: [number, number][]
  captainUsed: number | null
  multiplier: number
  pointsBeforeHits: number
  hits: number
  total: number
}

export function scoreTeamWeek(
  lineup: Lineup,
  weeks: Map<number, GolferWeek>,
  chip: ChipName | null,
  hitPoints = 0,
): TeamWeekResult {
  const get = (id: number) => weeks.get(id) ?? { teed: false, points: 0 }
  const starters = lineup.order.slice(0, RULES.starters)
  const bench = lineup.order.slice(RULES.starters)
  const subs: [number, number][] = []
  let counted: number[]

  if (chip === 'stacked_field') {
    counted = [...lineup.order]
  } else {
    counted = [...starters]
    const used = new Set<number>()
    for (let i = 0; i < counted.length; i++) {
      if (get(counted[i]).teed) continue
      const sub = bench.find((b) => !used.has(b) && get(b).teed)
      if (sub == null) continue
      used.add(sub)
      subs.push([counted[i], sub])
      counted[i] = sub
    }
  }

  const multiplier = chip === 'captain_fantastic' ? RULES.tripleCaptainMultiplier : RULES.captainMultiplier
  let captainUsed: number | null = null
  if (counted.includes(lineup.captain) && get(lineup.captain).teed) captainUsed = lineup.captain
  else if (counted.includes(lineup.vice) && get(lineup.vice).teed) captainUsed = lineup.vice

  let pts = 0
  for (const id of counted) {
    const p = get(id).points
    if (id === captainUsed) pts += p < 0 ? 0 : p * multiplier // captain floored at 0
    else pts += p
  }
  return { counted, subs, captainUsed, multiplier, pointsBeforeHits: pts, hits: hitPoints, total: pts - hitPoints }
}
