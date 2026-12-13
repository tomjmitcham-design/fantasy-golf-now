import { Link } from 'react-router-dom'
import { BRAND } from '../../brand'
import { deadlineOf, entryScore, gwPoints, managers, squadValueOf, fieldFor } from '../../store/game'
import { golferSeasons, finishedGws } from '../../store/stats'
import { tournamentForGw } from '../../data/schedule'
import { classicTable } from '../../engine/leagues'
import { CHIPS } from '../../engine/chips'
import { pts, num, money, useGame, TYPE_NAME } from '../common'
import { golfer } from '../../store/game'

export function Status() {
  const { s, openGolfer } = useGame()
  const t = tournamentForGw(s.clock.gw)
  const dl = deadlineOf(s.clock.gw)
  if (!s.me) {
    return (
      <div className="hero"><div><h1>Welcome to {BRAND.name}</h1>
        <p>{BRAND.tagline} Pick 15 golfers with £100m, start 9, choose a captain, and beat your mates every week of the PGA Tour season.</p>
        <p>Gameweek 1 is {t.name}. Deadline {dl.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })} UK time.</p></div>
        <div className="row"><Link className="btn red" to="/transfers" style={{ textDecoration: 'none', display: 'inline-grid', placeItems: 'center' }}>Pick your squad</Link></div></div>
    )
  }
  const ms = managers(s)
  const done = finishedGws(s)
  const last = done.at(-1)
  const sqIn = s.me.squad.players.filter((p) => fieldFor(s.clock.gw).has(p.golferId)).length
  const season = gwPoints(s.me, s.clock)
  const overall = (gw: number) => classicTable(ms.map((m) => ({ managerId: m.id, gwPoints: gwPoints(m, s.clock), transfersMade: m.transferLog.filter((x) => x.gw <= gw).length })), gw)
  const live = s.clock.phase === 'live' ? entryScore(s.me.history.at(-1)!, s.clock) : null

  let lastBlock = null
  if (last && s.me.history.some((h) => h.gw === last)) {
    const all = ms.map((m) => gwPoints(m, s.clock)[last - 1] ?? 0)
    const mine = season[last - 1]
    const sum = s.online?.summary[last - 1]
    const avg = sum ? sum.avg ?? 0 : Math.round(all.reduce((a, b) => a + b, 0) / all.length)
    const top = sum ? sum.top ?? 0 : Math.max(...all)
    const count = sum ? sum.count ?? 0 : ms.length
    const gwRank = sum ? sum.gwRank ?? 0 : 1 + all.filter((x) => x > mine).length
    const or = sum ? sum.overallRank ?? 0 : overall(last).find((r) => r.managerId === 'me')!.rank
    const orAt = (gw: number) => (s.online ? s.online.summary[gw - 1]?.overallRank ?? 0 : overall(gw).find((r) => r.managerId === 'me')!.rank)
    const seasons = golferSeasons(s)
    const best = [...seasons.values()].map((x) => ({ id: x.id, p: x.weeks.find((w) => w.gw === last)?.points ?? -999 })).sort((a, b) => b.p - a.p)[0]
    const caps = new Map<number, number>()
    for (const m of ms) { const e = m.history.find((h) => h.gw === last); if (e) caps.set(e.lineup.captain, (caps.get(e.lineup.captain) ?? 0) + 1) }
    const topCap = [...caps].sort((a, b) => b[1] - a[1])[0]
    const chipUse = CHIPS.map((c) => `${c.name} ${Math.round((ms.filter((m) => m.history.find((h) => h.gw === last)?.chip === c.id).length / ms.length) * 100)}%`).join(' · ')
    const mostSel = [...seasons.values()].sort((a, b) => b.selectedBy - a.selectedBy).slice(0, 5)
    lastBlock = (
      <>
        <div className="head"><div><h2>Gameweek {last}: {tournamentForGw(last).name}</h2></div></div>
        <div className="stats">
          <div className="hi"><b>{pts(mine)}</b><span>Your points</span></div>
          <div><b>{pts(avg)}</b><span>Average points</span></div>
          <div><b>{pts(top)}</b><span>Highest points</span></div>
          <div><b>{num(gwRank)}</b><span>Gameweek rank of {num(count)}</span></div>
          <div><b>{num(or)}</b><span>Overall rank of {num(count)}</span></div>
          <div><b>{s.me.freeTransfers}</b><span>Free transfers for GW{s.clock.gw}</span></div>
        </div>
        <div className="grid2">
          <div className="box"><h3>Your season</h3><div className="scroll"><table className="stack"><thead><tr><th>GW</th><th className="n">Points</th><th className="n">Overall rank</th><th className="n">Transfers</th><th className="n">Hit</th><th>Chip</th></tr></thead><tbody>
            {[...s.me.history].filter((h) => h.gw <= last).reverse().map((h) => (
              <tr key={h.gw}><td data-l="GW">{h.gw}</td><td className="n" data-l="Points"><Link className="lk" to={`/points/${h.gw}`}>{pts(season[h.gw - 1])}</Link></td><td className="n" data-l="Overall rank">{num(orAt(h.gw))}</td><td className="n" data-l="Transfers">{h.transfers}</td><td className="n" data-l="Hit">{h.hits ? '−' + h.hits / 10 : 0}</td><td data-l="Chip">{CHIPS.find((c) => c.id === h.chip)?.name ?? ''}</td></tr>
            ))}
          </tbody></table></div><p style={{ color: 'var(--mute)', fontSize: 14 }}>Team value {money(squadValueOf(s.me))}</p></div>
          <div>
            <div className="box" style={{ marginBottom: 16 }}><h3>Gameweek {last} at a glance</h3>
              <div className="mini"><span>Player of the week</span><button className="lk" onClick={() => openGolfer(best.id)}>{golfer(best.id).name}</button><span className="v">{pts(best.p)}</span></div>
              {topCap && !s.online && <div className="mini"><span>Most captained</span><button className="lk" onClick={() => openGolfer(topCap[0])}>{golfer(topCap[0]).name}</button><span className="v">{Math.round((topCap[1] / ms.length) * 100)}%</span></div>}
              {!s.online && <div className="mini"><span>Chips played</span><span className="v" style={{ fontSize: 15 }}>{chipUse}</span></div>}
            </div>
            {!s.online && <div className="box"><h3>Most selected</h3>{mostSel.map((x) => (
              <div className="mini" key={x.id}><button className="lk" onClick={() => openGolfer(x.id)}>{golfer(x.id).name}</button><span className="v">{x.selectedBy.toFixed(0)}%</span></div>
            ))}</div>}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="hero"><div>
        <h1>Gameweek {s.clock.gw}: {t.name}</h1>
        {s.clock.phase === 'pre_deadline' && <p>Deadline {dl.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })} UK time. {TYPE_NAME[t.type]}, {t.fieldSize}-player field{t.cutTop ? `, cut to top ${t.cutTop} and ties` : ', no cut'}. {sqIn} of your 15 golfers are committed.</p>}
        {live && <p>Live: round {s.clock.thru.round}, {s.clock.thru.hole} holes played. You have <b>{pts(live.total)}</b> points so far. <Link to={`/points/${s.clock.gw}`} style={{ color: '#fff' }}>See your team</Link></p>}
        {s.clock.phase === 'season_over' && <p>The season is over. Thanks for playing!</p>}
      </div>
        {s.clock.phase === 'pre_deadline' && <div className="row"><Link className="btn red" to="/pick-team" style={{ textDecoration: 'none', display: 'inline-grid', placeItems: 'center' }}>Pick team</Link><Link className="btn alt" to="/transfers" style={{ textDecoration: 'none', display: 'inline-grid', placeItems: 'center', background: '#fff', color: '#0f1f17' }}>Transfers</Link></div>}
      </div>
      {lastBlock ?? <p>Your squad is ready. Points appear here once Gameweek 1 has been played.</p>}
    </>
  )
}
