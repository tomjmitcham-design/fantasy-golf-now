import { useMemo, useState } from 'react'
import { SCHEDULE, tournamentForGw } from '../../data/schedule'
import { GOLFERS } from '../../data/golfers'
import { fieldFor, golferWeeks, price, snapshot, golfer } from '../../store/game'
import { finishedGws, golferSeasons } from '../../store/stats'
import { SCORING, RULES } from '../../engine/rules'
import { CHIPS } from '../../engine/chips'
import { BRAND } from '../../brand'
import { Card, Pitch, Tag, fmtDate, money, pts, useGame } from '../common'

const top50 = [...GOLFERS].sort((a, b) => b.price - a.price).slice(0, 50).map((g) => g.id)
/** Field Strength Rating 1-5 from the share of the top 50 (by price) in the field. */
export function fsr(gw: number) {
  const f = fieldFor(gw)
  const share = top50.filter((id) => f.has(id)).length / 50
  return share > 0.85 ? 5 : share > 0.65 ? 4 : share > 0.45 ? 3 : share > 0.25 ? 2 : 1
}

export function Schedule() {
  const { s } = useGame()
  return (
    <>
      <div className="head"><div><h1>Schedule</h1><p>Every gameweek of the 2027 season. Field Strength (1–5) shows how many of the best golfers are playing: the golf version of fixture difficulty.</p></div></div>
      {SCHEDULE.map((t) => (
        <div key={t.week} className={`ev ${t.gw && t.gw < s.clock.gw ? 'done' : ''} ${t.gw === s.clock.gw ? 'next' : ''}`}>
          <div className="gw">{t.gw ? `GW${t.gw}` : '—'}</div>
          <div><div className="nm">{t.name}</div><div className="mt">{t.type === 'brk' ? 'No gameweek: team event (two-player teams)' : `Week of ${fmtDate(t.monday)} · ${t.fieldSize} players · ${t.cutTop ? `cut to top ${t.cutTop} and ties` : 'no cut'}`}</div></div>
          <div className="row">{t.gw ? <><Tag type={t.type} /><span className={`fsr f${fsr(t.gw)}`} title="Field Strength Rating">{fsr(t.gw)}</span></> : <Tag type="brk" />}</div>
        </div>
      ))}
    </>
  )
}

type SK = 'total' | 'form' | 'price' | 'selectedBy' | 'events' | 'cuts' | 'top10' | 'wins' | 'birdies' | 'eagles' | 'bogeyFree'
export function Statistics() {
  const { s, openGolfer } = useGame()
  const [sort, setSort] = useState<SK>('total')
  const [q, setQ] = useState('')
  const seasons = golferSeasons(s)
  const rows = useMemo(() => [...seasons.values()].filter((x) => golfer(x.id).name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'price' ? price(b.id) - price(a.id) : (b[sort] as number) - (a[sort] as number)) || a.id - b.id), [seasons, sort, q])
  const cols: [SK, string][] = [['total', 'Points'], ['form', 'Form'], ['price', 'Price'], ['selectedBy', 'Sel.'], ['events', 'Events'], ['cuts', 'Cuts'], ['top10', 'Top 10s'], ['wins', 'Wins'], ['birdies', 'Birdies'], ['eagles', 'Eagles'], ['bogeyFree', 'Bogey-free rds']]
  const fmt = (k: SK, v: number, id: number) => (k === 'total' || k === 'form' ? pts(Math.round(v)) : k === 'price' ? money(price(id)) : k === 'selectedBy' ? v.toFixed(1) + '%' : v)
  return (
    <>
      <div className="head"><div><h1>Statistics</h1><p>Every golfer's season so far. Tap a column to sort.</p></div></div>
      <div className="filters"><label>Search<input value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
      <div className="list"><table><thead><tr><th>Golfer</th>{cols.map(([k, l]) => <th key={k} className="n"><button aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button></th>)}</tr></thead><tbody>
        {rows.map((x) => <tr key={x.id}><td><button className="lk" onClick={() => openGolfer(x.id)}>{golfer(x.id).name}</button></td>{cols.map(([k]) => <td key={k} className="n">{fmt(k, x[k === 'price' ? 'total' : k] as number, x.id)}</td>)}</tr>)}
      </tbody></table></div>
    </>
  )
}

