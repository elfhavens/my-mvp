begin;

grant insert (user_id, amount_krw, request_id)
  on public.expenses to authenticated;

create policy "Insert own expenses"
  on public.expenses for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and coalesce((select auth.jwt() ->> 'email'), '') <> ''
  );

commit;
