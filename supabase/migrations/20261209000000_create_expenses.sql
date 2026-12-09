begin;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  amount_krw integer not null check (amount_krw between 1 and 999999999),
  created_at timestamptz not null default now(),
  request_id uuid not null,
  unique (user_id, request_id)
);

create index expenses_user_created_at_idx
  on public.expenses (user_id, created_at desc);

alter table public.expenses enable row level security;

revoke all on table public.expenses from public, anon, authenticated;
grant select on table public.expenses to authenticated;

create policy "Read own expenses"
  on public.expenses for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and coalesce((select auth.jwt() ->> 'email'), '') <> ''
  );

commit;
