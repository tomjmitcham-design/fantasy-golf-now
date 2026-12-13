// The live-scoring feed is the one part of the game that depends on an outside supplier.
// Everything else talks to this interface, so swapping the mock for ESPN (beta) or a
// licensed feed (launch) means writing one new class, not touching the game.
import type { PlayerEventResult } from '../engine/types'

export type EventState = 'upcoming' | 'live' | 'final'

export interface EventSnapshot {
  gw: number
  state: EventState
  /** How far play has got: round 1-4 and holes completed in that round by the leaders. */
  thru: { round: number; hole: number }
  results: PlayerEventResult[]
}

export interface ScoringFeed {
  readonly name: string
  /** Golfers committed to the gameweek's event (the "team news"). */
  getField(gw: number): Promise<number[]>
  /** Scores so far. Mock feeds can be told how far through the event to report. */
  getEvent(gw: number): Promise<EventSnapshot>
}
