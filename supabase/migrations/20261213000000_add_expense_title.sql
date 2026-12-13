begin;

alter table public.expenses
  add column title text
  check (title is null or char_length(btrim(title)) between 1 and 80);

grant insert (title) on public.expenses to authenticated;

commit;
