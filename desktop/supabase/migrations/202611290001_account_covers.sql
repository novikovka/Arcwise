-- Additive migration for an existing Arcwise schema. No tables or rows are deleted.
begin;
do $$ begin
 if to_regclass('public.accounts') is null then
  raise exception 'Arcwise accounts table is missing. Apply the two initial migrations only to a new empty project first.';
 end if;
end $$;
alter table public.accounts add column if not exists cover_id text default 'teal-blue';
-- Legacy rows receive one stable default; non-null choices are never overwritten.
update public.accounts set cover_id='teal-blue' where cover_id is null;
alter table public.accounts alter column cover_id set default 'teal-blue';
alter table public.accounts alter column cover_id set not null;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.accounts'::regclass and conname='arcwise_account_cover_id_check') then
  alter table public.accounts add constraint arcwise_account_cover_id_check check(cover_id in ('teal-blue','violet','sky','emerald','rose','graphite'));
 end if;
end $$;
-- Existing table grants normally cover the new column; this also supports column-based grants.
grant select(cover_id),insert(cover_id),update(cover_id) on public.accounts to authenticated;
notify pgrst,'reload schema';
commit;
