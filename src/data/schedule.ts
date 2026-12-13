// 2027 PGA Tour schedule used by the game: 31 gameweeks plus the Zurich break.
// Week 2: The Sentry moved to Torrey Pines for 2027 (replacing the Farmers name), 25-30 Jan.
// Field sizes and cut rules are best guesses from the 2027 schedule announcement; check before launch.
import type { Tournament } from '../engine/types'

export const SCHEDULE: Tournament[] = [
  { week: 0, gw: 1, name: 'The American Express', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-01-18' },
  { week: 1, gw: 2, name: 'The Sentry', type: 'reg', fieldSize: 144, cutTop: 65, monday: '2027-01-25' },
  { week: 2, gw: 3, name: 'AT&T Pebble Beach Pro-Am', type: 'sig', fieldSize: 80, cutTop: 0, monday: '2027-02-01' },
  { week: 3, gw: 4, name: 'WM Phoenix Open', type: 'reg', fieldSize: 132, cutTop: 65, monday: '2027-02-08' },
  { week: 4, gw: 5, name: 'The Genesis Invitational', type: 'sig', fieldSize: 72, cutTop: 50, monday: '2027-02-15' },
  { week: 5, gw: 6, name: 'Cognizant Classic', type: 'reg', fieldSize: 144, cutTop: 65, monday: '2027-02-22' },
  { week: 6, gw: 7, name: 'Cadillac Championship', type: 'sig', fieldSize: 72, cutTop: 0, monday: '2027-03-01' },
  { week: 7, gw: 8, name: 'THE PLAYERS Championship', type: 'pla', fieldSize: 144, cutTop: 65, monday: '2027-03-08' },
  { week: 8, gw: 9, name: 'Arnold Palmer Invitational', type: 'sig', fieldSize: 72, cutTop: 50, monday: '2027-03-15' },
  { week: 9, gw: 10, name: 'Valspar Championship', type: 'reg', fieldSize: 144, cutTop: 65, monday: '2027-03-22' },
  { week: 10, gw: 11, name: "Texas Children's Houston Open", type: 'reg', fieldSize: 132, cutTop: 65, monday: '2027-03-29' },
  { week: 11, gw: 12, name: 'The Masters', type: 'maj', fieldSize: 91, cutTop: 50, monday: '2027-04-05' },
  { week: 12, gw: 13, name: 'RBC Heritage', type: 'sig', fieldSize: 72, cutTop: 0, monday: '2027-04-12' },
  { week: 13, gw: null, name: 'Zurich Classic', type: 'brk', fieldSize: 0, cutTop: 0, monday: '2027-04-19' },
  { week: 14, gw: 14, name: 'Valero Texas Open', type: 'reg', fieldSize: 144, cutTop: 65, monday: '2027-04-26' },
  { week: 15, gw: 15, name: 'The CJ Cup Byron Nelson', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-05-03' },
  { week: 16, gw: 16, name: 'Truist Championship', type: 'sig', fieldSize: 72, cutTop: 0, monday: '2027-05-10' },
  { week: 17, gw: 17, name: 'PGA Championship', type: 'maj', fieldSize: 156, cutTop: 70, monday: '2027-05-17' },
  { week: 18, gw: 18, name: 'Charles Schwab Challenge', type: 'reg', fieldSize: 120, cutTop: 65, monday: '2027-05-24' },
  { week: 19, gw: 19, name: 'Memorial Tournament', type: 'sig', fieldSize: 72, cutTop: 50, monday: '2027-05-31' },
  { week: 20, gw: 20, name: 'RBC Canadian Open', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-06-07' },
  { week: 21, gw: 21, name: 'U.S. Open', type: 'maj', fieldSize: 156, cutTop: 60, monday: '2027-06-14' },
  { week: 22, gw: 22, name: 'Travelers Championship', type: 'sig', fieldSize: 72, cutTop: 0, monday: '2027-06-21' },
  { week: 23, gw: 23, name: 'John Deere Classic', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-06-28' },
  { week: 24, gw: 24, name: 'Genesis Scottish Open', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-07-05' },
  { week: 25, gw: 25, name: 'The Open Championship', type: 'maj', fieldSize: 156, cutTop: 70, monday: '2027-07-12' },
  { week: 26, gw: 26, name: 'Rocket Classic', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-07-19' },
  { week: 27, gw: 27, name: '3M Open', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-07-26' },
  { week: 28, gw: 28, name: 'Wyndham Championship', type: 'reg', fieldSize: 156, cutTop: 65, monday: '2027-08-02' },
  { week: 29, gw: 29, name: 'FedEx St. Jude Championship', type: 'po', fieldSize: 70, cutTop: 0, monday: '2027-08-09' },
  { week: 30, gw: 30, name: 'BMW Championship', type: 'po', fieldSize: 50, cutTop: 0, monday: '2027-08-16' },
  { week: 31, gw: 31, name: 'TOUR Championship', type: 'tc', fieldSize: 30, cutTop: 0, monday: '2027-08-23' },
]

export const GAMEWEEKS = SCHEDULE.filter((t) => t.gw !== null)
export const NUM_GW = GAMEWEEKS.length
export const tournamentForGw = (gw: number): Tournament => {
  const t = GAMEWEEKS.find((x) => x.gw === gw)
  if (!t) throw new Error(`No gameweek ${gw}`)
  return t
}
/** Last gameweek of the first chip half (PGA Championship). */
export const CHIP_SPLIT_GW = GAMEWEEKS.find((t) => t.name === 'PGA Championship')!.gw!
