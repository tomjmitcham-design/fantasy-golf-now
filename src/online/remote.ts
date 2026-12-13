// Loads everything the pages need from Supabase into the same shapes test mode uses,
// and sends player actions to the server functions that enforce the rules.
import { GOLFERS } from '../data/golfers'
import type { EventSnapshot } from '../feed/feed'
import type { ChipName, Lineup, PlayerEventResult, RoundCard } from '../engine/types'
import type { GameState, GwEntry, League, Manager } from '../store/game'
import { setSource } from '../store/source'
import { check, sb } from './client'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const ME = 'me'

function lineupFrom(picks: Row[]): Lineup {
  const p = [...picks].sort((a, b) => a.slot - b.slot)
  return { order: p.map((x) => x.golfer_id), captain: p.find((x) => x.is_captain)?.golfer_id ?? p[0]?.golfer_id, vice: p.find((x) => x.is_vice)?.golfer_id ?? p[1]?.golfer_id }
}

/** Scores and fields for every gameweek that has data, cached until the next reload. */
async function loadTournamentData() {
  const [golfers, gws, field, holes, results] = await Promise.all([
    sb.from('golfers').select('id,price'),
    sb.from('gameweeks').select('gw,state,deadline,avg_points,top_points,managers_count').order('gw'),
    sb.from('field_entries').select('gw,golfer_id,status'),
    sb.from('hole_scores').select('gw,golfer_id,round,hole,par,strokes').limit(100000),
    sb.from('golfer_results').select('gw,golfer_id,status,position'),
  ]).then((rs) => rs.map((r) => check(r as { data: unknown; error: null }) as Row[]))
  const prices = new Map(golfers.map((g) => [g.id as number, g.price as number]))
  const state = new Map(gws.map((g) => [g.gw as number, g.state as string]))
  const fields = new Map<number, Set<number>>()
  for (const f of field) if (f.status !== 'withdrawn') {
    if (!fields.has(f.gw)) fields.set(f.gw, new Set())
    fields.get(f.gw)!.add(f.golfer_id)
  }
  const snaps = new Map<number, EventSnapshot>()
  const byGw = new Map<number, Map<number, RoundCard[]>>()
  for (const h of holes) {
    const g = byGw.get(h.gw) ?? new Map<number, RoundCard[]>()
    byGw.set(h.gw, g)
    const rounds = g.get(h.golfer_id) ?? []
    g.set(h.golfer_id, rounds)
    let r = rounds.find((x) => x.round === h.round)
    if (!r) { r = { round: h.round, holes: [] }; rounds.push(r) }
    r.holes.push({ hole: h.hole, par: h.par, strokes: h.strokes })
  }
  const resultOf = new Map(results.map((r) => [`${r.gw}:${r.golfer_id}`, r]))
  for (const [gw, golfers] of byGw) {
    const st = state.get(gw) === 'final' ? 'final' : 'live'
    const list: PlayerEventResult[] = [...golfers].map(([id, rounds]) => {
      const r = resultOf.get(`${gw}:${id}`)
      rounds.sort((a, b) => a.round - b.round).forEach((x) => x.holes.sort((a, b) => a.hole - b.hole))
      return { golferId: id, rounds, status: r?.status ?? (st === 'final' ? 'finished' : 'playing'), position: r?.position ?? null }
    })
    const last = list.flatMap((x) => x.rounds).reduce((m, r) => (r.round > m.round || (r.round === m.round && r.holes.length > m.hole) ? { round: r.round, hole: r.holes.length } : m), { round: 0, hole: 0 })
    snaps.set(gw, { gw, state: st, thru: last, results: list })
  }
  setSource({
    snapshot: (gw) => snaps.get(gw) ?? { gw, state: 'upcoming', thru: { round: 0, hole: 0 }, results: [] },
    // Until the field is announced, everyone is shown as available.
    field: (gw) => fields.get(gw) ?? new Set(GOLFERS.map((g) => g.id)),
    price: (id) => prices.get(id) ?? null,
  })
  return { gws }
}

