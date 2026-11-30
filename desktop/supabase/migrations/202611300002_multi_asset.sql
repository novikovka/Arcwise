-- Additive upgrade. Existing accounts, seed markers and transaction histories are retained.
begin;
alter table public.accounts drop constraint accounts_account_type_check;
alter table public.accounts add constraint accounts_account_type_check check(account_type in ('broker','iis','smart','currency','metal','pds'));
alter table public.accounts add column currency text not null default 'RUB', add column metal_code text,
 add column valuation_price_rub numeric, add column valuation_as_of date, add column valuation_source text not null default '';
alter table public.accounts add constraint account_unit_check check(currency in ('RUB','USD','EUR','CNY','GBP','CHF','JPY','HKD','AED','KZT','INR','TRY','BYN','AMD','UZS','KRW','SGD','CAD','AUD') and
 ((account_type='metal' and metal_code in ('XAU','XAG','XPT','XPD') and metal_code is not null) or (account_type<>'metal' and metal_code is null)) and (account_type='currency' or currency='RUB'));
alter table public.accounts add constraint account_valuation_check check(valuation_price_rub is null or (account_type in ('currency','metal') and valuation_price_rub between 0 and 1000000000000000 and valuation_as_of is not null and length(trim(valuation_source)) between 1 and 300));
alter table public.accounts add check(valuation_as_of is null or isfinite(valuation_as_of));
alter table public.targets drop constraint targets_check;
alter table public.targets add column currency numeric not null default 0,add column metals numeric not null default 0,add column pds numeric not null default 0,add column dfa numeric not null default 0;
alter table public.targets add constraint targets_check check(stocks between 0 and 100 and bonds between 0 and 100 and funds between 0 and 100 and cash between 0 and 100 and currency between 0 and 100 and metals between 0 and 100 and pds between 0 and 100 and dfa between 0 and 100 and stocks+bonds+funds+cash+currency+metals+pds+dfa=100);
create table public.private_assets (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,account_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 120),identifier text not null default '' check(length(identifier)<=120),issuer_name text not null check(length(trim(issuer_name)) between 1 and 160),maturity_date date,
 valuation_price_rub numeric check(valuation_price_rub between 0 and 1000000000000000),valuation_as_of date check(isfinite(valuation_as_of)),valuation_source text not null default '' check(length(valuation_source)<=300),created_at timestamptz not null default now(),
 unique(id,user_id,account_id),foreign key(account_id,user_id) references public.accounts(id,user_id) on delete cascade,
 check(valuation_price_rub is null or (valuation_as_of is not null and length(trim(valuation_source))>0))
);
create table public.asset_operations (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,account_id uuid not null,private_asset_id uuid,
 type text not null check(type in ('DEPOSIT','WITHDRAWAL','BUY','SELL','INCOME','REDEMPTION','INITIAL_BALANCE','COFINANCING','PENSION_TRANSFER','INVESTMENT_RESULT')),
 occurred_at timestamptz not null check(isfinite(occurred_at)),created_at timestamptz not null default now(),client_request_id uuid not null,
 quantity numeric check(quantity>0 and quantity<=1000000000000 and quantity=round(quantity,8)),price_rub numeric check(price_rub>0 and price_rub<=1000000000000000),amount_rub numeric check(amount_rub<>0 and abs(amount_rub)<=1000000000000000),fee_rub numeric not null default 0 check(fee_rub between 0 and 1000000000000000),
 note text not null default '' check(length(note)<=4000),mood text check(mood in ('по плану','сомневаюсь','тревожно')),
 unique(user_id,client_request_id),unique(id,user_id),foreign key(account_id,user_id) references public.accounts(id,user_id) on delete cascade,
 foreign key(private_asset_id,user_id,account_id) references public.private_assets(id,user_id,account_id)
);
create index asset_operations_order on public.asset_operations(account_id,occurred_at,created_at,id);
alter table public.diary_entries add column asset_operation_id uuid unique,
 add foreign key(asset_operation_id,user_id) references public.asset_operations(id,user_id) on delete cascade,
 add check(operation_id is null or asset_operation_id is null);
