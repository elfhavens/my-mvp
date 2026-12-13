begin;

alter table public.expenses enable row level security;

create schema if not exists expense_security;

create or replace function expense_security.has_verified_email()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = (select auth.uid())
      and email <> ''
      and email_confirmed_at is not null
      and is_anonymous is false
  );
$$;

revoke all on function expense_security.has_verified_email() from public, anon;
grant execute on function expense_security.has_verified_email() to authenticated;

drop policy if exists "Require verified owner" on public.expenses;
create policy "Require verified owner"
  on public.expenses as restrictive for all to authenticated
  using (user_id = (select auth.uid()) and (select expense_security.has_verified_email()))
  with check (user_id = (select auth.uid()) and (select expense_security.has_verified_email()));

commit;
