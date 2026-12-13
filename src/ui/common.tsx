import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { golfer, price, fieldFor, type GameState } from '../store/game'
import { shirt, HOLE } from './art'
import { tournamentForGw } from '../data/schedule'
import type { EventType } from '../engine/types'

export const pts = (t: number) => (t / 10).toFixed(1)
export const money = (t: number) => `£${(t / 10).toFixed(1)}m`
export const num = (n: number) => n.toLocaleString('en-GB')
export const surname = (id: number) => golfer(id).name.split(' ').slice(1).join(' ') || golfer(id).name
export const TYPE_NAME: Record<EventType, string> = { reg: 'Regular', sig: 'Signature', pla: 'THE PLAYERS', maj: 'Major', po: 'Playoff', tc: 'Finale', brk: 'Break' }
export const fmtDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export interface Ctx {
  s: GameState
  act: (f: (s: GameState) => GameState, okMsg?: string) => boolean
  /** Test mode applies `local`; online mode applies it straight away for speed, then calls the server and reloads. */
  run: (local: ((s: GameState) => GameState) | null, server: () => PromiseLike<unknown>, okMsg?: string) => Promise<boolean>
  toast: (m: string) => void
  openGolfer: (id: number) => void
}
export const GameCtx = createContext<Ctx>(null!)
export const useGame = () => useContext(GameCtx)

export function Shirt({ id }: { id: number }) {
  const g = golfer(id)
  const html = useMemo(() => shirt({ id: g.id, c: g.country }), [g.id, g.country])
  return <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: html }} />
}

export interface CardOpts {
  sub: ReactNode
  sbc?: string
  cls?: string
  cv?: 'C' | 'V' | null
  flag?: 'y' | 'r' | null
  onClick?: () => void
  label?: string
}
export function Card({ id, o }: { id: number; o: CardOpts }) {
  const cls = ['pl', o.cls].filter(Boolean).join(' ')
  return (
    <button className={cls} onClick={o.onClick} aria-label={o.label ?? golfer(id).name}>
      {o.flag && <span className={`fl ${o.flag}`}>{o.flag === 'y' ? '!' : '×'}</span>}
      {o.cv && <span className={`cv ${o.cv === 'V' ? 'v' : ''}`}>{o.cv}</span>}
      <Shirt id={id} />
      <span className="nm">{surname(id)}</span>
      <span className={`sb ${o.sbc ?? ''}`}>{o.sub}</span>
    </button>
  )
}

const rowsOf = (xi: number[]) => {
  const n = xi.length, k = n <= 6 ? 2 : n <= 12 ? 3 : 4
  const out: number[][] = []
  let i = 0
  for (let r = 0; r < k; r++) { const c = Math.round((n - i) / (k - r)); out.push(xi.slice(i, i + c)); i += c }
  return out
}
export function Pitch({ xi, bench, card, benchLabel = 'Bench' }: { xi: number[]; bench: number[]; card: (id: number, onBench: boolean, i: number) => ReactNode; benchLabel?: string }) {
  return (
    <div className="pitch">
      <span dangerouslySetInnerHTML={{ __html: HOLE }} style={{ display: 'contents' }} />
      {rowsOf(xi).map((r, i) => <div className="prow" key={i}>{r.map((id, j) => <span key={id} style={{ display: 'contents' }}>{card(id, false, j)}</span>)}</div>)}
      {bench.length > 0 && (
        <div className="bench"><h4>{benchLabel}</h4><div className="prow">{bench.map((id, i) => <span key={id} style={{ display: 'contents' }}>{card(id, true, i)}</span>)}</div></div>
      )}
    </div>
  )
}

/** Field status flag for the upcoming gameweek: '' in field, 'r' not entered. */
export function flagFor(id: number, gw: number): 'r' | null {
  return fieldFor(gw).has(id) ? null : 'r'
}
export const nextEventName = (gw: number) => tournamentForGw(gw).name
export const priceOf = price

export function Dialog({ title, sub, children, onClose, head }: { title: string; sub?: ReactNode; children: ReactNode; onClose: () => void; head?: ReactNode }) {
  return (
    <div className="dl" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title}>
        <div className="dh">{head}<div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="x" onClick={onClose} aria-label="Close" autoFocus>×</button></div>
        <div className="db">{children}</div>
      </div>
    </div>
  )
}

export function Tag({ type }: { type: EventType }) {
  return <span className={`tag ${type}`}>{TYPE_NAME[type]}</span>
}