export function DreamTeam() {
  const { s } = useGame()
  const done = finishedGws(s)
  const [gw, setGw] = useState<number | 'season'>(done.at(-1) ?? 'season')
  if (!done.length) return <p>The Dream Team appears after the first gameweek.</p>
  const seasons = golferSeasons(s)
  const best = gw === 'season'
    ? [...seasons.values()].sort((a, b) => b.total - a.total).slice(0, RULES.starters).map((x) => ({ id: x.id, p: x.total }))
    : [...golferWeeks(snapshot(gw, s.clock))].sort((a, b) => b[1].points - a[1].points).slice(0, RULES.starters).map(([id, w]) => ({ id, p: w.points }))
  const total = best.reduce((a, b) => a + b.p, 0)
  return (
    <>
      <div className="head"><div><h1>Dream Team</h1><p>The best {RULES.starters} golfers {gw === 'season' ? 'of the season so far' : `of gameweek ${gw}: ${tournamentForGw(gw).name}`}. {pts(total)} points.</p></div>
        <label>Show<select value={gw} onChange={(e) => setGw(e.target.value === 'season' ? 'season' : Number(e.target.value))}><option value="season">Season</option>{[...done].reverse().map((g) => <option key={g} value={g}>Gameweek {g}</option>)}</select></label></div>
      <Pitch xi={best.map((b) => b.id)} bench={[]} card={(id) => <Card id={id} o={{ sub: pts(best.find((b) => b.id === id)!.p), sbc: 'pts', cv: id === best[0].id ? 'C' : null }} />} />
      <p>Player of the {gw === 'season' ? 'season' : 'week'}: <b>{golfer(best[0].id).name}</b> ({pts(best[0].p)} pts).</p>
    </>
  )
}

const F = (u: number) => (u > 0 ? '+' : u < 0 ? '−' : '') + Math.abs(u / 40).toString()
export function Help() {
  const h = SCORING.hole, b = SCORING.bonus
  return (
    <div className="help">
      <h1>Help and rules</h1>
      <h3>The basics</h3>
      <ul>
        <li>Pick {RULES.squadSize} golfers with £{RULES.budget / 10}m. There are no positions.</li>
        <li>Each gameweek is one PGA Tour tournament. {RULES.starters} of your golfers start and {RULES.benchSize} sit on the bench, in order.</li>
        <li>Your captain scores double. If he doesn't tee off, your vice-captain takes the armband. A captain can never score below zero.</li>
        <li>A starter who doesn't tee off is replaced by your first bench golfer who did. A golfer who misses the cut keeps his points and is not subbed.</li>
        <li>You get {RULES.freeTransfersPerGw} free transfer a week and can bank up to {RULES.maxBankedTransfers}. Each extra transfer costs {RULES.hitCost / 10} points.</li>
        <li>The deadline is before the first tee time on Thursday.</li>
      </ul>
      <h3>Chips</h3>
      <p>You get each chip twice: once for gameweeks 1–17 (up to the PGA Championship) and once for 18–31. One chip per gameweek.</p>
      <ul>{CHIPS.map((c) => <li key={c.id}><b>{c.name}</b> (FPL: {c.fplName}): {c.blurb}</li>)}</ul>
      <h3>Points</h3>
      <table style={{ maxWidth: 520 }}><tbody>
        <tr><td>Better than eagle (incl. hole-in-one)</td><td className="n">{F(h.betterThanEagle)}</td></tr>
        <tr><td>Eagle</td><td className="n">{F(h.eagle)}</td></tr><tr><td>Birdie</td><td className="n">{F(h.birdie)}</td></tr>
        <tr><td>Par</td><td className="n">{F(h.par)}</td></tr><tr><td>Bogey</td><td className="n">{F(h.bogey)}</td></tr>
        <tr><td>Double bogey</td><td className="n">{F(h.doubleBogey)}</td></tr><tr><td>Triple bogey or worse</td><td className="n">{F(h.tripleOrWorse)}</td></tr>
        <tr><td>Bogey-free round</td><td className="n">{F(b.bogeyFreeRound)}</td></tr><tr><td>3 birdies or better in a row</td><td className="n">{F(b.threeBirdieStreak)}</td></tr>
        <tr><td>Round of 64 or better</td><td className="n">{F(b.roundOf64OrBetter)}</td></tr><tr><td>All four rounds under 70</td><td className="n">{F(b.allFourUnder70)}</td></tr>
        <tr><td>Bounce back (birdie after a dropped shot)</td><td className="n">{F(b.bounceBack)}</td></tr>
        {SCORING.finish.map(([pos, u], i) => <tr key={pos}><td>Finish {i === 0 ? '1st' : i === 1 ? '2nd' : i === 2 ? '3rd' : `${SCORING.finish[i - 1][0] + 1}th–${pos}th`}</td><td className="n">{F(u)}</td></tr>)}
      </tbody></table>
      <p>A golfer's week is added up, then rounded to one decimal place. Ties share the higher finishing points.</p>
      <h3>Golf in 60 seconds</h3>
      <p>A tournament is four rounds, Thursday to Sunday. Lowest total wins. After two rounds the bottom half of the field is cut and goes home: think of it as being subbed off at half-time. Golfers choose which weeks they play, so "is my golfer in the field this week?" is the big weekly question.</p>
      <p style={{ color: 'var(--mute)' }}>{BRAND.name} is an independent game and is not connected to the Premier League, Fantasy Premier League or the PGA TOUR.</p>
    </div>
  )
}
