// Every game number in one place, so a rule change is a one-line edit.
// Money is in tenths of £1m (1000 = £100.0m). Points are in tenths (73 = 7.3 pts).

export const RULES = {
  squadSize: 15,
  starters: 9,
  benchSize: 6,
  budget: 1000,
  minPrice: 45,
  maxPrice: 150,
  freeTransfersPerGw: 1,
  maxBankedTransfers: 5,
  /** Points (tenths) lost per extra transfer: -5 pts. */
  hitCost: 50,
  captainMultiplier: 2,
  tripleCaptainMultiplier: 3,
  /** Deadline is 90 minutes before the first Thursday tee time. */
  deadlineMinutesBeforeFirstTee: 90,
} as const

/**
 * Scoring in "quarter FanTeam units": FanTeam points x4, so every value is a whole number
 * (FanTeam's bounce-back is +0.25). game points = FanTeam / 10 = units / 40.
 */
export const SCORING = {
  hole: {
    betterThanEagle: 40, // +10 FT -> +1.0
    eagle: 32, // +8 -> +0.8
    birdie: 12, // +3 -> +0.3
    par: 2, // +0.5 -> +0.05
    bogey: -2, // -0.5 -> -0.05
    doubleBogey: -4, // -1 -> -0.1
    tripleOrWorse: -8, // -2 -> -0.2
  },
  bonus: {
    bogeyFreeRound: 12, // +3 -> +0.3
    threeBirdieStreak: 12, // +3 -> +0.3
    roundOf64OrBetter: 12, // +3 -> +0.3
    allFourUnder70: 20, // +5 -> +0.5
    bounceBack: 1, // +0.25 -> +0.025
  },
  /** [worst position that earns it, units]. Ties take the higher value. */
  finish: [
    [1, 100],
    [2, 80],
    [3, 60],
    [10, 40],
    [20, 20],
    [30, 16],
    [40, 12],
    [50, 8],
    [60, 4],
  ] as [number, number][],
}
