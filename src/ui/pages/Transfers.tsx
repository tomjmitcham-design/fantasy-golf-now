import { useMemo, useState } from 'react'
import { GOLFERS } from '../../data/golfers'
import { createTeam, makeTransfers, price, fieldFor, toggleChip, transfersQuote, unlimitedTransfers, golfer } from '../../store/game'
import { golferSeasons } from '../../store/stats'
import { sellingPrice } from '../../engine/transfers'
import { RULES } from '../../engine/rules'
import { CHIPS, chipAvailable } from '../../engine/chips'
import { rng } from '../../feed/mockFeed'
import { remote } from '../../online/remote'
import { Card, Pitch, money, pts, useGame } from '../common'
import { tournamentForGw } from '../../data/schedule'

type Sort = 'total' | 'form' | 'price' | 'sel'

function GolferList({ exclude, onAdd, maxPrice }: { exclude: Set<number>; onAdd: (id: number) => void; maxPrice?: number }) {
  const { s, openGolfer } = useGame()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('price')
  const [fld, setFld] = useState<'all' | 'in'>('all')
  const [max, setMax] = useState('')
  const seasons = golferSeasons(s)
  const field = fieldFor(s.clock.gw)
  const rows = useMemo(() => {
    const m = max ? Number(max) * 10 : Infinity
    const key = (id: number) => sort === 'price' ? price(id) : sort === 'total' ? seasons.get(id)!.total : sort === 'form' ? seasons.get(id)!.form : seasons.get(id)!.selectedBy
    return GOLFERS.filter((g) => !exclude.has(g.id) && g.name.toLowerCase().includes(q.toLowerCase()) && price(g.id) <= m && (fld === 'all' || field.has(g.id)))
      .sort((a, b) => key(b.id) - key(a.id) || a.id - b.id)
  }, [q, sort, fld, max, exclude, seasons, field])
  return (
    <div>
      <div className="filters">
        <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Golfer name" /></label>
        <label>Sort by<select value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="price">Price</option><option value="total">Total points</option><option value="form">Form</option><option value="sel">Selected by</option></select></label>
        <label>This week<select value={fld} onChange={(e) => setFld(e.target.value as 'all' | 'in')}><option value="all">All golfers</option><option value="in">In the field</option></select></label>
        <label>Max price<select value={max} onChange={(e) => setMax(e.target.value)}><option value="">Any</option>{[15, 12, 10, 8, 6, 5].map((p) => <option key={p} value={p}>£{p}.0m</option>)}</select></label>
      </div>
      <div className="list"><table><thead><tr><th>Golfer</th><th className="n">Price</th><th className="n">Points</th><th className="n">Form</th><th className="n">Sel.</th><th>GW{s.clock.gw}</th><th></th></tr></thead><tbody>
        {rows.map((g) => {
          const x = seasons.get(g.id)!
          const tooDear = maxPrice != null && price(g.id) > maxPrice
          return (
            <tr key={g.id}><td><button className="lk" onClick={() => openGolfer(g.id)}>{g.name}</button> <span style={{ color: 'var(--mute)', fontSize: 13 }}>{g.country}</span></td>
              <td className="n">{money(price(g.id))}</td><td className="n">{pts(x.total)}</td><td className="n">{pts(Math.round(x.form))}</td><td className="n">{x.selectedBy.toFixed(0)}%</td>
              <td>{field.has(g.id) ? 'In field' : <span style={{ color: 'var(--flag)' }}>Not entered</span>}</td>
              <td><button className="add" disabled={tooDear} onClick={() => onAdd(g.id)} aria-label={`Add ${g.name}`}>+</button></td></tr>
          )
        })}
      </tbody></table></div>
    </div>
  )
}

function SquadBuilder() {
  const { run } = useGame()
  const [ids, setIds] = useState<number[]>([])
  const [team, setTeam] = useState('')
  const [name, setName] = useState('')
  const spent = ids.reduce((a, id) => a + price(id), 0)
  const left = RULES.budget - spent
  const auto = () => {
    const r = rng(Date.now() % 100000)
    const out = [...ids]
    for (let tries = 0; out.length < RULES.squadSize && tries < 5000; tries++) {
      const need = RULES.squadSize - out.length
      const budget = RULES.budget - out.reduce((a, id) => a + price(id), 0)
      const cap = budget - (need - 1) * RULES.minPrice
      const pool = GOLFERS.filter((g) => !out.includes(g.id) && price(g.id) <= Math.min(cap, budget / need * 1.8) && g.status !== 'LIV')
      if (!pool.length) break
      out.push(pool[Math.floor(r() * pool.length)].id)
    }
    setIds(out)
  }
  const ok = ids.length === RULES.squadSize && left >= 0 && team.trim() && name.trim()
  return (
    <>
      <div className="head"><div><h1>Pick your squad</h1><p>Choose 15 golfers with £100m. No positions to fill. You can change as many as you like before the Gameweek 1 deadline.</p></div></div>
      <div className="bar"><div><b>{ids.length}/15</b><span>Golfers picked</span></div><div className={left < 0 ? 'warn' : ''}><b>{money(left)}</b><span>Money left</span></div></div>
      <div className="grid2">
        <div>
          <Pitch xi={ids.slice(0, 9)} bench={ids.slice(9)} benchLabel="Bench" card={(id) => <Card id={id} o={{ sub: money(price(id)), onClick: () => setIds(ids.filter((x) => x !== id)), label: `Remove ${golfer(id).name}` }} />} />
          <p style={{ color: 'var(--mute)', fontSize: 14 }}>Tap a golfer to remove him.</p>
          <div className="row" style={{ marginBottom: 12 }}><button className="btn alt" onClick={auto}>Auto-pick the rest</button><button className="btn alt" onClick={() => setIds([])}>Reset</button></div>
          <div className="filters"><label>Your name<input value={name} onChange={(e) => setName(e.target.value)} /></label><label>Team name<input value={team} maxLength={30} onChange={(e) => setTeam(e.target.value)} /></label></div>
          <button className="btn red" disabled={!ok} onClick={() => run((st) => createTeam(st, name.trim(), team.trim(), ids), () => remote.createTeam(name.trim(), team.trim(), ids), 'Squad saved. Good luck!')}>Save squad</button>
        </div>
        <GolferList exclude={new Set(ids)} onAdd={(id) => ids.length < RULES.squadSize && setIds([...ids, id])} />
      </div>
    </>
  )
}