export async function loadOnline(email: string): Promise<GameState> {
  const { gws } = await loadTournamentData()
  const uid = (await sb.auth.getUser()).data.user!.id
  const now = Date.now()
  const next = gws.find((g) => Date.parse(g.deadline) > now)
  const gw = next?.gw ?? gws.at(-1)!.gw
  const live = gws.filter((g) => Date.parse(g.deadline) <= now && g.state !== 'final').at(-1)
  const clock: GameState['clock'] = next
    ? { gw, phase: 'pre_deadline', thru: { round: 0, hole: 0 } }
    : { gw, phase: 'season_over', thru: { round: 4, hole: 18 } }

  const [mgr, squad, picks, mgws, chips, transfers, myLeagues] = await Promise.all([
    sb.from('managers').select('*').eq('id', uid).maybeSingle(),
    sb.from('squad_players').select('golfer_id,bought').eq('manager_id', uid),
    sb.from('picks').select('*').eq('manager_id', uid),
    sb.from('manager_gameweeks').select('*').eq('manager_id', uid),
    sb.from('chips_used').select('*').eq('manager_id', uid),
    sb.from('transfers').select('*').eq('manager_id', uid),
    sb.from('league_members').select('league_id').eq('manager_id', uid),
  ]).then((rs) => rs.map((r) => check(r as { data: unknown; error: null })))
  const m = mgr as Row | null
  let me: Manager | null = null
  if (m) {
    const pk = picks as Row[]
    const gwOf = new Map((mgws as Row[]).map((x) => [x.gw as number, x]))
    const gwsWithPicks = [...new Set(pk.map((p) => p.gw as number))].sort((a, b) => a - b)
    const history: GwEntry[] = gwsWithPicks.filter((g) => Date.parse(gws.find((x) => x.gw === g)!.deadline) <= now).map((g) => ({
      gw: g, lineup: lineupFrom(pk.filter((p) => p.gw === g)), squad: { players: [], bank: 0 },
      chip: (gwOf.get(g)?.chip ?? null) as ChipName | null, transfers: gwOf.get(g)?.transfers ?? 0, hits: gwOf.get(g)?.hits ?? 0,
    }))
    const latest = gwsWithPicks.at(-1)!
    const cur = gwOf.get(gw)
    me = {
      id: ME, name: m.name, team: m.team_name,
      squad: { players: (squad as Row[]).map((p) => ({ golferId: p.golfer_id, bought: p.bought })), bank: m.bank },
      lineup: lineupFrom(pk.filter((p) => p.gw === latest)), freeTransfers: m.free_transfers,
      pending: { transfers: cur?.transfers ?? 0, hits: cur?.hits ?? 0, chip: ((chips as Row[]).find((c) => c.gw === gw)?.chip ?? null) as ChipName | null, backup: null },
      chips: (chips as Row[]).filter((c) => c.gw !== gw).map((c) => ({ chip: c.chip, gw: c.gw })),
      history, transferLog: (transfers as Row[]).map((t) => ({ gw: t.gw, out: t.golfer_out, in: t.golfer_in, outPrice: t.price_out, inPrice: t.price_in })),
    }
  }

  // Leagues: the overall table plus my private leagues, with every member's points per gameweek.
  const ids = (myLeagues as Row[]).map((l) => l.league_id)
  const [lgs, members] = ids.length
    ? await Promise.all([sb.from('leagues').select('*').in('id', ids), sb.from('league_members').select('*').in('league_id', ids)]).then((rs) => rs.map((r) => check(r as { data: unknown; error: null }) as Row[]))
    : [[], []]
  const others = new Set((members as Row[]).map((x) => x.manager_id as string).filter((x) => x !== uid))
  const [om, op] = await Promise.all([
    sb.from('managers').select('id,name,team_name').in('id', [...others].concat(uid)),
    sb.from('manager_gameweeks').select('manager_id,gw,points,transfers').in('manager_id', [...others].concat(uid)),
  ]).then((rs) => rs.map((r) => check(r as { data: unknown; error: null }) as Row[]))
  const last = live ? live.gw : gws.filter((g) => g.state === 'final').at(-1)?.gw ?? 0
  const pointsOf = (id: string) => Array.from({ length: last }, (_, i) => op.find((p) => p.manager_id === id && p.gw === i + 1)?.points ?? 0)
  const othersList: Manager[] = om.filter((x) => x.id !== uid).map((x) => ({
    id: x.id, name: x.name, team: x.team_name, squad: { players: [], bank: 0 }, lineup: { order: [], captain: 0, vice: 0 }, freeTransfers: 0,
    pending: { transfers: 0, hits: 0, chip: null, backup: null }, chips: [], history: [], transferLog: [],
    remotePoints: pointsOf(x.id), remoteTransfers: op.filter((p) => p.manager_id === x.id).reduce((a, p) => a + (p.transfers ?? 0), 0),
  }))
  const leagues: League[] = lgs.map((l) => ({
    id: l.id, name: l.name, kind: l.kind, code: l.code, startGw: l.start_gw, admin: l.admin === uid ? ME : l.admin,
    members: (members as Row[]).filter((x) => x.league_id === l.id).map((x) => (x.manager_id === uid ? ME : x.manager_id)),
  }))
  const mine = new Map((mgws as Row[]).map((x) => [x.gw as number, x]))
  const summary = gws.map((g) => ({ avg: g.avg_points, top: g.top_points, count: g.managers_count, gwRank: mine.get(g.gw)?.gw_rank ?? null, overallRank: mine.get(g.gw)?.overall_rank ?? null }))
  return { version: 1, clock, me, leagues, online: { email, others: othersList, summary } }
}

export const remote = {
  createTeam: (name: string, team: string, ids: number[]) => sb.rpc('create_manager', { p_name: name, p_team: team, p_ids: ids }).then(check),
  saveLineup: (l: Lineup) => sb.rpc('save_lineup', { p_ids: l.order, p_captain: l.captain, p_vice: l.vice }).then(check),
  transfers: (out: number[], inn: number[]) => sb.rpc('make_transfers', { p_out: out, p_in: inn }).then(check),
  playChip: (c: ChipName) => sb.rpc('play_chip', { p_chip: c }).then(check),
  cancelChip: () => sb.rpc('cancel_chip').then(check),
  createLeague: (name: string, kind: string) => sb.rpc('create_league', { p_name: name, p_kind: kind }).then(check) as Promise<string>,
  joinLeague: (code: string) => sb.rpc('join_league', { p_code: code }).then(check),
}
