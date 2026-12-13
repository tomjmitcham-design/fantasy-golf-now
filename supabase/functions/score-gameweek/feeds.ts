// Score feed adapters. Each turns one supplier's data into hole-by-hole rows.
// Pick one with the SCORE_FEED secret: 'espn' (testing), 'manual' (scores typed in), later the licensed feed.

export interface FeedHole { golferId: number; round: number; hole: number; par: number; strokes: number }
export interface FeedPlayer { golferId: number; status: 'playing' | 'finished' | 'missed_cut' | 'wd' | 'dq'; position: number | null }
export interface FeedEvent { holes: FeedHole[]; players: FeedPlayer[]; field: number[]; unmatched: string[] }
export interface FeedAdapter {
  /** cutRound: the round after which the cut is made (2 normally; 3 at The American Express). */
  fetchEvent(ev: { gw: number; feedEventId: string | null; monday: string }, golfers: { id: number; name: string; feed_id: string | null }[], cutRound?: number): Promise<FeedEvent>
}

// Feed spellings that differ from our golfer list (normalised form -> ours).
const ALIASES: Record<string, string> = { danielbrown: 'danbrown' }
const norm = (s: string) => {
  const n = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')
  return ALIASES[n] ?? n
}

/** Matches the supplier's players to ours: by stored feed id first, then by name. */
export function matcher(golfers: { id: number; name: string; feed_id: string | null }[]) {
  const byFeed = new Map(golfers.filter((g) => g.feed_id).map((g) => [g.feed_id!, g.id]))
  const byName = new Map(golfers.map((g) => [norm(g.name), g.id]))
  return (feedId: string, name: string) => byFeed.get(feedId) ?? byName.get(norm(name)) ?? null
}

/** No outside feed: scores come only from the admin correction screen. */
const manual: FeedAdapter = { fetchEvent: async () => ({ holes: [], players: [], field: [], unmatched: [] }) }

/**
 * ESPN's public scoreboard, checked against The American Express 2026 on 13 Dec 2026.
 * ESPN gives each hole's strokes and its score against par, but no cut or WD flag and no
 * tied positions, so those are worked out here from how many holes each player has played.
 */
const espn: FeedAdapter = {
  async fetchEvent(ev, golfers, cutRound = 2) {
    const thu = new Date(ev.monday + 'T12:00:00Z')
    thu.setUTCDate(thu.getUTCDate() + 3)
    const url = `https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=${thu.toISOString().slice(0, 10).replace(/-/g, '')}`
    const data = await (await fetch(url)).json()
    const events = data.events ?? []
    const e = events.find((x: any) => ev.feedEventId && String(x.id) === ev.feedEventId) ?? events[0] // eslint-disable-line @typescript-eslint/no-explicit-any
    const out: FeedEvent = { holes: [], players: [], field: [], unmatched: [] }
    if (!e) return out
    const final = !!e.competitions?.[0]?.status?.type?.completed
    const match = matcher(golfers)
    const rows: { id: number; holes: number; toPar: number; order: number }[] = []
    for (const c of e.competitions?.[0]?.competitors ?? []) {
      const id = match(String(c.athlete?.id ?? c.id), c.athlete?.displayName ?? '')
      if (id == null) { out.unmatched.push(c.athlete?.displayName ?? String(c.id)); continue }
      out.field.push(id)
      let n = 0
      for (const r of c.linescores ?? []) {
        // ESPN marks triple bogey or worse as "OTHER" with no par, so that hole's par comes
        // from the round: round par (strokes minus score to par) less the other holes' pars.
        const hs = (r.linescores ?? []).filter((h: any) => typeof h.value === 'number') // eslint-disable-line @typescript-eslint/no-explicit-any
        const parOf = (h: any) => { const rel = h.scoreType?.displayValue; const p = rel === 'E' ? h.value : h.value - Number(rel); return Number.isFinite(p) && p >= 3 && p <= 5 ? p : null } // eslint-disable-line @typescript-eslint/no-explicit-any
        const known = hs.map(parOf)
        const unknown = known.filter((p: number | null) => p == null).length
        const relRound = r.displayValue === 'E' ? 0 : Number(r.displayValue)
        const roundPar = hs.length === 18 && Number.isFinite(relRound) ? r.value - relRound : null
        hs.forEach((h: any, i: number) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          let par = known[i]
          if (par == null) par = unknown === 1 && roundPar != null ? roundPar - known.reduce((a: number, p: number | null) => a + (p ?? 0), 0) : h.value - 3
          out.holes.push({ golferId: id, round: r.period, hole: h.period, par, strokes: h.value })
          n++
        })
      }
      const toPar = c.score === 'E' ? 0 : Number(c.score)
      rows.push({ id, holes: n, toPar: Number.isFinite(toPar) ? toPar : 999, order: Number(c.order ?? 999) })
    }
    const cutHoles = cutRound * 18
    const maxHoles = Math.max(0, ...rows.map((r) => r.holes))
    const cutMade = maxHoles > cutHoles
    const finished = rows.filter((r) => (final ? r.holes === 72 : !(cutMade && r.holes <= cutHoles)))
    for (const r of rows) {
      let status: FeedPlayer['status'] = 'playing'
      if (final && r.holes === 72) status = 'finished'
      else if (cutMade && r.holes === cutHoles) status = 'missed_cut'
      else if (final || (cutMade && r.holes < cutHoles)) status = 'wd'
      // Ties share the better place; a playoff decides the winner (ESPN lists them first).
      let position: number | null = null
      if (status === 'finished' || status === 'playing') {
        position = 1 + finished.filter((f) => f.toPar < r.toPar).length
        if (final && position === 1 && r.order !== 1) position = 2
      }
      out.players.push({ golferId: r.id, status, position })
    }
    return out
  },
}

export const feeds: Record<string, FeedAdapter> = { espn, manual }
