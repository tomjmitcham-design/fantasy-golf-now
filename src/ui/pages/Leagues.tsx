import { useState } from 'react'
import { managers, gwPoints, type League } from '../../store/game'
import { classicTable, h2hFixtures, h2hTable, AVERAGE } from '../../engine/leagues'
import { finishedGws } from '../../store/stats'
import { pts, useGame } from '../common'
import { remote } from '../../online/remote'

const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')

export function Leagues() {
  const { s, act, run, toast } = useGame()
  const [open, setOpen] = useState<string | null>(null)
  const [nm, setNm] = useState('')
  const [kind, setKind] = useState<'classic' | 'h2h'>('classic')
  const [code, setCode] = useState('')
  if (!s.me) return <p>Pick a squad to join leagues.</p>
  const ms = managers(s)
  const byId = new Map(ms.map((m) => [m.id, m]))
  const done = finishedGws(s)
  const upTo = done.at(-1) ?? 0
  const season = new Map(ms.map((m) => [m.id, gwPoints(m, s.clock)]))
  const overall: League = { id: 'overall', name: 'Overall', kind: 'classic', code: '', members: ms.map((m) => m.id), startGw: 1, admin: '' }
  const all = [...(s.online ? [] : [overall]), ...s.leagues.filter((l) => l.members.includes('me'))]
  const onlineOverall = s.online?.summary.filter((x) => x.overallRank != null).at(-1)
  const table = (l: League) => classicTable(l.members.filter((id) => byId.has(id)).map((id) => ({ managerId: id, gwPoints: season.get(id)!, transfersMade: byId.get(id)!.remoteTransfers ?? byId.get(id)!.transferLog.length })), Math.max(upTo, 1), l.startGw)
  const myRank = (l: League) => (l.kind === 'classic' ? table(l).find((r) => r.managerId === 'me')?.rank : h2h(l).findIndex((r) => r.managerId === 'me') + 1)
  const h2h = (l: League) => {
    const gws = done.filter((g) => g >= l.startGw)
    const f = h2hFixtures(l.members, gws)
    return h2hTable(f, (id, gw) => season.get(id)?.[gw - 1] ?? 0, (gw) => Math.round(ms.reduce((a, m) => a + (season.get(m.id)?.[gw - 1] ?? 0), 0) / ms.length))
  }
  const L = all.find((l) => l.id === open)
  if (L) {
    return (
      <>
        <button className="lk" onClick={() => setOpen(null)}>‹ All leagues</button>
        <div className="head"><div><h1>{L.name}</h1><p>{L.kind === 'h2h' ? 'Head-to-head: win 3, draw 1. ' : 'Classic: ranked on total points. '}{L.code && <>Invite code <b>{L.code}</b>. </>}Up to gameweek {upTo || '–'}.</p></div></div>
        <div className="scroll"><table>{L.kind === 'classic' ? (
          <><thead><tr><th>Rank</th><th>Team</th><th className="n">GW</th><th className="n">Total</th></tr></thead><tbody>
            {table(L).map((r) => { const m = byId.get(r.managerId)!; return <tr key={r.managerId} className={r.managerId === 'me' ? 'mine' : ''}><td>{r.rank}</td><td><b>{m.team}</b><br /><span style={{ color: 'var(--mute)', fontSize: 13 }}>{m.name}</span></td><td className="n">{pts(r.gw)}</td><td className="n">{pts(r.total)}</td></tr> })}
          </tbody></>
        ) : (
          <><thead><tr><th>#</th><th>Team</th><th className="n">W</th><th className="n">D</th><th className="n">L</th><th className="n">Pts for</th><th className="n">Score</th></tr></thead><tbody>
            {h2h(L).map((r, i) => { const m = byId.get(r.managerId)!; return <tr key={r.managerId} className={r.managerId === 'me' ? 'mine' : ''}><td>{i + 1}</td><td><b>{m.team}</b></td><td className="n">{r.won}</td><td className="n">{r.drawn}</td><td className="n">{r.lost}</td><td className="n">{pts(r.pointsFor)}</td><td className="n"><b>{r.score}</b></td></tr> })}
          </tbody></>
        )}</table></div>
        {L.kind === 'h2h' && upTo > 0 && (() => {
          const f = h2hFixtures(L.members, [upTo]).get(upTo)!
          const p = (id: string) => (id === AVERAGE ? 'Average' : byId.get(id)?.team ?? id)
          return <div className="box" style={{ marginTop: 16 }}><h3>Gameweek {upTo} matches</h3>{f.map(([a, b]) => <div className="mini" key={a + b}><span>{p(a)}</span><span className="v" style={{ fontSize: 16 }}>{a === AVERAGE ? '' : pts(season.get(a)?.[upTo - 1] ?? 0)} – {b === AVERAGE ? '' : pts(season.get(b)?.[upTo - 1] ?? 0)}</span><span>{p(b)}</span></div>)}</div>
        })()}
      </>
    )
  }
  return (
    <>
      <div className="head"><div><h1>Leagues</h1></div></div>
      <div className="grid2">
        <div className="box"><h3>Your leagues</h3>{onlineOverall && <p>Overall rank: <b>{onlineOverall.overallRank!.toLocaleString('en-GB')}</b> of {onlineOverall.count?.toLocaleString('en-GB')}</p>}<table><thead><tr><th>League</th><th>Type</th><th className="n">Your rank</th></tr></thead><tbody>
          {all.map((l) => <tr key={l.id}><td><button className="lk" onClick={() => setOpen(l.id)}>{l.name}</button></td><td>{l.id === 'overall' ? 'Overall' : l.kind === 'h2h' ? 'Head-to-head' : 'Classic'}</td><td className="n">{upTo ? myRank(l) : '–'}</td></tr>)}
        </tbody></table></div>
        <div>
          <div className="box" style={{ marginBottom: 16 }}><h3>Create a league</h3>
            <div className="filters"><label>Name<input value={nm} maxLength={30} onChange={(e) => setNm(e.target.value)} /></label><label>Type<select value={kind} onChange={(e) => setKind(e.target.value as 'classic')}><option value="classic">Classic</option><option value="h2h">Head-to-head</option></select></label></div>
            <button className="btn" disabled={!nm.trim()} onClick={async () => {
              if (s.online) { let c = ''; if (await run(null, async () => { c = await remote.createLeague(nm.trim(), kind) })) { setNm(''); toast(`League created. Invite code ${c}`) } return }
              const c = code6(); if (act((st) => ({ ...st, leagues: [...st.leagues, { id: 'l' + Date.now(), name: nm.trim(), kind, code: c, members: ['me'], startGw: st.clock.gw, admin: 'me' }] }), `League created. Invite code ${c}`)) setNm('') }}>Create</button>
          </div>
          <div className="box"><h3>Join a league</h3>
            <div className="filters"><label>Invite code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} /></label></div>
            <button className="btn" disabled={code.length !== 6} onClick={() => s.online ? run(null, () => remote.joinLeague(code), 'Joined') : act((st) => {
              const l = st.leagues.find((x) => x.code === code)
              if (!l) throw new Error('No league has that code.')
              if (l.members.includes('me')) throw new Error("You're already in that league.")
              return { ...st, leagues: st.leagues.map((x) => (x === l ? { ...x, members: [...x.members, 'me'] } : x)) }
            }, 'Joined')}>Join</button>
          </div>
        </div>
      </div>
    </>
  )
}
