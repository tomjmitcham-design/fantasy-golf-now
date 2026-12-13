-- Game actions. Players never write tables directly: every change goes through one of
-- these functions, which enforce the deadline, budget and transfer rules on the server.

create table settings (key text primary key, value jsonb not null);
insert into settings values
  ('budget', '1000'), ('squad_size', '15'), ('starters', '9'), ('max_banked', '5'), ('hit_cost', '50'),
  ('chip_split_gw', '17');

create table admins (user_id uuid primary key references auth.users on delete cascade);

create table chips_used (
  manager_id uuid references managers on delete cascade,
  gw smallint references gameweeks,
  chip text not null check (chip in ('wildcard','mulligan','stacked_field','captain_fantastic')),
  primary key (manager_id, gw)
);

create table mulligan_backup (
  manager_id uuid references managers on delete cascade,
  gw smallint,
  golfer_id int references golfers,
  bought smallint not null,
  bank smallint not null,
  primary key (manager_id, golfer_id)
);

alter table chips_used enable row level security;
create policy "own chips" on chips_used for select using (manager_id = auth.uid());
alter table manager_gameweeks enable row level security;
create policy "gameweeks readable" on manager_gameweeks for select using (true);
alter table golfers enable row level security;
create policy "golfers readable" on golfers for select using (true);
alter table gameweeks enable row level security;
create policy "gameweeks readable" on gameweeks for select using (true);
alter table field_entries enable row level security;
create policy "field readable" on field_entries for select using (true);
alter table golfer_results enable row level security;
create policy "results readable" on golfer_results for select using (true);
alter table hole_scores enable row level security;
create policy "holes readable" on hole_scores for select using (true);
alter table settings enable row level security;
create policy "settings readable" on settings for select using (true);
alter table admins enable row level security;
alter table mulligan_backup enable row level security;
create policy "own transfers" on transfers for select using (manager_id = auth.uid());

create or replace function setting(k text) returns int language sql stable set search_path = public as
$$ select (value #>> '{}')::int from settings where key = k $$;

-- The gameweek whose deadline is next. Null once the season's last deadline has passed.
create or replace function current_gw() returns smallint language sql stable set search_path = public as
$$ select min(gw) from gameweeks where deadline > now() $$;

create or replace function sell_price(bought int, current int) returns int language sql immutable set search_path = public as
$$ select case when current <= bought then current else bought + (current - bought) / 2 end $$;

create or replace function me() returns uuid language plpgsql stable set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  return auth.uid();
end $$;

-- Write the lineup for the next gameweek (slots 1-9 start, 10-15 bench in order).
create or replace function write_picks(m uuid, gw smallint, ids int[], cap int, vice int) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from picks p where p.manager_id = m and p.gw = write_picks.gw;
  insert into picks (manager_id, gw, slot, golfer_id, is_captain, is_vice)
  select m, write_picks.gw, i, ids[i], ids[i] = cap, ids[i] = vice from generate_subscripts(ids, 1) i;
end $$;

create or replace function create_manager(p_name text, p_team text, p_ids int[], p_country text default null, p_club text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); cost int; g smallint := current_gw();
begin
  if exists (select 1 from managers where id = uid) then raise exception 'You already have a team.'; end if;
  if g is null then raise exception 'The season is over.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_team), '') = '' then raise exception 'Please enter your name and a team name.'; end if;
  if cardinality(p_ids) <> setting('squad_size') or (select count(distinct x) from unnest(p_ids) x) <> setting('squad_size') then
    raise exception 'Pick exactly 15 different golfers.'; end if;
  select sum(price), count(*) into cost from golfers where id = any(p_ids);
  if (select count(*) from golfers where id = any(p_ids)) <> setting('squad_size') then raise exception 'Unknown golfer.'; end if;
  if cost > setting('budget') then raise exception 'Over budget by £%m.', round((cost - setting('budget')) / 10.0, 1); end if;
  insert into managers (id, name, team_name, country, fav_club, bank) values (uid, trim(p_name), trim(p_team), p_country, p_club, setting('budget') - cost);
  insert into squad_players select uid, id, price from golfers where id = any(p_ids);
  perform write_picks(uid, g, p_ids, p_ids[1], p_ids[2]);
end $$;

create or replace function save_lineup(p_ids int[], p_captain int, p_vice int)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); g smallint := current_gw(); st int := setting('starters');
begin
  if g is null then raise exception 'The season is over.'; end if;
  if (select array_agg(x order by x) from unnest(p_ids) x) <> (select array_agg(golfer_id order by golfer_id) from squad_players where manager_id = uid) then
    raise exception 'Your lineup must be exactly your 15 golfers.'; end if;
  if not (p_captain = any(p_ids[1:st]) and p_vice = any(p_ids[1:st])) then raise exception 'Captain and vice-captain must be in your starting 9.'; end if;
  if p_captain = p_vice then raise exception 'Captain and vice-captain must be different golfers.'; end if;
  perform write_picks(uid, g, p_ids, p_captain, p_vice);
