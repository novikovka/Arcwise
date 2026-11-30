import { readFileSync, writeFileSync } from "node:fs";
const seed = JSON.parse(
  readFileSync(new URL("../data/demo-account.json", import.meta.url), "utf8"),
);
const q = (s) =>
  s == null ? "null" : "'" + String(s).replaceAll("'", "''") + "'";
const instrumentRows = seed.instruments
  .map(
    (i) =>
      `(${[i.secid, i.title, i.assetClass, i.engine, i.market, i.board, i.currency, i.priceKind, i.faceValue].map(q).join(",")})`,
  )
  .join(",\n");
const json = JSON.stringify(seed).replaceAll("'", "''");
const sql = `-- Generated from data/demo-account.json by node scripts/generate-seed.mjs.
begin;
insert into public.instruments(secid,title,asset_class,engine,market,board,currency,price_kind,face_value) values
${instrumentRows}
on conflict(secid) do update set title=excluded.title,asset_class=excluded.asset_class,market=excluded.market,board=excluded.board,price_kind=excluded.price_kind,face_value=excluded.face_value;
create function public.bootstrap_demo_user() returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); profile public.profiles; account uuid; op jsonb; operation_id uuid; signup_day date; op_time timestamptz;
seed jsonb:='${json}'::jsonb;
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
`;
writeFileSync(
  new URL("../supabase/migrations/202611270002_seed.sql", import.meta.url),
  sql,
);