create table public.reference_cache(code text primary key check(code ~ '^[A-Z]{3}$'),quote jsonb not null,fetched_at timestamptz not null default now());
alter table public.private_assets enable row level security;alter table public.asset_operations enable row level security;alter table public.reference_cache enable row level security;
revoke all on public.private_assets,public.asset_operations,public.reference_cache from anon,authenticated;
grant select on public.private_assets,public.asset_operations,public.reference_cache to authenticated;
grant all on public.private_assets,public.asset_operations,public.reference_cache to service_role;
create policy own_read on public.private_assets for select to authenticated using(user_id=(select auth.uid()));
create policy own_read on public.asset_operations for select to authenticated using(user_id=(select auth.uid()));
create policy reference_read on public.reference_cache for select to authenticated using(true);
-- Decimal strings at the HTTP boundary preserve fractional native quantities and prices.
create view public.accounts_client with(security_invoker=true) as select id,user_id,name,broker_label,account_type,is_demo,created_at,cover_id,currency,metal_code,valuation_price_rub::text,valuation_as_of,valuation_source from public.accounts;
create view public.private_assets_client with(security_invoker=true) as select id,user_id,account_id,title,identifier,issuer_name,maturity_date,valuation_price_rub::text,valuation_as_of,valuation_source,created_at from public.private_assets;
create view public.asset_operations_client with(security_invoker=true) as select id,user_id,account_id,private_asset_id,type,occurred_at,created_at,client_request_id,quantity::text,price_rub::text,amount_rub::text,fee_rub::text,note,mood from public.asset_operations;
revoke all on public.accounts_client,public.private_assets_client,public.asset_operations_client from anon,authenticated;
grant select on public.accounts_client,public.private_assets_client,public.asset_operations_client to authenticated,service_role;
create function public.guard_account_units() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if (new.account_type,new.currency,new.metal_code) is distinct from (old.account_type,old.currency,old.metal_code) and (exists(select 1 from public.operations where account_id=old.id) or exists(select 1 from public.asset_operations where account_id=old.id) or exists(select 1 from public.private_assets where account_id=old.id)) then raise exception 'Тип счёта, валюту и металл с историей менять нельзя';end if;return new;
end $$;
create trigger account_units before update on public.accounts for each row execute function public.guard_account_units();
create function public.guard_security_account() returns trigger language plpgsql security definer set search_path='' as $$ begin
 perform 1 from public.accounts where id=new.account_id and user_id=new.user_id and account_type in ('broker','iis') for update;
 if not found then raise exception 'Операции с биржевыми бумагами доступны только на брокерском счёте и ИИС';end if;return new;
