import { useState } from 'react'
import { Link } from 'react-router-dom'
import { setLineup, toggleChip, fieldFor, price } from '../../store/game'
import { remote } from '../../online/remote'
import type { Lineup } from '../../engine/types'
import { CHIPS, chipAvailable, halfOf } from '../../engine/chips'
import { RULES } from '../../engine/rules'
import { tournamentForGw } from '../../data/schedule'
import { Card, Dialog, Pitch, money, useGame } from '../common'
import { golfer } from '../../store/game'

export function PickTeam() {
  const { s, run, openGolfer } = useGame()
  const save = (l: Lineup) => run((st) => setLineup(st, l), () => remote.saveLineup(l))
  const [sel, setSel] = useState<number | null>(null)
  const [menu, setMenu] = useState<number | null>(null)
  if (!s.me) return <p>You need a squad first. <Link to="/transfers">Pick your squad</Link>.</p>
  const me = s.me
  const locked = s.clock.phase !== 'pre_deadline'
  const L = me.lineup
  const xi = L.order.slice(0, RULES.starters)
  const bench = L.order.slice(RULES.starters)
  const field = fieldFor(s.clock.gw)
  const t = tournamentForGw(s.clock.gw)

  const swap = (a: number, b: number) => {
    const order = [...L.order]
    const i = order.indexOf(a), j = order.indexOf(b)
    ;[order[i], order[j]] = [order[j], order[i]]
    let { captain, vice } = L
    const starters = order.slice(0, RULES.starters)
    // If the captain or vice is benched, the armband passes to the golfer who replaced him.
    if (!starters.includes(captain)) captain = captain === a ? b : a
    if (!starters.includes(vice)) vice = vice === a ? b : a
    save({ order, captain, vice })
  }
  const click = (id: number) => {
    if (locked) return openGolfer(id)
    if (sel == null) return setMenu(id)
    if (sel === id) return setSel(null)
    swap(sel, id)
    setSel(null)
  }
  const card = (id: number, onBench: boolean, i: number) => (
    <Card id={id} o={{
      sub: onBench ? `${i + 1}. ${field.has(id) ? 'In field' : 'Not entered'}` : field.has(id) ? money(price(id)) : 'Not entered',
      sbc: field.has(id) ? '' : '',
      cls: [sel === id ? 'sel' : '', !field.has(id) ? 'out' : ''].join(' '),
      cv: L.captain === id ? 'C' : L.vice === id ? 'V' : null,
      flag: field.has(id) ? null : 'r',
      onClick: () => click(id),
    }} />
  )
  const startersOut = xi.filter((id) => !field.has(id)).length
  return (
    <>
      <div className="head"><div><h1>Pick Team</h1><p>Gameweek {s.clock.gw}: {t.name}. {locked ? 'The deadline has passed: your team is locked.' : 'Tap a golfer, then tap another to swap them. Tap once for captain options.'}</p></div></div>
      {startersOut > 0 && !locked && <p className="news y">{startersOut} of your starting 9 {startersOut === 1 ? 'is' : 'are'} not in this week's field. Swap them for bench golfers who are, or they'll be auto-subbed if possible.</p>}
      {sel != null && <p className="news g">Now tap the golfer to swap with {golfer(sel).name}, or tap him again to cancel.</p>}
      <Pitch xi={xi} bench={bench} card={card} />
      <h3 style={{ marginTop: 18 }}>Chips</h3>
      <div className="chips">
        {CHIPS.filter((c) => c.id === 'stacked_field' || c.id === 'captain_fantastic').map((c) => {
          const on = me.pending.chip === c.id
          const av = chipAvailable(c.id, s.clock.gw, me.chips)
          return (
            <div key={c.id} className={`chip ${on ? 'on' : ''}`}><b>{c.name}</b><small>FPL: {c.fplName}. {c.blurb}</small>
              <button className="btn alt" disabled={locked || (!on && !av.ok)} title={av.reason} onClick={() => run((st) => toggleChip(st, c.id), () => (on ? remote.cancelChip() : remote.playChip(c.id)), on ? `${c.name} cancelled` : `${c.name} will be played this gameweek`)}>{on ? 'Cancel' : av.ok ? 'Play' : 'Used'}</button>
            </div>
          )
        })}
        <div className="chip"><b>Wildcard and Mulligan</b><small>Played from the Transfers page.</small><Link className="btn alt" to="/transfers" style={{ display: 'inline-grid', placeItems: 'center', textDecoration: 'none' }}>Transfers</Link></div>
      </div>
      <p style={{ color: 'var(--mute)', fontSize: 14 }}>Chips this half (GW{halfOf(s.clock.gw) === 1 ? '1–17' : '18–31'}): each can be played once.</p>
      {menu != null && (
        <Dialog title={golfer(menu).name} onClose={() => setMenu(null)}>
          <div className="opts">
            {xi.includes(menu) && L.captain !== menu && <button className="btn" onClick={() => { save({ ...L, captain: menu, vice: L.vice === menu ? L.captain : L.vice }); setMenu(null) }}>Make captain</button>}
            {xi.includes(menu) && L.vice !== menu && <button className="btn" onClick={() => { save({ ...L, vice: menu, captain: L.captain === menu ? L.vice : L.captain }); setMenu(null) }}>Make vice-captain</button>}
            <button className="btn alt" onClick={() => { setSel(menu); setMenu(null) }}>Substitute</button>
            <button className="btn alt" onClick={() => { const id = menu; setMenu(null); openGolfer(id) }}>View information</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