end $$;

create or replace function make_transfers(p_out int[], p_in int[])
returns int language plpgsql security definer set search_path = public as $$
declare
  uid uuid := me(); g smallint := current_gw(); n int := cardinality(p_out); mg manager_gameweeks;
  m managers; chip text; unlimited bool; v_bank int; free int; v_hits int; ids int[]; cap int; vic int; i int;
begin
  if g is null then raise exception 'The season is over.'; end if;
  if n is null or n = 0 or n <> cardinality(p_in) then raise exception 'Sell and buy the same number of golfers.'; end if;
  if (select count(*) from squad_players where manager_id = uid and golfer_id = any(p_out)) <> n then raise exception 'You can only sell golfers you own.'; end if;
  if exists (select 1 from squad_players where manager_id = uid and golfer_id = any(p_in) and not golfer_id = any(p_out)) then raise exception 'That golfer is already in your squad.'; end if;
  if (select count(distinct x) from unnest(p_in) x) <> n or (select count(*) from golfers where id = any(p_in)) <> n then raise exception 'Each golfer can only be bought once.'; end if;
  select * into m from managers where id = uid for update;
  select c.chip into chip from chips_used c where c.manager_id = uid and c.gw = g;
  -- Before a manager's first deadline, transfers are unlimited (FPL: anyone joining late gets the same).
  unlimited := chip in ('wildcard','mulligan') or not exists (select 1 from picks x where x.manager_id = uid and x.gw < g);
  select m.bank + sum(sell_price(s.bought, gl.price)) into v_bank from squad_players s join golfers gl on gl.id = s.golfer_id where s.manager_id = uid and s.golfer_id = any(p_out);
  v_bank := v_bank - (select sum(price) from golfers where id = any(p_in));
  if v_bank < 0 then raise exception 'Not enough money: £%m short.', round(-v_bank / 10.0, 1); end if;
  insert into manager_gameweeks (manager_id, gw) values (uid, g) on conflict do nothing;
  select * into mg from manager_gameweeks x where x.manager_id = uid and x.gw = g;
  free := greatest(0, m.free_transfers - mg.transfers);
  v_hits := case when unlimited then 0 else greatest(0, n - free) * setting('hit_cost') end;
  update manager_gameweeks x set transfers = x.transfers + case when unlimited then 0 else n end, hits = x.hits + v_hits where x.manager_id = uid and x.gw = g;
  insert into transfers (manager_id, gw, golfer_out, golfer_in, price_out, price_in)
    select uid, g, p_out[k], p_in[k], (select price from golfers where id = p_out[k]), (select price from golfers where id = p_in[k]) from generate_subscripts(p_out, 1) k;
  delete from squad_players where manager_id = uid and golfer_id = any(p_out);
  insert into squad_players select uid, id, price from golfers where id = any(p_in);
  update managers set bank = v_bank where id = uid;
  -- The incoming golfers take the outgoing golfers' places in the lineup.
  select array_agg(p.golfer_id order by p.slot), max(p.golfer_id) filter (where p.is_captain), max(p.golfer_id) filter (where p.is_vice)
    into ids, cap, vic from picks p where p.manager_id = uid and p.gw = (select max(x.gw) from picks x where x.manager_id = uid);
  for i in 1..cardinality(ids) loop
    if ids[i] = any(p_out) then ids[i] := p_in[array_position(p_out, ids[i])]; end if;
  end loop;
  if cap = any(p_out) then cap := p_in[array_position(p_out, cap)]; end if;
  if vic = any(p_out) then vic := p_in[array_position(p_out, vic)]; end if;
  perform write_picks(uid, g, ids, cap, vic);
  return v_hits;
