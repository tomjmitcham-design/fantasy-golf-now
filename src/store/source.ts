// Where tournament data comes from. Test mode uses the mock feed; online mode
// swaps in data loaded from Supabase. The rest of the game doesn't know which.
import type { EventSnapshot } from '../feed/feed'

export interface Source {
  /** Scores for a gameweek. `fallback` is the test-mode snapshot builder. */
  snapshot(gw: number): EventSnapshot | null
  field(gw: number): Set<number> | null
  price(id: number): number | null
}

let current: Source | null = null
export const setSource = (s: Source | null) => { current = s }
export const source = () => current
