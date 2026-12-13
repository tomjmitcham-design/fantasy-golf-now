// Overnight price changes, driven by transfer pressure (algorithm from the design doc).

export interface PriceState {
  golferId: number
  price: number // tenths of £m
  /** Net transfers in minus out since the last change (wildcard counts half; mulligan not at all). */
  pressure: number
  /** Share of active managers who own him, 0..1 */
  ownership: number
  /** Price change already applied this gameweek, tenths. */
  changeThisGw: number
}

export const PRICE_RULES = {
  riseShare: 0.01,
  riseMin: 100,
  fallShare: 0.006,
  fallMin: 60,
  maxPerGw: 3,
  minPrice: 45,
  maxPrice: 150,
}

export function transferWeight(chip: 'wildcard' | 'mulligan' | null, beforeGw1: boolean): number {
  if (beforeGw1 || chip === 'mulligan') return 0
  return chip === 'wildcard' ? 0.5 : 1
}

/** One nightly run. Returns the golfers whose price changed (+1 or -1 tenth). Frozen during an event. */
export function nightlyPriceRun(states: PriceState[], activeManagers: number, frozen: boolean) {
  const changes: { golferId: number; delta: 1 | -1 }[] = []
  if (frozen) return changes
  for (const s of states) {
    const rise = Math.max(PRICE_RULES.riseMin, PRICE_RULES.riseShare * activeManagers) * (1 + s.ownership)
    const fall = Math.max(PRICE_RULES.fallMin, PRICE_RULES.fallShare * activeManagers)
    if (s.pressure >= rise && s.changeThisGw < PRICE_RULES.maxPerGw && s.price < PRICE_RULES.maxPrice) {
      changes.push({ golferId: s.golferId, delta: 1 })
    } else if (s.pressure <= -fall && s.changeThisGw > -PRICE_RULES.maxPerGw && s.price > PRICE_RULES.minPrice) {
      changes.push({ golferId: s.golferId, delta: -1 })
    }
  }
  return changes
}
