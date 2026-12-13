-- Runs the scoring job's 'auto' action every 10 minutes. It does nothing until a deadline has passed.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists private_settings (key text primary key, value text not null);
alter table private_settings enable row level security;  -- no policies: only the service role reads it
revoke all on private_settings from anon, authenticated;
insert into private_settings (key, value) values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

select cron.schedule('score-gameweek-auto', '*/10 * * * *', $job$
  select net.http_post(
    url := 'https://hicpqlggnrfohukbxbhb.supabase.co/functions/v1/score-gameweek',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select value from public.private_settings where key = 'cron_secret')),
    body := '{"action":"auto"}'::jsonb,
    timeout_milliseconds := 120000)
$job$);
