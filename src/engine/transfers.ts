// Squad building, transfers, free transfers, hits and selling prices (all FPL rules).
import { RULES } from './rules'
import type { ChipName } from './types'

export interface OwnedGolfer {
  golferId: number
  /** Price paid, tenths of £m. */
  bought: number
}

export interface Squad {
  players: OwnedGolfer[]
  /** Money in the bank, tenths of £m. */
  bank: number
}

/** FPL selling price: purchase price plus half of any profit, rounded down to £0.1m. */
export function sellingPrice(bought: number, current: number): number {
  if (current <= bought) return current
  return bought + Math.floor((current - bought) / 2)
}

export function squadValue(sq: Squad, price: (id: number) => number): number {
  return sq.players.reduce((s, p) => s + sellingPrice(p.bought, price(p.golferId)), 0) + sq.bank
}

export function validateNewSquad(ids: number[], price: (id: number) => number): string[] {
  const errs: string[] = []
  if (ids.length !== RULES.squadSize) errs.push(`Pick exactly ${RULES.squadSize} golfers (you have ${ids.length}).`)
  if (new Set(ids).size !== ids.length) errs.push('Each golfer can only be picked once.')
  const cost = ids.reduce((s, id) => s + price(id), 0)
  if (cost > RULES.budget) errs.push(`Over budget by £${((cost - RULES.budget) / 10).toFixed(1)}m.`)
  return errs
}

export function newSquad(ids: number[], price: (id: number) => number): Squad {
  const errs = validateNewSquad(ids, price)
  if (errs.length) throw new Error(errs.join(' '))
  const players = ids.map((golferId) => ({ golferId, bought: price(golferId) }))
  return { players, bank: RULES.budget - players.reduce((s, p) => s + p.bought, 0) }
}

export interface TransferPlan {
  out: number[]
  in: number[]
}

export interface TransferQuote {
  ok: boolean
  errors: string[]
  newSquad: Squad | null
  count: number
  freeUsed: number
  hitPoints: number
}

/**
 * Prices a set of transfers. `freeTransfers` is what the manager has this gameweek;
 * `unlimited` is true before the GW1 deadline or with a Wildcard/Mulligan active.
 */
export function quoteTransfers(
  sq: Squad,
  plan: TransferPlan,
  price: (id: number) => number,
  freeTransfers: number,
  unlimited: boolean,
): TransferQuote {
  const errors: string[] = []
  if (plan.out.length !== plan.in.length) errors.push('Sell and buy the same number of golfers.')
  const owned = new Set(sq.players.map((p) => p.golferId))
  for (const id of plan.out) if (!owned.has(id)) errors.push(`You don't own golfer ${id}.`)
  for (const id of plan.in) if (owned.has(id) && !plan.out.includes(id)) errors.push(`Already in your squad: ${id}.`)
  if (new Set(plan.in).size !== plan.in.length) errors.push('Each golfer can only be bought once.')
  if (errors.length) return { ok: false, errors, newSquad: null, count: 0, freeUsed: 0, hitPoints: 0 }

  let bank = sq.bank
  const players = sq.players.filter((p) => {
    if (!plan.out.includes(p.golferId)) return true
    bank += sellingPrice(p.bought, price(p.golferId))
    return false
  })
  for (const id of plan.in) {
    bank -= price(id)
    players.push({ golferId: id, bought: price(id) })
  }
  if (bank < 0) errors.push(`Not enough money: £${(-bank / 10).toFixed(1)}m short.`)
  const count = plan.in.length
  const freeUsed = unlimited ? 0 : Math.min(count, freeTransfers)
  const hitPoints = unlimited ? 0 : Math.max(0, count - freeTransfers) * RULES.hitCost
  return { ok: errors.length === 0, errors, newSquad: errors.length ? null : { players, bank }, count, freeUsed, hitPoints }
}

/** Free transfers carried into the next gameweek (FPL: +1, banked up to 5; chips don't use them). */
export function nextFreeTransfers(current: number, used: number, chip: ChipName | null): number {
  const spent = chip === 'wildcard' || chip === 'mulligan' ? 0 : used
  return Math.min(RULES.maxBankedTransfers, Math.max(0, current - spent) + RULES.freeTransfersPerGw)
}
