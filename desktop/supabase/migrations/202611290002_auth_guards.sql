-- Preserve all existing users, profiles, operations, seed markers and custom policies.
begin;
create or replace function public.arcwise_create_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name,nickname)
 values(new.id,left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Инвестор'),80),left(coalesce(nullif(trim(new.raw_user_meta_data->>'nickname'),''),'investor'),40))
 on conflict(id) do nothing;
 return new;
end $$;
revoke all on function public.arcwise_create_profile() from public,anon,authenticated;
do $$ begin
 if not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='arcwise_auth_profile_created' and not tgisinternal) then
  create trigger arcwise_auth_profile_created after insert on auth.users for each row execute function public.arcwise_create_profile();
 end if;
end $$;
-- Restrictive owner checks also constrain any additional permissive policies already present.
do $$ declare t text; owner_column text; begin
 foreach t in array array['profiles','accounts','operations','targets','risk_profiles','diary_entries','conversations','messages','notifications','settings'] loop
  owner_column:=case when t='profiles' then 'id' else 'user_id' end;
  execute format('alter table public.%I enable row level security',t);
  if not exists(select 1 from pg_policy where polrelid=format('public.%I',t)::regclass and polname='arcwise_owner_guard') then
   execute format('create policy arcwise_owner_guard on public.%I as restrictive for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',t,owner_column,owner_column);
  end if;
 end loop;
end $$;
-- Protect the permanent marker even if an old project had a broad table grant.
revoke insert,update,delete on public.profiles from authenticated,anon;
revoke insert(demo_seeded_at),update(demo_seeded_at) on public.profiles from authenticated;
grant insert(id,display_name,nickname,demo_plan),update(display_name,nickname,demo_plan) on public.profiles to authenticated;
notify pgrst,'reload schema';
commit;
