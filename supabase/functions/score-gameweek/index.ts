// Weekly scoring job. Called every 10 minutes by pg_cron (migration 0008), or by an admin from the site.
// Deployed with verify_jwt off: allowed() below does the checking.
//   { action: 'lock', gw }      deadline passed: carry lineups forward, mark the week live
//   { action: 'sync', gw }      pull scores from the feed into hole_scores (manual fixes are kept)
//   { action: 'score', gw }     work out golfer and team points, ranks and the week's averages
//   { action: 'finalize', gw }  roll free transfers on, undo Mulligans, mark the week final
//   { action: 'auto' }          what the schedule calls: lock/sync/score whatever is due
import { createClient } from 'npm:@supabase/supabase-js@2'
import { scoreGolferWeek } from '../_shared/engine/scoring.ts'
import { scoreTeamWeek, type GolferWeek } from '../_shared/engine/team.ts'
import type { ChipName, PlayerEventResult, RoundCard } from '../_shared/engine/types.ts'
import { feeds } from './feeds.ts'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
// The admin screen calls this from the browser, so answer the browser's CORS check.
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })
const must = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data }

async function allowed(req: Request) {
  // The schedule (pg_cron) sends a secret kept in private_settings, which only the service role can read.
  const cron = req.headers.get('x-cron-secret')
  if (cron) {
    const r = await db.from('private_settings').select('value').eq('key', 'cron_secret').maybeSingle()
    return !!r.data?.value && r.data.value === cron
  }
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
  if (!token) return false
  if (token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) return true
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } } })
  const r = await user.rpc('is_admin')
  return r.data === true
}

async function sync(gw: number) {
  const ev = must(await db.from('gameweeks').select('feed_event_id,monday,cut_round').eq('gw', gw).single()) as Row
  const feed = feeds[Deno.env.get('SCORE_FEED') ?? 'espn']
  const golfers = must(await db.from('golfers').select('id,name,feed_id')) as { id: number; name: string; feed_id: string | null }[]
  const out = await feed.fetchEvent({ gw, feedEventId: ev.feed_event_id, monday: ev.monday }, golfers, ev.cut_round ?? 2)
  const manual = new Set((must(await db.from('hole_scores').select('golfer_id,round,hole').eq('gw', gw).eq('source', 'manual')) as Row[]).map((h) => `${h.golfer_id}:${h.round}:${h.hole}`))
  const rows = out.holes.filter((h) => !manual.has(`${h.golferId}:${h.round}:${h.hole}`))
    .map((h) => ({ gw, golfer_id: h.golferId, round: h.round, hole: h.hole, par: h.par, strokes: h.strokes, source: 'feed', updated_at: new Date().toISOString() }))
  for (let i = 0; i < rows.length; i += 1000) must(await db.from('hole_scores').upsert(rows.slice(i, i + 1000)))
  const res = out.players.map((p) => ({ gw, golfer_id: p.golferId, status: p.status, position: p.position, units: 0, points: 0 }))
  if (res.length) must(await db.from('golfer_results').upsert(res, { ignoreDuplicates: false }))
  if (out.field.length) must(await db.from('field_entries').upsert(out.field.map((id) => ({ gw, golfer_id: id, status: 'committed' }))))
  return { holes: rows.length, players: res.length, unmatched: out.unmatched }
}

