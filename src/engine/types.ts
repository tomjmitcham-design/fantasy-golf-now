// Core types shared by the engine, the data feed and the UI.

export type GolferStatus = 'T' | 'C' | 'L' | 'P' | 'K' | 'D' | 'Q' | 'W' | 'LIV'

export interface Golfer {
  id: number
  name: string
  country: string
  /** Starting price in £m, e.g. 15.0 */
  price: number
  status: GolferStatus
  fedexRank: number
}

export type EventType = 'reg' | 'sig' | 'pla' | 'maj' | 'po' | 'tc' | 'brk'

export interface Tournament {
  /** Calendar week index from 0 (week of 18 Jan 2027). */
  week: number
  /** Gameweek number 1..31, or null for the Zurich break week. */
  gw: number | null
  name: string
  type: EventType
  fieldSize: number
  /** Players making the cut (top N and ties); 0 = no cut. */
  cutTop: number
  /** Monday of the tournament week, ISO date. */
  monday: string
}

/** One hole as played: strokes and par. */
export interface HoleScore {
  hole: number
  par: number
  strokes: number
}

export interface RoundCard {
  round: 1 | 2 | 3 | 4
  holes: HoleScore[]
}

export type PlayerEventStatus =
  | 'not_entered' // not in the field
  | 'wd_before' // withdrew before teeing off
  | 'playing'
  | 'missed_cut'
  | 'wd' // withdrew mid-event
  | 'dq'
  | 'finished'

export interface PlayerEventResult {
  golferId: number
  status: PlayerEventStatus
  rounds: RoundCard[]
  /** Final position (1 = winner). Ties share the higher (better) position. */
  position: number | null
}

export type ChipName = 'wildcard' | 'mulligan' | 'stacked_field' | 'captain_fantastic'

export interface Lineup {
  /** 15 golfer ids: first 9 are starters, then bench in order 1..6. */
  order: number[]
  captain: number
  vice: number
}
