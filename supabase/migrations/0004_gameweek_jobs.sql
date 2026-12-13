-- Jobs run by the scoring function (or an admin): lock a gameweek at its deadline and
-- close it once the scores are final.

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select current_user in ('postgres', 'service_role') or exists (select 1 from admins where user_id = auth.uid()) $$;

-- At the deadline: anyone who didn't touch their team keeps last week's lineup (FPL rule).
create or replace function lock_gameweek(p_gw smallint) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'Admins only.'; end if;
  insert into picks (manager_id, gw, slot, golfer_id, is_captain, is_vice)
  select p.manager_id, p_gw, p.slot, p.golfer_id, p.is_captain, p.is_vice
  from picks p
  where p.gw = (select max(x.gw) from picks x where x.manager_id = p.manager_id and x.gw < p_gw)
    and not exists (select 1 from picks y where y.manager_id = p.manager_id and y.gw = p_gw);
  get diagnostics n = row_count;
  insert into manager_gameweeks (manager_id, gw, chip)
  select distinct p.manager_id, p_gw, c.chip from picks p left join chips_used c on c.manager_id = p.manager_id and c.gw = p_gw
  where p.gw = p_gw
  on conflict (manager_id, gw) do update set chip = excluded.chip;
  update gameweeks set state = 'live' where gw = p_gw;
  return n / 15;
end $$;

-- After the event: roll free transfers on, undo Mulligans, mark the week final.
create or replace function finalize_gameweek(p_gw smallint) returns void
language plpgsql security definer set search_path = public as $$
declare mx int := setting('max_banked');
begin
  if not is_admin() then raise exception 'Admins only.'; end if;
  update managers m set free_transfers = case
      when not exists (select 1 from picks p where p.manager_id = m.id and p.gw < p_gw) then 1  -- first gameweek played
      when mg.chip in ('wildcard', 'mulligan') then least(mx, m.free_transfers + 1)
      else least(mx, greatest(0, m.free_transfers - mg.transfers) + 1) end
  from manager_gameweeks mg where mg.manager_id = m.id and mg.gw = p_gw;
  -- Mulligan: put the squad back as it was before the chip.
  delete from squad_players s using mulligan_backup b where s.manager_id = b.manager_id and b.gw = p_gw;
  insert into squad_players select manager_id, golfer_id, bought from mulligan_backup where gw = p_gw;
  update managers m set bank = b.bank from (select distinct manager_id, bank from mulligan_backup where gw = p_gw) b where m.id = b.manager_id;
  insert into picks (manager_id, gw, slot, golfer_id, is_captain, is_vice)
  select p.manager_id, p_gw + 1, p.slot, p.golfer_id, p.is_captain, p.is_vice
  from picks p join (select distinct manager_id from mulligan_backup where gw = p_gw) b on b.manager_id = p.manager_id
  where p.gw = (select max(x.gw) from picks x where x.manager_id = p.manager_id and x.gw < p_gw)
  on conflict do nothing;
  delete from mulligan_backup where gw = p_gw;
  update gameweeks set state = 'final' where gw = p_gw;
end $$;

-- Manual correction screen: an admin fixes one hole; the scoring function then re-scores the week.
create or replace function correct_hole(p_gw smallint, p_golfer int, p_round smallint, p_hole smallint, p_par smallint, p_strokes smallint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only.'; end if;
  insert into hole_scores (gw, golfer_id, round, hole, par, strokes, source) values (p_gw, p_golfer, p_round, p_hole, p_par, p_strokes, 'manual')
  on conflict (gw, golfer_id, round, hole) do update set par = excluded.par, strokes = excluded.strokes, source = 'manual', updated_at = now();
end $$;

revoke all on function lock_gameweek, finalize_gameweek, correct_hole from public, anon;
grant execute on function lock_gameweek, finalize_gameweek, correct_hole to authenticated;