async function score(gw: number) {
  const holes = must(await db.from('hole_scores').select('golfer_id,round,hole,par,strokes').eq('gw', gw).limit(100000)) as Row[]
  const results = must(await db.from('golfer_results').select('golfer_id,status,position').eq('gw', gw)) as Row[]
  const cards = new Map<number, RoundCard[]>()
  for (const h of holes) {
    const rs = cards.get(h.golfer_id) ?? []
    cards.set(h.golfer_id, rs)
    let r = rs.find((x) => x.round === h.round)
    if (!r) { r = { round: h.round, holes: [] }; rs.push(r) }
    r.holes.push({ hole: h.hole, par: h.par, strokes: h.strokes })
  }
  const weeks = new Map<number, GolferWeek>()
  const upd: Row[] = []
  for (const [id, rounds] of cards) {
    const st = results.find((r) => r.golfer_id === id)
    const res: PlayerEventResult = { golferId: id, rounds: rounds.sort((a, b) => a.round - b.round), status: st?.status ?? 'playing', position: st?.position ?? null }
    const w = scoreGolferWeek(res)
    weeks.set(id, { teed: rounds.some((r) => r.holes.length > 0), points: w.points })
    upd.push({ gw, golfer_id: id, status: res.status, position: res.position, units: w.totalUnits, points: w.points })
  }
  for (let i = 0; i < upd.length; i += 1000) must(await db.from('golfer_results').upsert(upd.slice(i, i + 1000)))

  // Team scores for every manager with a lineup this week.
  const picks = must(await db.from('picks').select('manager_id,slot,golfer_id,is_captain,is_vice').eq('gw', gw).limit(1000000)) as Row[]
  const mgws = new Map((must(await db.from('manager_gameweeks').select('manager_id,chip,hits').eq('gw', gw).limit(1000000)) as Row[]).map((m) => [m.manager_id, m]))
  const byMgr = new Map<string, Row[]>()
  for (const p of picks) { const a = byMgr.get(p.manager_id) ?? []; a.push(p); byMgr.set(p.manager_id, a) }
  const totals: { manager_id: string; gw: number; points: number }[] = []
  for (const [mid, ps] of byMgr) {
    ps.sort((a, b) => a.slot - b.slot)
    const lineup = { order: ps.map((p) => p.golfer_id), captain: ps.find((p) => p.is_captain)?.golfer_id, vice: ps.find((p) => p.is_vice)?.golfer_id }
    const mg = mgws.get(mid)
    const r = scoreTeamWeek(lineup, weeks, (mg?.chip ?? null) as ChipName | null, mg?.hits ?? 0)
    totals.push({ manager_id: mid, gw, points: r.total })
  }
  // Gameweek rank, and overall rank on season total.
  totals.sort((a, b) => b.points - a.points)
  const rankOf = new Map<string, number>()
  totals.forEach((t, i) => rankOf.set(t.manager_id, i > 0 && totals[i - 1].points === t.points ? rankOf.get(totals[i - 1].manager_id)! : i + 1))
  const prev = must(await db.from('manager_gameweeks').select('manager_id,points').lt('gw', gw).limit(10000000)) as Row[]
  const season = new Map<string, number>()
  for (const p of prev) season.set(p.manager_id, (season.get(p.manager_id) ?? 0) + (p.points ?? 0))
  for (const t of totals) season.set(t.manager_id, (season.get(t.manager_id) ?? 0) + t.points)
  const order = [...season].sort((a, b) => b[1] - a[1])
  const overall = new Map<string, number>()
  order.forEach(([id, v], i) => overall.set(id, i > 0 && order[i - 1][1] === v ? overall.get(order[i - 1][0])! : i + 1))
  const rows = totals.map((t) => ({ ...t, gw_rank: rankOf.get(t.manager_id), overall_rank: overall.get(t.manager_id) }))
  for (let i = 0; i < rows.length; i += 1000) must(await db.from('manager_gameweeks').upsert(rows.slice(i, i + 1000), { onConflict: 'manager_id,gw' }))
  const n = totals.length
  must(await db.from('gameweeks').update({
    avg_points: n ? Math.round(totals.reduce((a, t) => a + t.points, 0) / n) : null,
    top_points: n ? totals[0].points : null, managers_count: n,
  }).eq('gw', gw))
  return { golfers: upd.length, managers: n }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    if (!(await allowed(req))) return json({ error: 'Not allowed' }, 403)
    const { action, gw } = await req.json()
    if (action === 'lock') return json({ carried: must(await db.rpc('lock_gameweek', { p_gw: gw })) })
    if (action === 'sync') return json(await sync(gw))
    if (action === 'score') return json(await score(gw))
    if (action === 'finalize') return json(must(await db.rpc('finalize_gameweek', { p_gw: gw })) ?? { ok: true })
    if (action === 'auto') {
      // Lock any week whose deadline has passed, then sync and score the live week.
      const due = must(await db.from('gameweeks').select('gw,state,deadline').neq('state', 'final').lte('deadline', new Date().toISOString()).order('gw')) as Row[]
      const done: unknown[] = []
      for (const g of due) {
        if (g.state === 'upcoming') done.push({ lock: g.gw, carried: must(await db.rpc('lock_gameweek', { p_gw: g.gw })) })
        done.push({ sync: g.gw, ...(await sync(g.gw)) }, { score: g.gw, ...(await score(g.gw)) })
      }
      return json(done)
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
