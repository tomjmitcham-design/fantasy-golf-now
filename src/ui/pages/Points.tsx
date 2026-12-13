import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { entryScore, golferWeeks, snapshot, golfer } from '../../store/game'
import { tournamentForGw } from '../../data/schedule'
import { RULES } from '../../engine/rules'
import { CHIPS } from '../../engine/chips'
import { Card, Dialog, Pitch, pts, useGame } from '../common'

const label = (st: string) => ({ missed_cut: 'MC', wd: 'WD', dq: 'DQ', not_entered: 'Not in field', wd_before: 'WD' } as Record<string, string>)[st]

export function Points() {
  const { s } = useGame()
  const nav = useNavigate()
  const { gw: gwParam } = useParams()
  const [bd, setBd] = useState<number | null>(null)
  if (!s.me || !s.me.history.length) return <p>Points appear once your first gameweek has started. <Link to="/">Back to Status</Link></p>
  const gws = s.me.history.map((h) => h.gw)
  const gw = gwParam && gws.includes(Number(gwParam)) ? Number(gwParam) : gws.at(-1)!
  const e = s.me.history.find((h) => h.gw === gw)!
  const r = entryScore(e, s.clock)
  const weeks = golferWeeks(snapshot(gw, s.clock))
  const live = s.clock.phase === 'live' && gw === s.clock.gw
  const counted = r.counted
  const benchShown = e.lineup.order.filter((id) => !counted.includes(id))
  const subIn = new Set(r.subs.map((x) => x[1]))
  const card = (id: number, onBench: boolean) => {
    const w = weeks.get(id)
    const mult = id === r.captainUsed ? r.multiplier : 1
    const p = w ? (id === r.captainUsed && w.points < 0 ? 0 : w.points * mult) : 0
    return <Card id={id} o={{
      sub: w ? `${pts(p)}${label(w.res.status) ? ' ' + label(w.res.status) : ''}` : 'Not in field',
      sbc: w ? 'pts' : '', cls: [onBench ? 'subbed' : '', !w ? 'out' : ''].join(' '),
      cv: e.lineup.captain === id ? 'C' : e.lineup.vice === id ? 'V' : null,
      onClick: () => setBd(id),
    }} />
  }
  const i = gws.indexOf(gw)
  return (
    <>
      <div className="gwnav">
        <button className="btn alt" disabled={i === 0} onClick={() => nav(`/points/${gws[i - 1]}`)}>‹ Previous</button>
        <h2>Gameweek {gw}{live ? ' (live)' : ''}</h2>
        <button className="btn alt" disabled={i === gws.length - 1} onClick={() => nav(`/points/${gws[i + 1]}`)}>Next ›</button>
      </div>
      <p style={{ textAlign: 'center', color: 'var(--mute)' }}>{tournamentForGw(gw).name}{live ? ` · round ${s.clock.thru.round}, ${s.clock.thru.hole} holes played` : ''}</p>
      <div className="bar">
        <div><b>{pts(r.total)}</b><span>Points</span></div>
        <div className={e.hits ? 'warn' : ''}><b>{e.hits ? `−${e.hits / 10}` : 0}</b><span>Transfer hits</span></div>
        <div><b>{CHIPS.find((c) => c.id === e.chip)?.name ?? 'None'}</b><span>Chip</span></div>
        <div><b>{r.captainUsed ? golfer(r.captainUsed).name.split(' ').at(-1) : '–'}</b><span>Captain ×{r.multiplier}</span></div>
      </div>
      <Pitch xi={counted.slice(0, e.chip === 'stacked_field' ? 15 : RULES.starters)} bench={benchShown} benchLabel={e.chip === 'stacked_field' ? '' : 'Bench'} card={(id, b) => card(id, b)} />
      {r.subs.length > 0 && <p>Auto-subs: {r.subs.map(([o, n]) => `${golfer(n).name} on for ${golfer(o).name}`).join('; ')}.</p>}
      {subIn.size === 0 && null}
      {bd != null && <Breakdown id={bd} gw={gw} mult={bd === r.captainUsed ? r.multiplier : 1} onClose={() => setBd(null)} />}
    </>
  )
}

function Breakdown({ id, gw, mult, onClose }: { id: number; gw: number; mult: number; onClose: () => void }) {
  const { s } = useGame()
  const w = golferWeeks(snapshot(gw, s.clock)).get(id)
  const u = (x: number) => (x / 40).toFixed(2).replace(/0$/, '')
  if (!w) return <Dialog title={golfer(id).name} sub={`Gameweek ${gw}`} onClose={onClose}><p>Not in the field for {tournamentForGw(gw).name}: 0 points.</p></Dialog>
  const b = w.bd
  return (
    <Dialog title={golfer(id).name} sub={`Gameweek ${gw}: ${tournamentForGw(gw).name}`} onClose={onClose}>
      <div className="bar"><div><b>{pts(w.points)}</b><span>Points</span></div>{mult > 1 && <div><b>{pts(w.points < 0 ? 0 : w.points * mult)}</b><span>As captain ×{mult}</span></div>}<div><b>{w.res.status === 'missed_cut' ? 'MC' : w.res.position ?? '–'}</b><span>Position</span></div></div>
      <div className="scroll"><table><thead><tr><th>Round</th><th className="n">Score</th><th className="n">Holes</th><th className="n">Bonuses</th></tr></thead><tbody>
        {b.rounds.map((r) => (
          <tr key={r.round}><td>R{r.round}{r.complete ? '' : ` (thru ${w.res.rounds[r.round - 1].holes.length})`}</td><td className="n">{r.strokes}</td><td className="n">{u(r.holeUnits)}</td><td className="n">{u(r.bogeyFree + r.streaks + r.lowRound + r.bounceBacks)}</td></tr>
        ))}
        {b.allFourUnder70 > 0 && <tr><td>All four rounds under 70</td><td></td><td></td><td className="n">{u(b.allFourUnder70)}</td></tr>}
        <tr><td>Finishing position</td><td></td><td></td><td className="n">{u(b.finish)}</td></tr>
      </tbody></table></div>
      <h3 style={{ marginTop: 14 }}>Hole by hole</h3>
      <div className="scroll"><table><tbody>{w.res.rounds.map((r) => (
        <tr key={r.round}><td>R{r.round}</td>{r.holes.map((h) => { const d = h.strokes - h.par; return <td key={h.hole} style={{ textAlign: 'center', padding: '6px 4px', fontWeight: d ? 700 : 400, color: d < 0 ? '#1c9a4c' : d > 0 ? 'var(--flag)' : undefined }}>{h.strokes}</td> })}</tr>
      ))}</tbody></table></div>
    </Dialog>
  )
}