end $$;

create or replace function play_chip(p_chip text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); g smallint := current_gw(); half_split int := setting('chip_split_gw');
begin
  if g is null then raise exception 'The season is over.'; end if;
  if g = 1 and p_chip in ('wildcard','mulligan') then raise exception 'Transfers are already unlimited before Gameweek 1.'; end if;
  if exists (select 1 from chips_used where manager_id = uid and gw = g) then raise exception 'Only one chip per gameweek.'; end if;
  if exists (select 1 from chips_used where manager_id = uid and chip = p_chip and (gw <= half_split) = (g <= half_split)) then
    raise exception 'You have already used that chip in this half of the season.'; end if;
  insert into chips_used values (uid, g, p_chip);
  if p_chip in ('wildcard','mulligan') then
    update manager_gameweeks set hits = 0, transfers = 0 where manager_id = uid and gw = g; -- refunds this week's hits, as FPL
  end if;
  if p_chip = 'mulligan' then
    delete from mulligan_backup where manager_id = uid;
    insert into mulligan_backup select s.manager_id, g, s.golfer_id, s.bought, m.bank from squad_players s join managers m on m.id = s.manager_id where s.manager_id = uid;
  end if;
end $$;

create or replace function cancel_chip() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); g smallint := current_gw(); c text;
begin
  select chip into c from chips_used where manager_id = uid and gw = g;
  if c is null then return; end if;
  if c in ('wildcard','mulligan') and exists (select 1 from transfers where manager_id = uid and gw = g) then
    raise exception 'You have made transfers with this chip active, so it can no longer be cancelled.'; end if;
  delete from chips_used where manager_id = uid and gw = g;
  delete from mulligan_backup where manager_id = uid;
end $$;

create or replace function create_league(p_name text, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); c text; lid uuid;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Give your league a name.'; end if;
  if not exists (select 1 from managers where id = uid) then raise exception 'Pick your squad first.'; end if;
  loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from leagues where code = c);
  end loop;
  insert into leagues (name, kind, code, admin, start_gw) values (trim(p_name), p_kind, c, uid, coalesce(current_gw(), 1)) returning id into lid;
  insert into league_members values (lid, uid);
  return c;
end $$;

create or replace function join_league(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := me(); lid uuid;
begin
  if not exists (select 1 from managers where id = uid) then raise exception 'Pick your squad first.'; end if;
  select id into lid from leagues where code = upper(trim(p_code));
  if lid is null then raise exception 'No league has that code.'; end if;
  insert into league_members values (lid, uid) on conflict do nothing;
  return lid;
end $$;

create or replace function leave_league(p_league uuid) returns void
language sql security definer set search_path = public as
$$ delete from league_members where league_id = p_league and manager_id = auth.uid() $$;

-- Lock down: only signed-in users may call the game actions.
revoke all on function create_manager, save_lineup, make_transfers, play_chip, cancel_chip, create_league, join_league, leave_league from public, anon;
grant execute on function create_manager, save_lineup, make_transfers, play_chip, cancel_chip, create_league, join_league, leave_league to authenticated;
revoke all on function write_picks from public, anon, authenticated;
