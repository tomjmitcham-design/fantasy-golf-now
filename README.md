# Fantasy Golf Now

Season-long PGA Tour fantasy golf that plays like Fantasy Premier League.
(Working name; it lives only in `src/brand.ts`.)

## Run it

    npm install
    npm run dev      # opens the game at http://localhost:5173
    npm test         # runs the rules tests

Use the **Test controls** box at the bottom of every page to pass a deadline,
play holes, finish a gameweek or jump ahead. Scores are made up by the mock feed.

## How it's organised

| Folder | What's in it |
| --- | --- |
| `src/engine/` | The rules: scoring, captain, auto-subs, chips, transfers, prices, leagues. Pure code with tests. Every number is in `rules.ts`. |
| `src/data/` | The 240-golfer pool and the 2027 schedule (31 gameweeks). |
| `src/feed/` | The live-scoring interface (`feed.ts`) and a mock feed. A real supplier (ESPN for testing, a licensed feed for launch) is one new class here. |
| `src/store/` | Game state and actions. Today it's saved in the browser; it moves to Supabase next. |
| `src/ui/` | The pages, styled after the prototype. |
| `supabase/migrations/` | The database design for going online (not applied yet). |

## Not built yet

Sign-up and accounts, the Supabase backend, the real scoring feed, the manual
score-correction screen, privacy and terms pages, emails, price changes running
nightly (the algorithm is in `engine/prices.ts`), the cup and Manager of the Month.
