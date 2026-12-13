-- Fantasy Golf Now: first database schema (Supabase / Postgres).
-- Money in tenths of £1m, points in tenths.
-- Row Level Security: managers can read everything public and change only their own team.

create table golfers (
  id serial primary key,
  name text not null,
  country char(3) not null,
  status text not null,
  price smallint not null check (price between 40 and 160),
  feed_id text unique            -- the supplier's id for this golfer
);

create table gameweeks (
  gw smallint primary key,
  name text not null,
  type text not null check (type in ('reg','sig','pla','maj','po','tc')),
  monday date not null,
  deadline timestamptz not null,
  field_size smallint,
  cut_top smallint,
  state text not null default 'upcoming' check (state in ('upcoming','live','final')),
  feed_event_id text
);

create table field_entries (            -- "team news": who is committed each week
  gw smallint references gameweeks,
  golfer_id int references golfers,
  status text not null default 'committed' check (status in ('committed','alternate','withdrawn')),
  primary key (gw, golfer_id)
);

create table hole_scores (              -- raw feed data, one row per hole played
  gw smallint references gameweeks,
  golfer_id int references golfers,
  round smallint check (round between 1 and 4),
  hole smallint check (hole between 1 and 18),
  par smallint not null,
  strokes smallint not null,
  source text not null default 'feed' check (source in ('feed','manual')),  -- manual = correction screen
  updated_at timestamptz default now(),
  primary key (gw, golfer_id, round, hole)
);

create table golfer_results (           -- computed by the scoring job from hole_scores
  gw smallint references gameweeks,
  golfer_id int references golfers,
  status text not null,
  position smallint,
  units int not null,                    -- quarter FanTeam units
  points smallint not null,              -- tenths
  primary key (gw, golfer_id)
);

create table managers (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  team_name text not null check (char_length(team_name) <= 30),
  country char(3),
  fav_club text,
  bank smallint not null default 1000,
  free_transfers smallint not null default 1,
  created_at timestamptz default now()
);

create table squad_players (
  manager_id uuid references managers on delete cascade,
  golfer_id int references golfers,
  bought smallint not null,
  primary key (manager_id, golfer_id)
);

create table picks (                     -- the lineup locked at each deadline
  manager_id uuid references managers on delete cascade,
  gw smallint references gameweeks,
  slot smallint check (slot between 1 and 15),   -- 1-9 starters, 10-15 bench in order
  golfer_id int references golfers,
  is_captain boolean default false,
  is_vice boolean default false,
  primary key (manager_id, gw, slot)
);

create table manager_gameweeks (
  manager_id uuid references managers on delete cascade,
  gw smallint references gameweeks,
  chip text check (chip in ('wildcard','mulligan','stacked_field','captain_fantastic')),
  transfers smallint default 0,
  hits smallint default 0,
  points smallint,                       -- tenths, after hits
  overall_rank int,
  primary key (manager_id, gw)
);

create table transfers (
  id bigserial primary key,
  manager_id uuid references managers on delete cascade,
  gw smallint references gameweeks,
  golfer_out int references golfers,
  golfer_in int references golfers,
  price_out smallint, price_in smallint,
  made_at timestamptz default now()
);

create table leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('classic','h2h')),
  code char(6) unique not null,
  admin uuid references managers,
  start_gw smallint not null default 1
);

create table league_members (
  league_id uuid references leagues on delete cascade,
  manager_id uuid references managers on delete cascade,
  primary key (league_id, manager_id)
);

-- Row Level Security
alter table managers enable row level security;
alter table squad_players enable row level security;
alter table picks enable row level security;
alter table transfers enable row level security;
alter table leagues enable row level security;
alter table league_members enable row level security;

create policy "managers readable" on managers for select using (true);
create policy "own squad" on squad_players for select using (manager_id = auth.uid());
-- Other managers' picks become visible only after that gameweek's deadline (FPL rule).
create policy "picks after deadline" on picks for select using (
  manager_id = auth.uid() or exists (select 1 from gameweeks g where g.gw = picks.gw and g.deadline < now())
);
create policy "leagues readable" on leagues for select using (true);
create policy "members readable" on league_members for select using (true);
-- Squad changes, transfers, picks and joins go through server functions that check the
-- deadline, budget and transfer rules, so there are no direct insert/update policies for them.
