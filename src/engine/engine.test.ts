import { describe, expect, it } from 'vitest'
import { holeUnits, roundBreakdown, scoreGolferWeek, unitsToTenths, teedOff } from './scoring'
import { scoreTeamWeek, type GolferWeek } from './team'
import { sellingPrice, quoteTransfers, newSquad, nextFreeTransfers, validateNewSquad } from './transfers'
import { chipAvailable } from './chips'
import { classicTable, h2hFixtures, h2hTable, AVERAGE } from './leagues'
import { nightlyPriceRun } from './prices'
import type { HoleScore, PlayerEventResult, RoundCard } from './types'

const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5] // par 72
const round = (n: 1 | 2 | 3 | 4, diffs: number[]): RoundCard => ({
  round: n,
  holes: diffs.map((d, i): HoleScore => ({ hole: i + 1, par: PARS[i], strokes: PARS[i] + d })),
})
const pars = () => Array(18).fill(0)

describe('hole scoring', () => {
  it('matches FanTeam values x4', () => {
    expect(holeUnits({ hole: 1, par: 4, strokes: 4 })).toBe(2) // +0.5 FT
    expect(holeUnits({ hole: 1, par: 4, strokes: 3 })).toBe(12)
    expect(holeUnits({ hole: 1, par: 5, strokes: 3 })).toBe(32)
    expect(holeUnits({ hole: 1, par: 5, strokes: 2 })).toBe(40)
    expect(holeUnits({ hole: 1, par: 3, strokes: 1 })).toBe(40) // ace = better than eagle
    expect(holeUnits({ hole: 1, par: 4, strokes: 5 })).toBe(-2)
    expect(holeUnits({ hole: 1, par: 4, strokes: 6 })).toBe(-4)
    expect(holeUnits({ hole: 1, par: 4, strokes: 9 })).toBe(-8)
  })
})

describe('round bonuses', () => {
  it('all pars: bogey-free bonus only', () => {
    const r = roundBreakdown(round(1, pars()))
    expect(r.holeUnits).toBe(36)
    expect(r.bogeyFree).toBe(12)
    expect(r.streaks).toBe(0)
    expect(r.lowRound).toBe(0)
  })
  it('three birdies in a row, a 64, and a bounce back', () => {
    const d = pars()
    d[0] = d[1] = d[2] = -1 // streak
    d[4] = 1 // bogey
    d[5] = -1 // bounce back
    d[8] = d[10] = d[12] = d[14] = -1
    d[16] = -1 // 9 birdies, 1 bogey: 64
    const r = roundBreakdown(round(1, d))
    expect(r.strokes).toBe(64)
    expect(r.streaks).toBe(12)
    expect(r.lowRound).toBe(12)
    expect(r.bounceBacks).toBe(1)
    expect(r.bogeyFree).toBe(0)
  })
  it('a run of six birdies counts once', () => {
    const d = pars()
    for (let i = 0; i < 6; i++) d[i] = -1
    expect(roundBreakdown(round(1, d)).streaks).toBe(12)
  })
  it('incomplete rounds earn no bogey-free or low-round bonus', () => {
    const r = roundBreakdown({ round: 1, holes: round(1, pars()).holes.slice(0, 10) })
    expect(r.bogeyFree).toBe(0)
  })
})

describe('golfer week', () => {
  it('a winner who shot four 68s', () => {
    const d = pars()
    d[0] = d[5] = d[10] = d[15] = -1 // 68, no streak, bogey-free
    const res: PlayerEventResult = { golferId: 1, status: 'finished', position: 1, rounds: [1, 2, 3, 4].map((n) => round(n as 1, d)) }
    const w = scoreGolferWeek(res)
    // per round: 14 pars*2 + 4 birdies*12 = 76, + bogey-free 12 = 88; x4 = 352; +20 all under 70; +100 win = 472
    expect(w.totalUnits).toBe(472)
    expect(w.points).toBe(118) // 11.8
  })
  it('missed cut gets no finishing points', () => {
    const res: PlayerEventResult = { golferId: 1, status: 'missed_cut', position: 80, rounds: [round(1, pars()), round(2, pars())] }
    expect(scoreGolferWeek(res).finish).toBe(0)
  })
  it('rounds half up to one decimal', () => {
    expect(unitsToTenths(2)).toBe(1) // 0.05 -> 0.1
    expect(unitsToTenths(1)).toBe(0) // 0.025 -> 0.0
    expect(unitsToTenths(-2)).toBe(0) // -0.05 -> -0.0 (half up)
    expect(unitsToTenths(-3)).toBe(-1)
  })
  it('a withdrawal before round 1 did not tee off', () => {
    expect(teedOff({ golferId: 1, status: 'wd_before', position: null, rounds: [] })).toBe(false)
  })
})

