begin;

alter table public.expenses add column if not exists spent_on date;

update public.expenses
set spent_on = (created_at at time zone 'Asia/Seoul')::date
where spent_on is null;

alter table public.expenses
  alter column spent_on set default ((now() at time zone 'Asia/Seoul')::date),
  alter column spent_on set not null;

create index if not exists expenses_user_spent_on_idx on public.expenses (user_id, spent_on);

grant update (title, spent_on) on public.expenses to authenticated;
grant delete on public.expenses to authenticated;

drop policy if exists "Update own expenses" on public.expenses;
create policy "Update own expenses"
  on public.expenses for update to authenticated
  using (
    (select auth.uid()) = user_id
    and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and coalesce((select auth.jwt() ->> 'email'), '') <> ''
  );

drop policy if exists "Delete own expenses" on public.expenses;
create policy "Delete own expenses"
  on public.expenses for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and coalesce((select auth.jwt() ->> 'email'), '') <> ''
  );

create or replace function public.delete_selected_expenses(expense_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.expenses
  where user_id = (select auth.uid()) and id = any(expense_ids);
$$;

revoke all on function public.delete_selected_expenses(uuid[]) from public, anon;
grant execute on function public.delete_selected_expenses(uuid[]) to authenticated;

commit;