export function Transfers() {
  const { s, run } = useGame()
  const [out, setOut] = useState<number[]>([])
  const [inn, setIn] = useState<number[]>([])
  if (!s.me) return <SquadBuilder />
  const me = s.me
  const locked = s.clock.phase !== 'pre_deadline'
  const unlimited = unlimitedTransfers(s)
  const plan = { out: out.slice(0, inn.length), in: inn }
  const q = transfersQuote(s, plan)
  const sell = (id: number) => { const p = me.squad.players.find((x) => x.golferId === id); return p ? sellingPrice(p.bought, price(id)) : price(id) }
  const bank = me.squad.bank + out.reduce((a, id) => a + sell(id), 0) - inn.reduce((a, id) => a + price(id), 0)
  const owned = me.squad.players.map((p) => p.golferId)
  const shown = owned.map((id) => (out.includes(id) && out.indexOf(id) < inn.length ? inn[out.indexOf(id)] : id))
  const free = Math.max(0, me.freeTransfers - me.pending.transfers)
  const confirm = async () => { const o = out, i = inn; setOut([]); setIn([]); if (!(await run((st) => makeTransfers(st, plan), () => remote.transfers(plan.out, plan.in), `${plan.in.length} transfer${plan.in.length === 1 ? '' : 's'} made`))) { setOut(o); setIn(i) } }
  const nextOut = out.length > inn.length ? out[inn.length] : null
  return (
    <>
      <div className="head"><div><h1>Transfers</h1><p>Gameweek {s.clock.gw}: {tournamentForGw(s.clock.gw).name}. Tap a golfer to sell him, then add a replacement from the list.</p></div></div>
      {locked && <p className="news y">The deadline has passed. Transfers reopen when this gameweek ends.</p>}
      <div className="bar">
        <div><b>{unlimited ? 'Unlimited' : free}</b><span>Free transfers</span></div>
        <div className={bank < 0 ? 'warn' : ''}><b>{money(bank)}</b><span>Money in the bank</span></div>
        <div className={q.hitPoints ? 'warn' : ''}><b>{q.hitPoints ? `−${q.hitPoints / 10}` : 0}</b><span>Points cost</span></div>
        <div><b>{me.pending.hits ? `−${me.pending.hits / 10}` : 0}</b><span>Hits already taken</span></div>
      </div>
      <div className="grid2">
        <div>
          <Pitch xi={shown.slice(0, 9)} bench={shown.slice(9)} benchLabel="Squad" card={(id) => {
            const isIn = inn.includes(id)
            const isOut = out.includes(id)
            return <Card id={id} o={{ sub: isIn ? money(price(id)) : money(sell(id)), sbc: isIn ? 'pts' : '', cls: isOut ? 'rm' : '', onClick: () => {
              if (locked) return
              if (isIn) { const i = inn.indexOf(id); setIn(inn.filter((x) => x !== id)); setOut(out.filter((_, j) => j !== i)); return }
              setOut(isOut ? out.filter((x) => x !== id) : [...out, id])
            } }} />
          }} />
          {q.errors.length > 0 && inn.length > 0 && <p className="err">{q.errors.join(' ')}</p>}
          <div className="row" style={{ margin: '12px 0' }}>
            <button className="btn red" disabled={locked || !inn.length || !q.ok} onClick={confirm}>Confirm {inn.length || ''} transfer{inn.length === 1 ? '' : 's'}{q.hitPoints ? ` (−${q.hitPoints / 10} pts)` : ''}</button>
            <button className="btn alt" disabled={!out.length} onClick={() => { setOut([]); setIn([]) }}>Reset</button>
          </div>
          <div className="chips">
            {CHIPS.filter((c) => c.id === 'wildcard' || c.id === 'mulligan').map((c) => {
              const on = me.pending.chip === c.id
              const av = chipAvailable(c.id, s.clock.gw, me.chips)
              return <div key={c.id} className={`chip ${on ? 'on' : ''}`}><b>{c.name}</b><small>FPL: {c.fplName}. {c.blurb}</small>
                <button className="btn alt" disabled={locked || (!on && !av.ok)} title={av.reason} onClick={() => run((st) => toggleChip(st, c.id), () => (on ? remote.cancelChip() : remote.playChip(c.id)), on ? `${c.name} cancelled` : `${c.name} active: transfers are free this week`)}>{on ? 'Cancel' : av.ok ? 'Play' : s.clock.gw === 1 ? 'Not needed' : 'Used'}</button></div>
            })}
          </div>
        </div>
        <div>
          {nextOut != null ? <p className="news g">Choose a replacement for {golfer(nextOut).name} (you have {money(bank)} to spend).</p> : <p style={{ color: 'var(--mute)' }}>Select a golfer in your squad to sell first.</p>}
          <GolferList exclude={new Set(shown)} maxPrice={nextOut != null ? bank : undefined} onAdd={(id) => { if (nextOut == null || locked) return; setIn([...inn, id]) }} />
        </div>
      </div>
    </>
  )
}
