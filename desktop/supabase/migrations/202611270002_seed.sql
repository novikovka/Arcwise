-- Generated from data/demo-account.json by node scripts/generate-seed.mjs.
begin;
insert into public.instruments(secid,title,asset_class,engine,market,board,currency,price_kind,face_value) values
('SBER','Сбербанк','stocks','stock','shares','TQBR','RUB','rub',null),
('YDEX','Яндекс','stocks','stock','shares','TQBR','RUB','rub',null),
('GAZP','Газпром','stocks','stock','shares','TQBR','RUB','rub',null),
('LKOH','Лукойл','stocks','stock','shares','TQBR','RUB','rub',null),
('SBMX','Фонд на индекс','funds','stock','shares','TQTF','RUB','rub',null),
('LQDT','Фонд ликвидности','funds','stock','shares','TQTF','RUB','rub',null),
('SU26238RMFS4','ОФЗ 26238','bonds','stock','bonds','TQOB','RUB','percent','1000.00'),
('SU26243RMFS4','ОФЗ 26243','bonds','stock','bonds','TQOB','RUB','percent','1000.00')
on conflict(secid) do update set title=excluded.title,asset_class=excluded.asset_class,market=excluded.market,board=excluded.board,price_kind=excluded.price_kind,face_value=excluded.face_value;
create function public.bootstrap_demo_user() returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); profile public.profiles; account uuid; op jsonb; operation_id uuid; signup_day date; op_time timestamptz;
seed jsonb:='{"schemaVersion":1,"description":"Синтетический пример. Цены не являются текущими данными MOEX.","account":{"name":"Тестовый счёт","brokerLabel":"Демонстрационный","accountType":"broker","isDemo":true},"targets":{"stocks":15,"bonds":60,"funds":20,"cash":5},"instruments":[{"secid":"SBER","title":"Сбербанк","assetClass":"stocks","engine":"stock","market":"shares","board":"TQBR","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"285.80","demoQuoteSource":"synthetic_demo"},{"secid":"YDEX","title":"Яндекс","assetClass":"stocks","engine":"stock","market":"shares","board":"TQBR","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"4348.00","demoQuoteSource":"synthetic_demo"},{"secid":"GAZP","title":"Газпром","assetClass":"stocks","engine":"stock","market":"shares","board":"TQBR","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"125.00","demoQuoteSource":"synthetic_demo"},{"secid":"LKOH","title":"Лукойл","assetClass":"stocks","engine":"stock","market":"shares","board":"TQBR","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"6650.00","demoQuoteSource":"synthetic_demo"},{"secid":"SBMX","title":"Фонд на индекс","assetClass":"funds","engine":"stock","market":"shares","board":"TQTF","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"26.00","demoQuoteSource":"synthetic_demo"},{"secid":"LQDT","title":"Фонд ликвидности","assetClass":"funds","engine":"stock","market":"shares","board":"TQTF","currency":"RUB","priceKind":"rub","faceValue":null,"demoQuoteRub":"1.87","demoQuoteSource":"synthetic_demo"},{"secid":"SU26238RMFS4","title":"ОФЗ 26238","assetClass":"bonds","engine":"stock","market":"bonds","board":"TQOB","currency":"RUB","priceKind":"percent","faceValue":"1000.00","demoQuoteRub":"584.10","demoQuoteSource":"synthetic_demo"},{"secid":"SU26243RMFS4","title":"ОФЗ 26243","assetClass":"bonds","engine":"stock","market":"bonds","board":"TQOB","currency":"RUB","priceKind":"percent","faceValue":"1000.00","demoQuoteRub":"917.30","demoQuoteSource":"synthetic_demo"}],"operations":[{"type":"DEPOSIT","daysFromSignup":-100,"amountRub":"600000.00","feeRub":"0.00","note":"Демонстрационное пополнение"},{"type":"BUY","secid":"SBER","daysFromSignup":-90,"quantity":300,"priceRub":"274.30","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"YDEX","daysFromSignup":-80,"quantity":6,"priceRub":"5091.00","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"GAZP","daysFromSignup":-70,"quantity":100,"priceRub":"130.00","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"LKOH","daysFromSignup":-60,"quantity":10,"priceRub":"6500.00","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"SBMX","daysFromSignup":-50,"quantity":100,"priceRub":"25.00","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"LQDT","daysFromSignup":-40,"quantity":33000,"priceRub":"1.77","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"SU26238RMFS4","daysFromSignup":-30,"quantity":120,"priceRub":"547.40","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"},{"type":"BUY","secid":"SU26243RMFS4","daysFromSignup":-20,"quantity":70,"priceRub":"889.50","feeRub":"0.00","note":"Учебная операция для демонстрации интерфейса"}],"expected":{"positionCount":8,"operationCount":9,"cashRub":"220301.00","valueAtDemoQuotesRub":"609742.00"}}'::jsonb;
begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501';end if;
 insert into public.profiles(id,display_name,nickname)
 select id,left(coalesce(raw_user_meta_data->>'display_name','Инвестор'),80),left(coalesce(raw_user_meta_data->>'nickname','investor'),40) from auth.users where id=actor on conflict(id) do nothing;
 select * into strict profile from public.profiles where id=actor for update;
 if profile.demo_seeded_at is not null then return;end if;
 select (created_at at time zone 'Europe/Moscow')::date into signup_day from auth.users where id=actor;
 insert into public.settings(user_id) values(actor) on conflict do nothing;
 insert into public.targets(user_id,stocks,bonds,funds,cash) values(actor,(seed->'targets'->>'stocks')::numeric,(seed->'targets'->>'bonds')::numeric,(seed->'targets'->>'funds')::numeric,(seed->'targets'->>'cash')::numeric) on conflict do nothing;
 insert into public.risk_profiles(user_id) values(actor) on conflict do nothing;
 insert into public.accounts(user_id,name,broker_label,account_type,is_demo) values(actor,seed->'account'->>'name',seed->'account'->>'brokerLabel',seed->'account'->>'accountType',true) returning id into account;
 for op in select * from jsonb_array_elements(seed->'operations') loop
  op_time:=((signup_day+(op->>'daysFromSignup')::integer)+time '12:00') at time zone 'Europe/Moscow';
  insert into public.operations(user_id,account_id,type,secid,occurred_at,quantity,price_rub,amount_rub,fee_rub,note,client_request_id)
  values(actor,account,op->>'type',op->>'secid',op_time,(op->>'quantity')::bigint,(op->>'priceRub')::numeric,(op->>'amountRub')::numeric,(op->>'feeRub')::numeric,op->>'note',gen_random_uuid()) returning id into operation_id;
  perform public.sync_operation_note(operation_id);
 end loop;
 perform public.validate_account_ledger(account);
 update public.profiles set demo_seeded_at=now() where id=actor;
end $$;
revoke all on function public.bootstrap_demo_user() from public,anon;
grant execute on function public.bootstrap_demo_user() to authenticated;
commit;
