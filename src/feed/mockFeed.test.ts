import { describe, expect, it } from 'vitest'
import { mockSnapshot, mockField } from './mockFeed'
import { scoreGolferWeek } from '../engine/scoring'
import { GAMEWEEKS } from '../data/schedule'

describe('mock feed', () => {
  it('produces sensible fields and scores for every gameweek', () => {
    for (const t of GAMEWEEKS) {
      const f = mockField(t)
      expect(f.length).toBeGreaterThan(20)
      expect(f.length).toBeLessThanOrEqual(t.fieldSize)
    }
    const s = mockSnapshot(1, 'final')
    const winner = s.results.find((r) => r.position === 1)!
    expect(s.results.filter((r) => r.position === 1).length).toBe(1)
    const pts = scoreGolferWeek(winner).points
    expect(pts).toBeGreaterThan(80) // a winner scores roughly 11-16
    expect(pts).toBeLessThan(220)
    const mc = s.results.find((r) => r.status === 'missed_cut')!
    expect(mc.rounds.length).toBe(2)
  })
  it('live snapshots only show holes played so far', () => {
    const s = mockSnapshot(3, 'live', { round: 2, hole: 9 })
    const r = s.results.find((x) => x.status === 'playing')!
    expect(r.rounds.length).toBe(2)
    expect(r.rounds[1].holes.length).toBe(9)
  })
  it('average starter scores land near the design numbers', () => {
    const s = mockSnapshot(5, 'final')
    const pts = s.results.map((r) => scoreGolferWeek(r).points)
    const avg = pts.reduce((a, b) => a + b, 0) / pts.length / 10
    expect(avg).toBeGreaterThan(3)
    expect(avg).toBeLessThan(10)
  })
})
