// Score feed adapters. Each turns one supplier's data into hole-by-hole rows.
// Pick one with the SCORE_FEED secret: 'espn' (testing), 'manual' (scores typed in), later the licensed feed.

export interface FeedHole { golferId: number; round: number; hole: number; par: number; strokes: number }
export interface FeedPlayer { golferId: number; status: 'playing' | 'finished' | 'missed_cut' | 'wd' | 'dq'; position: number | null }
export interface FeedEvent { holes: FeedHole[]; players: FeedPlayer[]; field: number[]; unmatched: string[] }
export interface FeedAdapter {
  fetchEvent(ev: { gw: number; feedEventId: string | null; monday: string }, golfers: { id: number; name: string; feed_id: string | null }[]): Promise<FeedEvent>
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')

/** Matches the supplier's players to ours: by stored feed id first, then by name. */
export function matcher(golfers: { id: number; name: string; feed_id: string | null }[]) {
  const byFeed = new Map(golfers.filter((g) => g.feed_id).map((g) => [g.feed_id!, g.id]))
  const byName = new Map(golfers.map((g) => [norm(g.name), g.id]))
  return (feedId: string, name: string) => byFeed.get(feedId) ?? byName.get(norm(name)) ?? null
}

/** No outside feed: scores come only from the admin correction screen. */
const manual: FeedAdapter = { fetchEvent: async () => ({ holes: [], players: [], field: [], unmatched: [] }) }

/**
 * ESPN's public scoreboard. NOT YET CHECKED against real data: the field names below follow
 * ESPN's usual layout and must be confirmed with a sample before the friends test.
 */
const espn: FeedAdapter = {
  async fetchEvent(ev, golfers) {
    const d = ev.monday.replace(/-/g, '')
    const url = `https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=${d}`
    const data = await (await fetch(url)).json()
    const events = data.events ?? []
    const e = events.find((x: any) => !ev.feedEventId || String(x.id) === ev.feedEventId) ?? events[0] // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!e) return { holes: [], players: [], field: [], unmatched: [] }
    const match = matcher(golfers)
    const out: FeedEvent = { holes: [], players: [], field: [], unmatched: [] }
    for (const c of e.competitions?.[0]?.competitors ?? []) {
      const id = match(String(c.athlete?.id ?? c.id), c.athlete?.displayName ?? '')
      if (id == null) { out.unmatched.push(c.athlete?.displayName ?? String(c.id)); continue }
      out.field.push(id)
      for (const r of c.linescores ?? []) {
        for (const h of r.linescores ?? []) {
          if (typeof h.value !== 'number') continue
          const par = h.par ?? (h.scoreType?.displayValue === 'E' ? h.value : h.value - Number(h.scoreType?.displayValue ?? 0))
          out.holes.push({ golferId: id, round: r.period, hole: h.period, par, strokes: h.value })
        }
      }
      const st = String(c.status?.type?.name ?? '').toUpperCase()
      const status = st.includes('CUT') ? 'missed_cut' : st.includes('WD') || st.includes('WITHDRAW') ? 'wd' : st.includes('DQ') ? 'dq' : e.status?.type?.completed ? 'finished' : 'playing'
      const pos = parseInt(String(c.status?.position?.displayName ?? c.order ?? '').replace(/^T/, ''), 10)
      out.players.push({ golferId: id, status, position: Number.isFinite(pos) ? pos : null })
    }
    return out
  },
}

export const feeds: Record<string, FeedAdapter> = { espn, manual }
