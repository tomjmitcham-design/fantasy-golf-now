# Fantasy Golf Now

Season-long PGA Tour fantasy golf that plays like Fantasy Premier League.
(Working name; it lives only in `src/brand.ts`.)

## Run it

    npm install
    npm run dev      # opens the game at http://localhost:5173
    npm test         # runs the rules tests

Without settings the site runs in **test mode**: everything is saved in the browser
and scores are made up. With the two settings in `.env.example` (set them in Vercel too)
it runs **online** against Supabase, with sign-up.

In test mode, use the **Test controls** box at the bottom of every page to pass a deadline,
play holes, finish a gameweek or jump ahead. Scores are made up by the mock feed.

## How it's organised

| Folder | What's in it |
| --- | --- |
| `src/engine/` | The rules: scoring, captain, auto-subs, chips, transfers, prices, leagues. Pure code with tests. Every number is in `rules.ts`. |
| `src/data/` | The 240-golfer pool and the 2027 schedule (31 gameweeks). |
| `src/feed/` | The live-scoring interface (`feed.ts`) and a mock feed. A real supplier (ESPN for testing, a licensed feed for launch) is one new class here. |
| `src/store/` | Game state and actions. Today it's saved in the browser; it moves to Supabase next. |
| `src/ui/` | The pages, styled after the prototype. |
| `src/online/` | Online mode: sign-in, loading from Supabase, calling the server functions. |
| `supabase/migrations/` | The database, in order. All applied to the live project. Players can only change data through the functions in 0002. |

## Not built yet

The scoring job and real feed, the manual score-correction screen, the wording of the
privacy and terms pages, a branded email sender for sign-up emails, emails, price changes running
nightly (the algorithm is in `engine/prices.ts`), the cup and Manager of the Month.