describe('team week', () => {
  const order = Array.from({ length: 15 }, (_, i) => i + 1)
  const weeks = (f: (id: number) => GolferWeek) => new Map(order.map((id) => [id, f(id)]))
  it('captain doubles, bench does not count', () => {
    const r = scoreTeamWeek({ order, captain: 1, vice: 2 }, weeks(() => ({ teed: true, points: 50 })), null)
    expect(r.total).toBe(50 * 10) // 9 starters + captain bonus
  })
  it('auto-subs in bench order and vice takes the armband', () => {
    const w = weeks((id) => ({ teed: id !== 1 && id !== 3 && id !== 10, points: id * 10 }))
    const r = scoreTeamWeek({ order, captain: 1, vice: 2 }, w, null)
    expect(r.subs).toEqual([[1, 11], [3, 12]]) // 10 didn't play, so 11 then 12
    expect(r.captainUsed).toBe(2)
  })
  it('captain floored at zero', () => {
    const w = weeks((id) => ({ teed: true, points: id === 1 ? -5 : 0 }))
    expect(scoreTeamWeek({ order, captain: 1, vice: 2 }, w, null).total).toBe(0)
  })
  it('Stacked Field counts all 15, Captain Fantastic triples', () => {
    const w = weeks(() => ({ teed: true, points: 10 }))
    expect(scoreTeamWeek({ order, captain: 1, vice: 2 }, w, 'stacked_field').total).toBe(160)
    expect(scoreTeamWeek({ order, captain: 1, vice: 2 }, w, 'captain_fantastic').total).toBe(110)
  })
  it('hits come off the total', () => {
    const w = weeks(() => ({ teed: true, points: 10 }))
    expect(scoreTeamWeek({ order, captain: 1, vice: 2 }, w, null, 50).total).toBe(50)
  })
})

describe('transfers', () => {
  const price = (id: number) => (id <= 5 ? 100 : 50)
  const ids = Array.from({ length: 15 }, (_, i) => i + 1)
  it('budget is enforced', () => {
    expect(validateNewSquad(ids, price)).toEqual([]) // 500 + 500 = 1000
    expect(validateNewSquad(ids, () => 70)[0]).toMatch(/Over budget by £5.0m/)
  })
  it('selling price keeps half the profit, rounded down', () => {
    expect(sellingPrice(80, 83)).toBe(81)
    expect(sellingPrice(80, 84)).toBe(82)
    expect(sellingPrice(80, 78)).toBe(78)
  })
  it('extra transfers cost 5 points each', () => {
    const sq = newSquad(ids, price)
    const q = quoteTransfers(sq, { out: [6, 7, 8], in: [20, 21, 22] }, price, 1, false)
    expect(q.ok).toBe(true)
    expect(q.hitPoints).toBe(100)
    expect(quoteTransfers(sq, { out: [6, 7, 8], in: [20, 21, 22] }, price, 1, true).hitPoints).toBe(0)
  })
  it('cannot overspend', () => {
    const sq = newSquad(ids, price)
    const q = quoteTransfers(sq, { out: [6], in: [30] }, (id) => (id === 30 ? 150 : price(id)), 1, false)
    expect(q.ok).toBe(false)
  })
  it('free transfers bank up to 5 and chips do not use them', () => {
    expect(nextFreeTransfers(1, 0, null)).toBe(2)
    expect(nextFreeTransfers(5, 0, null)).toBe(5)
    expect(nextFreeTransfers(2, 3, null)).toBe(1)
    expect(nextFreeTransfers(2, 8, 'wildcard')).toBe(3)
  })
})

describe('chips', () => {
  it('one per half, one per gameweek', () => {
    expect(chipAvailable('wildcard', 5, [{ chip: 'wildcard', gw: 3 }]).ok).toBe(false)
    expect(chipAvailable('wildcard', 18, [{ chip: 'wildcard', gw: 3 }]).ok).toBe(true)
    expect(chipAvailable('mulligan', 5, [{ chip: 'stacked_field', gw: 5 }]).ok).toBe(false)
    expect(chipAvailable('mulligan', 1, []).ok).toBe(false)
  })
})

describe('leagues', () => {
  it('classic tie-breaks on best week then fewest transfers', () => {
    const t = classicTable(
      [
        { managerId: 'a', gwPoints: [50, 50], transfersMade: 3 },
        { managerId: 'b', gwPoints: [40, 60], transfersMade: 3 },
        { managerId: 'c', gwPoints: [60, 40], transfersMade: 1 },
      ],
      2,
    )
    expect(t.map((r) => r.managerId)).toEqual(['c', 'b', 'a'])
  })
  it('odd head-to-head leagues play the Average', () => {
    const f = h2hFixtures(['a', 'b', 'c'], [1, 2, 3])
    const all = [...f.values()].flat().flat()
    expect(all.filter((x) => x === AVERAGE).length).toBe(3)
    const t = h2hTable(f, (id) => ({ a: 70, b: 60, c: 50 })[id]!, () => 55)
    expect(t[0].managerId).toBe('a')
    expect(t[0].score).toBe(9)
  })
})

describe('prices', () => {
  it('rises need more pressure for popular golfers', () => {
    const s = { golferId: 1, price: 100, pressure: 150, ownership: 0.6, changeThisGw: 0 }
    expect(nightlyPriceRun([s], 10000, false)).toEqual([]) // needs 160
    expect(nightlyPriceRun([{ ...s, ownership: 0.4 }], 10000, false)).toEqual([{ golferId: 1, delta: 1 }])
    expect(nightlyPriceRun([{ ...s, pressure: -70 }], 10000, false)).toEqual([{ golferId: 1, delta: -1 }])
    expect(nightlyPriceRun([s], 10000, true)).toEqual([])
  })
})
