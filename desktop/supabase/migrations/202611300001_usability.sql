-- Additive upgrade: preserve accounts, operations, profiles, histories and seed markers.
begin;
alter table public.accounts drop constraint if exists arcwise_account_cover_id_check;
alter table public.accounts add constraint arcwise_account_cover_id_check check(cover_id in ('teal-blue','violet','sky','emerald','rose','graphite','sunshine','coral','leaf'));
alter table public.settings add column if not exists assistant_model text not null default 'deepseek-flash';
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.settings'::regclass and conname='arcwise_assistant_model_check') then
  alter table public.settings add constraint arcwise_assistant_model_check check(assistant_model in ('deepseek-flash','deepseek-v4-pro'));
 end if;
end $$;
alter table public.operations add column if not exists mood text;
alter table public.messages add column if not exists model_id text;
alter table public.ai_requests add column if not exists model_id text;
alter table public.instruments add column if not exists risk_facts jsonb;
do $$ declare t text; begin
 if not exists(select 1 from pg_constraint where conrelid='public.operations'::regclass and conname='arcwise_operation_mood_check') then
  alter table public.operations add constraint arcwise_operation_mood_check check(mood is null or mood in ('по плану','сомневаюсь','тревожно'));
 end if;
 foreach t in array array['messages','ai_requests'] loop
  if not exists(select 1 from pg_constraint where conrelid=format('public.%I',t)::regclass and conname='arcwise_message_model_check') then
   execute format('alter table public.%I add constraint arcwise_message_model_check check(model_id is null or model_id in (''deepseek-flash'',''deepseek-v4-pro''))',t);
  end if;
 end loop;
 if not exists(select 1 from pg_constraint where conrelid='public.messages'::regclass and conname='arcwise_local_model_check') then
  alter table public.messages add constraint arcwise_local_model_check check(status<>'local_demo' or model_id is null);
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.instruments'::regclass and conname='arcwise_risk_facts_object_check') then
  alter table public.instruments add constraint arcwise_risk_facts_object_check check(risk_facts is null or jsonb_typeof(risk_facts)='object');
 end if;
end $$;
-- Risk facts belong to the trusted instrument directory. No client write privileges are added.
grant select(risk_facts) on public.instruments to authenticated;

create or replace function public.sync_operation_note(p_operation_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare op public.operations; begin
 select * into strict op from public.operations where id=p_operation_id;
 if trim(op.note)='' and op.mood is null then delete from public.diary_entries where operation_id=op.id;
 else insert into public.diary_entries(user_id,operation_id,secid,body,tags,mood,created_at)
 values(op.user_id,op.id,op.secid,coalesce(nullif(trim(op.note),''),op.type||' · '||coalesce(op.secid,'Денежная операция')),array['заметка к сделке'],op.mood,op.occurred_at)
 on conflict(operation_id) do update set body=excluded.body,secid=excluded.secid,mood=excluded.mood,updated_at=now(); end if;
end $$;
revoke all on function public.sync_operation_note(uuid) from public,anon,authenticated;

create or replace function public.create_operation(p_operation jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account uuid:=(p_operation->>'account_id')::uuid; saved public.operations; begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 perform 1 from public.accounts where id=account and user_id=actor for update;
 if not found then raise exception 'Счёт недоступен' using errcode='42501'; end if;
 select * into saved from public.operations where user_id=actor and client_request_id=(p_operation->>'client_request_id')::uuid;
 if found then return to_jsonb(saved); end if;
 insert into public.operations(user_id,account_id,type,secid,occurred_at,quantity,price_rub,amount_rub,fee_rub,note,mood,client_request_id)
 values(actor,account,p_operation->>'type',p_operation->>'secid',(p_operation->>'occurred_at')::timestamptz,(p_operation->>'quantity')::bigint,(p_operation->>'price_rub')::numeric,(p_operation->>'amount_rub')::numeric,coalesce((p_operation->>'fee_rub')::numeric,0),coalesce(p_operation->>'note',''),nullif(p_operation->>'mood',''),(p_operation->>'client_request_id')::uuid)
 on conflict(user_id,client_request_id) do nothing returning * into saved;
 if saved.id is null then select * into strict saved from public.operations where user_id=actor and client_request_id=(p_operation->>'client_request_id')::uuid;return to_jsonb(saved);end if;
 perform public.validate_account_ledger(account);perform public.sync_operation_note(saved.id);return to_jsonb(saved);
end $$;
create or replace function public.update_operation(p_operation_id uuid,p_operation jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account uuid; saved public.operations; begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 select account_id into account from public.operations where id=p_operation_id and user_id=actor;
 if account is null then raise exception 'Операция недоступна' using errcode='42501'; end if;
 perform 1 from public.accounts where id=account and user_id=actor for update;
 if (p_operation->>'account_id')::uuid is distinct from account then raise exception 'Перенос операции между счетами не поддерживается';end if;
 update public.operations set type=p_operation->>'type',secid=p_operation->>'secid',occurred_at=(p_operation->>'occurred_at')::timestamptz,quantity=(p_operation->>'quantity')::bigint,price_rub=(p_operation->>'price_rub')::numeric,amount_rub=(p_operation->>'amount_rub')::numeric,fee_rub=coalesce((p_operation->>'fee_rub')::numeric,0),note=coalesce(p_operation->>'note',''),mood=case when p_operation?'mood' then nullif(p_operation->>'mood','') else mood end where id=p_operation_id and user_id=actor returning * into saved;
 if saved.id is null then raise exception 'Операция уже удалена';end if;
 perform public.validate_account_ledger(account);perform public.sync_operation_note(saved.id);return to_jsonb(saved);
end $$;
revoke all on function public.create_operation(jsonb),public.update_operation(uuid,jsonb) from public,anon;
grant execute on function public.create_operation(jsonb),public.update_operation(uuid,jsonb) to authenticated;

-- Bind a selected model atomically to a leased request; retries cannot silently change it.
create or replace function public.bind_ai_request_model(p_user_id uuid,p_request_id uuid,p_lease uuid,p_model text) returns void language plpgsql security definer set search_path='' as $$
declare r public.ai_requests; begin
 if p_model is null or p_model not in ('deepseek-flash','deepseek-v4-pro') then raise exception 'Неизвестная модель';end if;
 select * into r from public.ai_requests where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease and state='pending' for update;
 if not found then raise exception 'Запрос уже завершён или повторён';end if;
 if r.model_id is not null and r.model_id<>p_model then raise exception 'Идентификатор запроса уже связан с другой моделью';end if;
 update public.ai_requests set model_id=p_model where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease;
 update public.messages set model_id=p_model where user_id=p_user_id and client_request_id=p_request_id and role='user';
end $$;
create or replace function public.finish_ai_request(p_user_id uuid,p_request_id uuid,p_lease uuid,p_content text) returns void language plpgsql security definer set search_path='' as $$
declare r public.ai_requests; begin
 select * into r from public.ai_requests where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease and state='pending' for update;
 if not found then raise exception 'Запрос уже завершён или повторён';end if;
 insert into public.messages(user_id,conversation_id,role,content,client_request_id,created_at,model_id)
 values(p_user_id,r.conversation_id,'assistant',p_content,p_request_id,clock_timestamp(),r.model_id) on conflict(user_id,client_request_id,role) do nothing;
 update public.ai_requests set state='complete' where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease;
end $$;
revoke all on function public.bind_ai_request_model(uuid,uuid,uuid,text),public.finish_ai_request(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.bind_ai_request_model(uuid,uuid,uuid,text),public.finish_ai_request(uuid,uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
