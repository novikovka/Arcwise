-- Apply before 202611270002_seed.sql. All user writes derive identity from auth.uid().
begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check(length(display_name)<=80), nickname text not null default '' check(length(nickname)<=40),
 demo_seeded_at timestamptz, demo_plan text not null default 'base' check(demo_plan in ('base','plus')), created_at timestamptz not null default now()
);
create table public.accounts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 80), broker_label text not null check(length(trim(broker_label)) between 1 and 80),
 account_type text not null default 'broker' check(account_type in ('broker','iis')), is_demo boolean not null default false, created_at timestamptz not null default now(), unique(id,user_id)
);
create table public.instruments (
 secid text primary key, title text not null, asset_class text not null check(asset_class in ('stocks','bonds','funds')),
 engine text not null default 'stock', market text not null, board text not null, currency text not null default 'RUB',
 price_kind text not null check(price_kind in ('rub','percent')), face_value numeric check(face_value>0 and face_value::text not in ('NaN','Infinity','-Infinity'))
);
create table public.operations (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 account_id uuid not null, type text not null check(type in ('BUY','SELL','DEPOSIT','WITHDRAWAL','DIVIDEND','COUPON')),
 secid text references public.instruments(secid), occurred_at timestamptz not null,
 quantity bigint check(quantity between 1 and 9007199254740991), price_rub numeric check(price_rub>0 and price_rub::text not in ('NaN','Infinity','-Infinity')),
 amount_rub numeric check(amount_rub>0 and amount_rub::text not in ('NaN','Infinity','-Infinity')),
 fee_rub numeric not null default 0 check(fee_rub>=0 and fee_rub::text not in ('NaN','Infinity','-Infinity')),
 note text not null default '' check(length(note)<=4000), created_at timestamptz not null default now(), client_request_id uuid not null,
 check(type not in ('DEPOSIT','WITHDRAWAL') or fee_rub=0),
 unique(user_id,client_request_id), unique(id,user_id),
 foreign key(account_id,user_id) references public.accounts(id,user_id) on delete cascade,
 check((type in ('BUY','SELL') and secid is not null and quantity is not null and price_rub is not null and amount_rub is null)
 or (type in ('DEPOSIT','WITHDRAWAL') and secid is null and quantity is null and price_rub is null and amount_rub is not null)
 or (type in ('DIVIDEND','COUPON') and secid is not null and quantity is null and price_rub is null and amount_rub is not null))
);
create index operations_account_order on public.operations(account_id,occurred_at,created_at,id);
create table public.targets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 stocks numeric not null default 15, bonds numeric not null default 60, funds numeric not null default 20, cash numeric not null default 5,
 check(stocks between 0 and 100 and bonds between 0 and 100 and funds between 0 and 100 and cash between 0 and 100 and stocks+bonds+funds+cash=100)
);
create table public.risk_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade, answers jsonb not null default '[2,1,1,1]', score integer not null default 5 check(score between 0 and 8),
 horizon text not null default '10+ лет', drawdown text not null default 'до 15 %',
 check(jsonb_typeof(answers)='array' and jsonb_array_length(answers)=4 and answers <@ '[0,1,2]'::jsonb)
);
create table public.diary_entries (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, operation_id uuid,
 secid text references public.instruments(secid), body text not null check(length(trim(body)) between 1 and 6000), tags text[] not null default '{}',
 mood text check(mood in ('по плану','сомневаюсь','тревожно')), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(operation_id,user_id) references public.operations(id,user_id) on delete cascade,
 unique(operation_id)
);
create table public.conversations (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, title text not null check(length(title)<=90), created_at timestamptz not null default now(), unique(id,user_id)
);
create table public.messages (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, conversation_id uuid not null,
 role text not null check(role in ('user','assistant')), content text not null check(length(content)<=20000), status text not null default 'complete' check(status in ('complete','local_demo')),
 client_request_id uuid not null, created_at timestamptz not null default now(), unique(user_id,client_request_id,role),
 foreign key(conversation_id,user_id) references public.conversations(id,user_id) on delete cascade
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null, subject_key text not null, body text not null, route text not null, read_at timestamptz, created_at timestamptz not null default now(), unique(user_id,subject_key)
);
create table public.settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 theme text not null default 'light' check(theme in ('light','dark','system')),
 quote_refresh text not null default '60' check(quote_refresh in ('60','manual')),
 allow_diary_context boolean not null default true, mask_account_names boolean not null default true,
 notification_rules jsonb not null default '{"deviation":true,"drawdown":true,"payouts":true,"weekly":false}'
);
create table public.market_cache (secid text primary key references public.instruments(secid), quote jsonb not null, fetched_at timestamptz not null default now());
create table public.ai_usage (user_id uuid not null, utc_day date not null, count integer not null default 0 check(count>=0),primary key(user_id,utc_day));
create table public.ai_requests (
 user_id uuid not null references auth.users(id) on delete cascade, client_request_id uuid not null, conversation_id uuid not null,
 request_text text not null, state text not null default 'pending' check(state in ('pending','complete','failed')), claimed_at timestamptz not null default now(), lease uuid not null default gen_random_uuid(),
 primary key(user_id,client_request_id), foreign key(conversation_id,user_id) references public.conversations(id,user_id) on delete cascade
);
-- Revoke ambient privileges before granting the narrow client surface.
do $$ declare t text; begin
 foreach t in array array['profiles','accounts','operations','targets','risk_profiles','diary_entries','conversations','messages','notifications','settings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',t,case when t='profiles' then 'id' else 'user_id' end,case when t='profiles' then 'id' else 'user_id' end);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
