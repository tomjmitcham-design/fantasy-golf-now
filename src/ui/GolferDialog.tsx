import { golfer, price, fieldFor, golferWeeks, snapshot } from '../store/game'
import { golferSeasons } from '../store/stats'
import { Dialog, Shirt, money, pts, useGame, fmtDate } from './common'
import { GAMEWEEKS, NUM_GW, tournamentForGw } from '../data/schedule'

const STATUS: Record<string, string> = { T: 'Full PGA Tour card', C: 'Conditional status', L: 'Limited starts', P: 'Past champion', K: 'Korn Ferry graduate', D: 'DP World Tour graduate', Q: 'Q-School', W: 'Winner exemption', LIV: 'LIV Golf: plays the majors only' }
const posTxt = (p: number | null, st: string) => (st === 'missed_cut' ? 'MC' : st === 'wd' ? 'WD' : p == null ? '–' : `${p}`)

export function GolferDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { s } = useGame()
  const g = golfer(id)
  const season = golferSeasons(s).get(id)!
  const gw = s.clock.gw
  const inField = fieldFor(gw).has(id)
  const upcoming = GAMEWEEKS.filter((t) => t.gw! >= gw && t.gw! < gw + 5 && t.gw! <= NUM_GW)
  const live = s.clock.phase === 'live' ? golferWeeks(snapshot(gw, s.clock)).get(id) : undefined
  return (
    <Dialog title={g.name} onClose={onClose} head={<Shirt id={id} />} sub={`${g.country} · ${money(price(id))} · ${STATUS[g.status]} · selected by ${season.selectedBy.toFixed(1)}%`}>
      <div className={`news ${inField ? 'g' : 'r'}`}>{inField ? `Committed to ${tournamentForGw(gw).name}` : g.status === 'LIV' ? 'LIV golfer: plays the majors only' : `Not entered in ${tournamentForGw(gw).name}`}</div>
      {live && <p><b>Live this week:</b> {pts(live.points)} pts after {live.res.rounds.length} round(s).</p>}
      <div className="bar">
        <div><b>{pts(season.total)}</b><span>Total points</span></div>
        <div><b>{pts(Math.round(season.form))}</b><span>Form</span></div>
        <div><b>{season.events}</b><span>Events</span></div>
        <div><b>{season.cuts}</b><span>Cuts made</span></div>
        <div><b>{season.wins}</b><span>Wins</span></div>
      </div>
      <h3>Upcoming events</h3>
      <div className="scroll"><table><tbody>{upcoming.map((t) => (
        <tr key={t.gw!}><td>GW{t.gw}</td><td>{t.name}</td><td>{fmtDate(t.monday)}</td><td>{fieldFor(t.gw!).has(id) ? 'Committed' : t.gw === gw ? 'Not entered' : 'Not entered (projected)'}</td></tr>
      ))}</tbody></table></div>
      <h3 style={{ marginTop: 16 }}>This season</h3>
      {season.weeks.length === 0 ? <p>No events played yet.</p> : (
        <div className="scroll"><table><thead><tr><th>GW</th><th>Event</th><th>Finish</th><th>Rounds</th><th className="n">Points</th></tr></thead><tbody>
          {[...season.weeks].reverse().map((w) => (
            <tr key={w.gw}><td>{w.gw}</td><td>{tournamentForGw(w.gw).name}</td><td>{posTxt(w.position, w.status)}</td><td>{w.rounds.join('-')}</td><td className="n">{pts(w.points)}</td></tr>
          ))}
        </tbody></table></div>
      )}
    </Dialog>
  )
}
