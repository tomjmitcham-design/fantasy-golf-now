// Classic and head-to-head league tables with the design doc's tie-breaks.

export interface ManagerSeason {
  managerId: string
  /** Net points per gameweek (after hits), tenths, index 0 = GW1. */
  gwPoints: number[]
  transfersMade: number
}

export interface ClassicRow {
  managerId: string
  total: number
  gw: number
  rank: number
}

/** Ranked on total, then best single gameweek, then fewest transfers. */
export function classicTable(ms: ManagerSeason[], upToGw: number, startGw = 1): ClassicRow[] {
  const rows = ms.map((m) => {
    const pts = m.gwPoints.slice(startGw - 1, upToGw)
    return { m, total: pts.reduce((a, b) => a + b, 0), best: Math.max(0, ...pts), gw: m.gwPoints[upToGw - 1] ?? 0 }
  })
  rows.sort((a, b) => b.total - a.total || b.best - a.best || a.m.transfersMade - b.m.transfersMade)
  let rank = 0
  return rows.map((r, i) => {
    const prev = rows[i - 1]
    if (!prev || prev.total !== r.total || prev.best !== r.best || prev.m.transfersMade !== r.m.transfersMade) rank = i + 1
    return { managerId: r.m.managerId, total: r.total, gw: r.gw, rank }
  })
}

export const AVERAGE = '__average__'

/** Round-robin fixtures (circle method). Odd leagues add "Average". Repeats once all have met. */
export function h2hFixtures(ids: string[], gws: number[]): Map<number, [string, string][]> {
  const t = ids.length % 2 ? [...ids, AVERAGE] : [...ids]
  const n = t.length
  const out = new Map<number, [string, string][]>()
  gws.forEach((gw, k) => {
    const r = k % (n - 1)
    const rot = [t[0], ...t.slice(1).map((_, i) => t[1 + ((i + r) % (n - 1))])]
    const pairs: [string, string][] = []
    for (let i = 0; i < n / 2; i++) pairs.push([rot[i], rot[n - 1 - i]])
    out.set(gw, pairs)
  })
  return out
}

export interface H2HRow {
  managerId: string
  played: number
  won: number
  drawn: number
  lost: number
  pointsFor: number
  score: number
}

export function h2hTable(
  fixtures: Map<number, [string, string][]>,
  pointsFor: (id: string, gw: number) => number,
  averageFor: (gw: number) => number,
): H2HRow[] {
  const t = new Map<string, H2HRow>()
  const row = (id: string) => {
    if (!t.has(id)) t.set(id, { managerId: id, played: 0, won: 0, drawn: 0, lost: 0, pointsFor: 0, score: 0 })
    return t.get(id)!
  }
  for (const [gw, pairs] of fixtures) {
    for (const [a, b] of pairs) {
      const pa = a === AVERAGE ? averageFor(gw) : pointsFor(a, gw)
      const pb = b === AVERAGE ? averageFor(gw) : pointsFor(b, gw)
      for (const [id, mine, theirs] of [[a, pa, pb], [b, pb, pa]] as [string, number, number][]) {
        if (id === AVERAGE) continue
        const r = row(id)
        r.played++
        r.pointsFor += mine
        if (mine > theirs) { r.won++; r.score += 3 } else if (mine === theirs) { r.drawn++; r.score += 1 } else r.lost++
      }
    }
  }
  return [...t.values()].sort((x, y) => y.score - x.score || y.pointsFor - x.pointsFor)
}
