-- Read-only diagnostics for an existing project. This file does not change data.
select table_name, column_name, data_type
from information_schema.columns
where table_schema='public' and table_name in ('profiles','accounts','operations','private_assets','asset_operations','targets','settings')
order by table_name,ordinal_position;

select c.relname as table_name,c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('profiles','accounts','operations','targets','risk_profiles','diary_entries','conversations','messages','notifications','settings','private_assets','asset_operations','reference_cache')
order by c.relname;

select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname='public' order by tablename,policyname;

select p.proname,p.prosecdef as security_definer,p.proconfig as function_settings
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('bootstrap_demo_user','create_operation','update_operation','delete_operation','delete_account','arcwise_create_profile','save_private_asset','delete_private_asset','save_asset_operation','delete_asset_operation','validate_asset_ledger','save_goal_preferences','guard_visible_targets')
order by p.proname;

select trigger_name,event_manipulation,action_statement
from information_schema.triggers where event_object_schema='auth' and event_object_table='users';

-- The new client views must use security_invoker so underlying owner RLS applies.
select relname,reloptions from pg_class where relnamespace='public'::regnamespace and relname in ('accounts_client','private_assets_client','asset_operations_client');
