// Chips: each one twice a season, one set per half, one chip per gameweek.
import { CHIP_SPLIT_GW } from '../data/schedule'
import type { ChipName } from './types'

export const CHIPS: { id: ChipName; name: string; fplName: string; blurb: string }[] = [
  { id: 'wildcard', name: 'Wildcard', fplName: 'Wildcard', blurb: 'Unlimited free transfers, permanent.' },
  { id: 'mulligan', name: 'Mulligan', fplName: 'Free Hit', blurb: 'Unlimited transfers for one week; your squad goes back after.' },
  { id: 'stacked_field', name: 'Stacked Field', fplName: 'Bench Boost', blurb: 'All 15 golfers score this week.' },
  { id: 'captain_fantastic', name: 'Captain Fantastic', fplName: 'Triple Captain', blurb: 'Your captain scores x3 instead of x2.' },
]

export const halfOf = (gw: number): 1 | 2 => (gw <= CHIP_SPLIT_GW ? 1 : 2)

export interface ChipUse {
  chip: ChipName
  gw: number
}

export function chipAvailable(chip: ChipName, gw: number, used: ChipUse[]): { ok: boolean; reason?: string } {
  if (gw === 1 && (chip === 'wildcard' || chip === 'mulligan'))
    return { ok: false, reason: 'Transfers are already unlimited before Gameweek 1.' }
  if (used.some((u) => u.gw === gw)) return { ok: false, reason: 'Only one chip per gameweek.' }
  if (used.some((u) => u.chip === chip && halfOf(u.gw) === halfOf(gw)))
    return { ok: false, reason: `Already used in this half of the season (${halfOf(gw) === 1 ? 'GW1–' + CHIP_SPLIT_GW : 'GW' + (CHIP_SPLIT_GW + 1) + '–31'}).` }
  return { ok: true }
}
