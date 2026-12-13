-- Inside a SECURITY DEFINER function current_user is the owner, so check the caller's token instead.
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
      or (nullif(current_setting('request.jwt.claims', true), '') is null and session_user = 'postgres')
      or exists (select 1 from admins where user_id = auth.uid())
$$;
revoke execute on function is_admin() from public, anon;
