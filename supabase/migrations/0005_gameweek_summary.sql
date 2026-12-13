-- Totals the scoring job fills in after each gameweek, so pages don't add up every manager.
alter table gameweeks add column avg_points smallint, add column top_points smallint, add column managers_count int;
alter table manager_gameweeks add column gw_rank int;
revoke execute on function is_admin() from public, anon;