grant insert(id,display_name,nickname,demo_plan), update(display_name,nickname,demo_plan) on public.profiles to authenticated;
grant insert,update on public.accounts to authenticated;
grant insert,update,delete on public.targets,public.risk_profiles,public.diary_entries,public.conversations,public.notifications,public.settings to authenticated;
-- Only local demo responses can be authored by the browser; real messages are server-owned.
drop policy own_rows on public.messages;
create policy own_messages_read on public.messages for select to authenticated using(user_id=(select auth.uid()));
create policy local_message_insert on public.messages for insert to authenticated with check(user_id=(select auth.uid()) and status='local_demo');
create policy local_message_update on public.messages for update to authenticated using(user_id=(select auth.uid()) and status='local_demo') with check(user_id=(select auth.uid()) and status='local_demo');
grant insert,update on public.messages to authenticated;
alter table public.instruments enable row level security;
alter table public.market_cache enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_requests enable row level security;
revoke all on public.instruments,public.market_cache,public.ai_usage,public.ai_requests from anon,authenticated;
grant select on public.instruments,public.market_cache to authenticated;
create policy instrument_read on public.instruments for select to authenticated using(true);
create policy market_read on public.market_cache for select to authenticated using(true);
-- Ensure the server client retains privileges regardless of Dashboard default grants.
grant all on public.profiles,public.accounts,public.instruments,public.operations,public.targets,public.risk_profiles,public.diary_entries,public.conversations,public.messages,public.notifications,public.settings,public.market_cache,public.ai_usage,public.ai_requests to service_role;
-- This internal replay is reachable only through owner-checked, account-locked RPCs.
create function public.validate_account_ledger(p_account_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare op record; cash numeric:=0; holdings jsonb:='{}'; qty numeric; basis numeric; begin
 for op in select * from public.operations where account_id=p_account_id order by occurred_at,created_at,id loop
  qty:=coalesce((holdings->op.secid->>'qty')::numeric,0); basis:=coalesce((holdings->op.secid->>'basis')::numeric,0);
  case op.type
   when 'DEPOSIT' then cash:=cash+op.amount_rub;
   when 'WITHDRAWAL' then cash:=cash-op.amount_rub;
   when 'DIVIDEND','COUPON' then cash:=cash+op.amount_rub-op.fee_rub;
   when 'BUY' then cash:=cash-op.quantity*op.price_rub-op.fee_rub; qty:=qty+op.quantity; basis:=basis+op.quantity*op.price_rub+op.fee_rub;
   when 'SELL' then
    if op.quantity>qty then raise exception 'Недостаточно бумаг к дате операции %',op.occurred_at using errcode='P0001'; end if;
    cash:=cash+op.quantity*op.price_rub-op.fee_rub; basis:=basis-(basis/qty)*op.quantity; qty:=qty-op.quantity;
    if qty=0 then basis:=0; end if;
  end case;
  if op.secid is not null then holdings:=jsonb_set(holdings,array[op.secid],jsonb_build_object('qty',qty,'basis',basis)); end if;
  if cash<0 then raise exception 'Недостаточно денег к дате операции %. Сначала пополните счёт.',op.occurred_at using errcode='P0001'; end if;
 end loop;
end $$;
revoke all on function public.validate_account_ledger(uuid) from public,anon,authenticated;
create function public.sync_operation_note(p_operation_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare op public.operations; begin
 select * into strict op from public.operations where id=p_operation_id;
 if trim(op.note)='' then delete from public.diary_entries where operation_id=op.id;
 else insert into public.diary_entries(user_id,operation_id,secid,body,tags,created_at) values(op.user_id,op.id,op.secid,op.note,array['заметка к сделке'],op.occurred_at)
 on conflict(operation_id) do update set body=excluded.body,secid=excluded.secid,updated_at=now(); end if;
end $$;
revoke all on function public.sync_operation_note(uuid) from public,anon,authenticated;
create function public.create_operation(p_operation jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account uuid:=(p_operation->>'account_id')::uuid; saved public.operations; begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 perform 1 from public.accounts where id=account and user_id=actor for update;
 if not found then raise exception 'Счёт недоступен' using errcode='42501'; end if;
 select * into saved from public.operations where user_id=actor and client_request_id=(p_operation->>'client_request_id')::uuid;
 if found then return to_jsonb(saved); end if;
 insert into public.operations(user_id,account_id,type,secid,occurred_at,quantity,price_rub,amount_rub,fee_rub,note,client_request_id)
 values(actor,account,p_operation->>'type',p_operation->>'secid',(p_operation->>'occurred_at')::timestamptz,(p_operation->>'quantity')::bigint,(p_operation->>'price_rub')::numeric,(p_operation->>'amount_rub')::numeric,coalesce((p_operation->>'fee_rub')::numeric,0),coalesce(p_operation->>'note',''),(p_operation->>'client_request_id')::uuid)
 on conflict(user_id,client_request_id) do nothing returning * into saved;
 if saved.id is null then select * into strict saved from public.operations where user_id=actor and client_request_id=(p_operation->>'client_request_id')::uuid;return to_jsonb(saved);end if;
 perform public.validate_account_ledger(account);perform public.sync_operation_note(saved.id);return to_jsonb(saved);
end $$;
create function public.update_operation(p_operation_id uuid,p_operation jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account uuid; saved public.operations; begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 select account_id into account from public.operations where id=p_operation_id and user_id=actor;
 if account is null then raise exception 'Операция недоступна' using errcode='42501'; end if;
 perform 1 from public.accounts where id=account and user_id=actor for update;
 if (p_operation->>'account_id')::uuid is distinct from account then raise exception 'Перенос операции между счетами не поддерживается';end if;
 update public.operations set type=p_operation->>'type',secid=p_operation->>'secid',occurred_at=(p_operation->>'occurred_at')::timestamptz,quantity=(p_operation->>'quantity')::bigint,price_rub=(p_operation->>'price_rub')::numeric,amount_rub=(p_operation->>'amount_rub')::numeric,fee_rub=coalesce((p_operation->>'fee_rub')::numeric,0),note=coalesce(p_operation->>'note','') where id=p_operation_id and user_id=actor returning * into saved;
 if saved.id is null then raise exception 'Операция уже удалена';end if;
 perform public.validate_account_ledger(account);perform public.sync_operation_note(saved.id);return to_jsonb(saved);
end $$;
create function public.delete_operation(p_operation_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); account uuid; begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 select account_id into account from public.operations where id=p_operation_id and user_id=actor;
 if account is null then raise exception 'Операция недоступна' using errcode='42501'; end if;
 perform 1 from public.accounts where id=account and user_id=actor for update;
 delete from public.operations where id=p_operation_id and user_id=actor;
 perform public.validate_account_ledger(account);
end $$;
create function public.delete_account(p_account_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Требуется вход' using errcode='42501'; end if;
 perform 1 from public.accounts where id=p_account_id and user_id=auth.uid() for update;
 if not found then raise exception 'Счёт недоступен' using errcode='42501'; end if;
 delete from public.accounts where id=p_account_id and user_id=auth.uid();
 -- Composite ON DELETE CASCADE removes only this account's operations and attached notes.
end $$;
revoke all on function public.create_operation(jsonb),public.update_operation(uuid,jsonb),public.delete_operation(uuid),public.delete_account(uuid) from public,anon;
grant execute on function public.create_operation(jsonb),public.update_operation(uuid,jsonb),public.delete_operation(uuid),public.delete_account(uuid) to authenticated;
-- Server-only atomic user AND global quotas, locked in a consistent global-then-user order.
create function public.consume_ai_quota(p_user_id uuid,p_user_limit integer default 20,p_global_limit integer default 200) returns void language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'UTC')::date; global_id uuid:='00000000-0000-0000-0000-000000000000'; used integer; begin
 if p_user_id is null or p_user_id=global_id or p_user_limit<1 or p_global_limit<1 then raise exception 'Неверные параметры квоты';end if;
 insert into public.ai_usage(user_id,utc_day) values(global_id,today) on conflict do nothing;
 select count into used from public.ai_usage where user_id=global_id and utc_day=today for update;
 if used>=p_global_limit then raise exception 'Дневной лимит приложения исчерпан' using errcode='P0001';end if;
 insert into public.ai_usage(user_id,utc_day) values(p_user_id,today) on conflict do nothing;
 select count into used from public.ai_usage where user_id=p_user_id and utc_day=today for update;
 if used>=p_user_limit then raise exception 'Ваш дневной лимит AI исчерпан' using errcode='P0001';end if;
 update public.ai_usage set count=count+1 where utc_day=today and user_id in (global_id,p_user_id);
end $$;
create function public.claim_ai_request(p_user_id uuid,p_request_id uuid,p_conversation_id uuid,p_text text,p_user_limit integer default 20,p_global_limit integer default 200) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.ai_requests;begin
 if length(trim(p_text)) not between 1 and 2000 then raise exception 'Запрос: от 1 до 2000 символов';end if;
 perform 1 from public.conversations where id=p_conversation_id and user_id=p_user_id;
 if not found then raise exception 'Диалог недоступен' using errcode='42501';end if;
 insert into public.ai_requests(user_id,client_request_id,conversation_id,request_text,state,claimed_at) values(p_user_id,p_request_id,p_conversation_id,p_text,'failed',now()) on conflict do nothing;
 select * into strict r from public.ai_requests where user_id=p_user_id and client_request_id=p_request_id for update;
 if r.request_text<>p_text or r.conversation_id<>p_conversation_id then raise exception 'Идентификатор запроса уже использован';end if;
 if r.state='complete' then return jsonb_build_object('state','complete');end if;
 if r.state='pending' and r.claimed_at>now()-interval '45 seconds' then return jsonb_build_object('state','busy');end if;
 perform public.consume_ai_quota(p_user_id,p_user_limit,p_global_limit);
 update public.ai_requests set state='pending',claimed_at=now(),lease=gen_random_uuid() where user_id=p_user_id and client_request_id=p_request_id returning * into r;
 insert into public.messages(user_id,conversation_id,role,content,client_request_id) values(p_user_id,p_conversation_id,'user',p_text,p_request_id) on conflict(user_id,client_request_id,role) do nothing;
 return jsonb_build_object('state','claimed','lease',r.lease);
end $$;
create function public.finish_ai_request(p_user_id uuid,p_request_id uuid,p_lease uuid,p_content text) returns void language plpgsql security definer set search_path='' as $$
declare r public.ai_requests;begin
 select * into r from public.ai_requests where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease and state='pending' for update;
 if not found then raise exception 'Запрос уже завершён или повторён';end if;
 insert into public.messages(user_id,conversation_id,role,content,client_request_id,created_at) values(p_user_id,r.conversation_id,'assistant',p_content,p_request_id,clock_timestamp()) on conflict(user_id,client_request_id,role) do nothing;
 update public.ai_requests set state='complete' where user_id=p_user_id and client_request_id=p_request_id and lease=p_lease;
end $$;
revoke all on function public.consume_ai_quota(uuid,integer,integer),public.claim_ai_request(uuid,uuid,uuid,text,integer,integer),public.finish_ai_request(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.consume_ai_quota(uuid,integer,integer),public.claim_ai_request(uuid,uuid,uuid,text,integer,integer),public.finish_ai_request(uuid,uuid,uuid,text) to service_role;
commit;