end $$;
create trigger security_account before insert or update on public.operations for each row execute function public.guard_security_account();
-- Replay every subsequent operation while holding the parent account row lock.
create function public.validate_asset_ledger(p_account_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a public.accounts;o public.asset_operations;cash numeric:=0;positions jsonb:='{}';k text;q numeric;initials integer:=0;begin
 select * into strict a from public.accounts where id=p_account_id for update;
 for o in select * from public.asset_operations where account_id=p_account_id order by occurred_at,created_at,id loop
 if a.account_type='pds' then
  if o.type not in ('DEPOSIT','WITHDRAWAL','INITIAL_BALANCE','COFINANCING','PENSION_TRANSFER','INVESTMENT_RESULT') or o.amount_rub is null or (o.type<>'INVESTMENT_RESULT' and o.amount_rub<=0) or o.quantity is not null or o.price_rub is not null or o.private_asset_id is not null or o.fee_rub<>0 then raise exception 'Некорректная операция ПДС';end if;
  if o.type='INITIAL_BALANCE' then initials:=initials+1;if initials>1 then raise exception 'Начальный остаток ПДС уже задан';end if;end if;
  cash:=cash+case when o.type='WITHDRAWAL' then -o.amount_rub else o.amount_rub end;
 elsif a.account_type='smart' and o.type in ('DEPOSIT','WITHDRAWAL','INCOME') then
  if o.amount_rub is null or o.amount_rub<=0 or o.quantity is not null or o.price_rub is not null or (o.type='INCOME' and o.private_asset_id is null) or (o.type<>'INCOME' and (o.private_asset_id is not null or o.fee_rub<>0)) then raise exception 'Некорректная денежная операция смарт-счёта';end if;
  cash:=cash+case when o.type='WITHDRAWAL' then -o.amount_rub else o.amount_rub-o.fee_rub end;
 else
  if (a.account_type='smart' and (o.type not in ('BUY','SELL','REDEMPTION') or o.private_asset_id is null)) or (a.account_type='currency' and (o.type not in ('BUY','SELL','DEPOSIT','WITHDRAWAL','INCOME') or o.private_asset_id is not null)) or (a.account_type='metal' and (o.type not in ('BUY','SELL','DEPOSIT','WITHDRAWAL') or o.private_asset_id is not null)) or a.account_type in ('broker','iis') then raise exception 'Тип операции недоступен на счёте';end if;
  if o.quantity is null or (o.type in ('BUY','SELL') and o.price_rub is null) or (o.type='REDEMPTION' and (o.amount_rub is null or o.amount_rub<=0 or o.price_rub is not null)) or (o.type<>'REDEMPTION' and o.amount_rub is not null) or (o.type not in ('BUY','SELL','REDEMPTION') and o.fee_rub<>0) then raise exception 'Некорректные количество, цена, сумма или комиссия';end if;
  k:=coalesce(o.private_asset_id,a.id)::text;q:=coalesce((positions->>k)::numeric,0);
  if o.type in ('SELL','WITHDRAWAL','REDEMPTION') then q:=q-o.quantity;else q:=q+o.quantity;end if;
  if q<0 then raise exception 'Недостаточно единиц актива к дате операции; проверьте последующие операции';end if;
  positions:=jsonb_set(positions,array[k],to_jsonb(q));
  if a.account_type='smart' then cash:=cash+case when o.type='BUY' then -o.quantity*o.price_rub-o.fee_rub when o.type='SELL' then o.quantity*o.price_rub-o.fee_rub else o.amount_rub-o.fee_rub end;end if;
 end if;
 if cash<0 then raise exception 'Недостаточно денег к дате операции; проверьте последующие операции';end if;
 end loop;
end $$;
create function public.save_private_asset(p_asset jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();a uuid:=(p_asset->>'account_id')::uuid;saved public.private_assets;ident uuid:=coalesce((p_asset->>'id')::uuid,gen_random_uuid());begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501';end if;
 perform 1 from public.accounts where id=a and user_id=actor and account_type='smart' for update;if not found then raise exception 'Смарт-счёт недоступен' using errcode='42501';end if;
 if exists(select 1 from public.private_assets where id=ident and (user_id<>actor or account_id<>a)) then raise exception 'Выпуск недоступен' using errcode='42501';end if;
 insert into public.private_assets(id,user_id,account_id,title,identifier,issuer_name,maturity_date,valuation_price_rub,valuation_as_of,valuation_source) values(ident,actor,a,p_asset->>'title',coalesce(p_asset->>'identifier',''),p_asset->>'issuer_name',nullif(p_asset->>'maturity_date','')::date,(p_asset->>'valuation_price_rub')::numeric,nullif(p_asset->>'valuation_as_of','')::date,coalesce(p_asset->>'valuation_source',''))
 on conflict(id) do update set title=excluded.title,identifier=excluded.identifier,issuer_name=excluded.issuer_name,maturity_date=excluded.maturity_date,valuation_price_rub=excluded.valuation_price_rub,valuation_as_of=excluded.valuation_as_of,valuation_source=excluded.valuation_source returning * into saved;
 return (select to_jsonb(v) from public.private_assets_client v where id=saved.id);
end $$;
create function public.delete_private_asset(p_asset_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a uuid;begin
 select account_id into a from public.private_assets where id=p_asset_id and user_id=auth.uid();if a is null then raise exception 'Выпуск недоступен' using errcode='42501';end if;
 perform 1 from public.accounts where id=a and user_id=auth.uid() for update;delete from public.private_assets where id=p_asset_id and user_id=auth.uid();
end $$;
create function public.save_asset_operation(p_operation jsonb,p_operation_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();a uuid:=(p_operation->>'account_id')::uuid;saved public.asset_operations;begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501';end if;
 perform 1 from public.accounts where id=a and user_id=actor and account_type in ('smart','currency','metal','pds') for update;if not found then raise exception 'Счёт недоступен' using errcode='42501';end if;
 if p_operation_id is not null then
  select * into saved from public.asset_operations where id=p_operation_id and user_id=actor and account_id=a;
  if not found then raise exception 'Операция недоступна' using errcode='42501';end if;
 else
  select * into saved from public.asset_operations where user_id=actor and client_request_id=(p_operation->>'client_request_id')::uuid;
  if found then return (select to_jsonb(v) from public.asset_operations_client v where id=saved.id);end if;
 end if;
 insert into public.asset_operations(id,user_id,account_id,type,private_asset_id,occurred_at,quantity,price_rub,amount_rub,fee_rub,note,mood,client_request_id,created_at)
 values(coalesce(p_operation_id,gen_random_uuid()),actor,a,p_operation->>'type',(p_operation->>'private_asset_id')::uuid,(p_operation->>'occurred_at')::timestamptz,(p_operation->>'quantity')::numeric,(p_operation->>'price_rub')::numeric,(p_operation->>'amount_rub')::numeric,coalesce((p_operation->>'fee_rub')::numeric,0),coalesce(p_operation->>'note',''),nullif(p_operation->>'mood',''),coalesce(saved.client_request_id,(p_operation->>'client_request_id')::uuid),coalesce(saved.created_at,now()))
 on conflict(id) do update set type=excluded.type,private_asset_id=excluded.private_asset_id,occurred_at=excluded.occurred_at,quantity=excluded.quantity,price_rub=excluded.price_rub,amount_rub=excluded.amount_rub,fee_rub=excluded.fee_rub,note=excluded.note,mood=excluded.mood returning * into saved;
 perform public.validate_asset_ledger(a);
 if trim(saved.note)='' and saved.mood is null then delete from public.diary_entries where asset_operation_id=saved.id;
 else insert into public.diary_entries(user_id,asset_operation_id,body,tags,mood,created_at) values(actor,saved.id,coalesce(nullif(trim(saved.note),''),'Операция по счёту'),array['заметка к сделке'],saved.mood,saved.occurred_at) on conflict(asset_operation_id) do update set body=excluded.body,mood=excluded.mood,updated_at=now();end if;
 return (select to_jsonb(v) from public.asset_operations_client v where id=saved.id);
end $$;
create function public.delete_asset_operation(p_operation_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a uuid;begin
 select account_id into a from public.asset_operations where id=p_operation_id and user_id=auth.uid();if a is null then raise exception 'Операция недоступна' using errcode='42501';end if;
 perform 1 from public.accounts where id=a and user_id=auth.uid() for update;delete from public.asset_operations where id=p_operation_id and user_id=auth.uid();perform public.validate_asset_ledger(a);
end $$;
revoke all on function public.guard_account_units(),public.guard_security_account(),public.validate_asset_ledger(uuid) from public,anon,authenticated;
revoke all on function public.save_private_asset(jsonb),public.delete_private_asset(uuid),public.save_asset_operation(jsonb,uuid),public.delete_asset_operation(uuid) from public,anon;
grant execute on function public.save_private_asset(jsonb),public.delete_private_asset(uuid),public.save_asset_operation(jsonb,uuid),public.delete_asset_operation(uuid) to authenticated;
commit;
