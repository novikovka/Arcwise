import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
const A = "41111111-1111-4111-8111-111111111111",
  B = "42222222-2222-4222-8222-222222222222";
let db: PGlite;
let currency: string,
  smart: string,
  pds: string,
  issue: string,
  deposit: string,
  buy: string;
async function actor(id: string) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`,
  );
}
async function account(type: string) {
  return (
    await db.query<{ id: string }>(
      "insert into accounts(user_id,name,broker_label,account_type,currency) values($1,$2,'Тест',$2,$3) returning id",
      [A, type, type === "currency" ? "USD" : "RUB"],
    )
  ).rows[0].id;
}
let seq = 0;
function op(a: string, type: string, fields: Record<string, unknown> = {}) {
  seq++;
  return {
    account_id: a,
    type,
    private_asset_id: null,
    quantity: null,
    price_rub: null,
    amount_rub: null,
    fee_rub: "0",
    note: "SQL-тест",
    mood: "по плану",
    client_request_id: crypto.randomUUID(),
    occurred_at: `2026-01-${String(seq).padStart(2, "0")}T12:00:00Z`,
    ...fields,
  };
}
async function save(data: ReturnType<typeof op>, id: string | null = null) {
  return (
    await db.query<{ s: { id: string; user_id: string; quantity: string } }>(
      "select save_asset_operation($1::jsonb,$2::uuid) as s",
      [JSON.stringify(data), id],
    )
  ).rows[0].s;
}
beforeAll(async () => {
  db = new PGlite();
  await db.waitReady;
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;insert into auth.users(id) values('${A}'),('${B}');`,
  );
  const folder = new URL("../supabase/migrations/", import.meta.url);
  for (const f of readdirSync(folder)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(new URL(f, folder), "utf8"));
  await actor(A);
  await db.query("select bootstrap_demo_user()");
  currency = await account("currency");
  smart = await account("smart");
  pds = await account("pds");
});
afterAll(async () => {
  await db?.close();
});
it("выбор классов и цели сохраняются атомарно; неверная сумма не меняет ни одну строку", async () => {
  await actor(A);
  const original = (await db.query("select goal_classes from settings")).rows;
  await expect(
    db.query("select save_goal_preferences($1,$2::jsonb)", [
      [],
      JSON.stringify({
        bonds: 100,
        stocks: 0,
        funds: 0,
        cash: 0,
        currency: 0,
        metals: 0,
        pds: 0,
        dfa: 0,
      }),
    ]),
  ).rejects.toThrow("Выберите");
  const invalid = {
    bonds: 60,
    stocks: 15,
    funds: 20,
    cash: 0,
    currency: 0,
    metals: 0,
    pds: 0,
    dfa: 0,
  };
  await expect(
    db.query("select save_goal_preferences($1,$2::jsonb)", [
      ["bonds", "stocks", "funds"],
      JSON.stringify(invalid),
    ]),
  ).rejects.toThrow("100");
  expect((await db.query("select goal_classes from settings")).rows).toEqual(
    original,
  );
  const valid = { ...invalid, stocks: 20 };
  await db.query("select save_goal_preferences($1,$2::jsonb)", [
    ["bonds", "stocks", "funds"],
    JSON.stringify(valid),
  ]);
  expect(
    (
      await db.query<{ goal_classes: string[] }>(
        "select goal_classes from settings",
      )
    ).rows[0].goal_classes,
  ).toEqual(["bonds", "stocks", "funds"]);
  await expect(
    db.query("update settings set goal_classes=array['bonds']"),
  ).rejects.toThrow("permission denied");
  await expect(db.query("update targets set cash=5,bonds=55")).rejects.toThrow(
    "Скрытый",
  );
  await db.query("update settings set theme='dark'");
  await db.query("select save_goal_preferences($1,$2::jsonb)", [
    ["bonds", "stocks", "funds", "cash", "currency", "metals", "pds", "dfa"],
    JSON.stringify({ ...valid, cash: 5, bonds: 55 }),
  ]);
  expect(
    (await db.query<{ cash: string }>("select cash from targets")).rows[0].cash,
  ).toBe("5");
});
it("native RPC сохраняет десятичные строки, игнорирует подмену владельца и идемпотентен", async () => {
  const data = op(currency, "DEPOSIT", {
    quantity: "900000000000.12345678",
    user_id: B,
  });
  const first = await save(data);
  deposit = first.id;
  expect(first.user_id).toBe(A);
  expect(first.quantity).toBe("900000000000.12345678");
  expect((await save(data)).id).toBe(first.id);
  expect(
    (await db.query("select * from asset_operations_client")).rows,
  ).toHaveLength(1);
  expect(
    (
      await db.query(
        "select * from diary_entries where asset_operation_id is not null",
      )
    ).rows,
  ).toHaveLength(1);
  await expect(
    db.query("insert into asset_operations select * from asset_operations"),
  ).rejects.toThrow("permission denied");
  await expect(
    db.query("update accounts set currency='EUR' where id=$1", [currency]),
  ).rejects.toThrow("историей");
});
it("ЦФА: выпуск привязан к своему смарт-счёту, покупка / погашение, проверки последующих денег", async () => {
  const result = await db.query<{ s: { id: string } }>(
    "select save_private_asset($1::jsonb) as s",
    [
      JSON.stringify({
        account_id: smart,
        title: "Тестовый ЦФА",
        issuer_name: "Тестовый эмитент",
        valuation_price_rub: "1000.123456789",
        valuation_as_of: "2026-11-30",
        valuation_source: "Тестовая платформа",
      }),
    ],
  );
  issue = result.rows[0].s.id;
  const funds = await save(op(smart, "DEPOSIT", { amount_rub: "5000" }));
  const data = op(smart, "BUY", {
    private_asset_id: issue,
    quantity: "3.12345678",
    price_rub: "1000",
  });
  buy = (await save(data)).id;
  await save(
    op(smart, "REDEMPTION", {
      private_asset_id: issue,
      quantity: "1.12345678",
      amount_rub: "1200",
    }),
  );
  await expect(
    db.query("select delete_asset_operation($1::uuid)", [funds.id]),
  ).rejects.toThrow("Недостаточно денег");
  await expect(
    db.query("select delete_asset_operation($1::uuid)", [buy]),
  ).rejects.toThrow("Недостаточно единиц");
  await expect(
    save(
      op(currency, "BUY", {
        private_asset_id: issue,
        quantity: "1",
        price_rub: "10",
      }),
    ),
  ).rejects.toThrow();
  await expect(
    db.query("select create_operation($1::jsonb)", [
      JSON.stringify({
        account_id: smart,
        type: "DEPOSIT",
        amount_rub: "1",
        fee_rub: "0",
        occurred_at: "2026-01-01",
        client_request_id: crypto.randomUUID(),
      }),
    ]),
  ).rejects.toThrow("брокерском");
});
it("ПДС: фактические суммы, один начальный остаток, отрицательный результат и rollback", async () => {
  await save(op(pds, "INITIAL_BALANCE", { amount_rub: "100" }));
  await save(op(pds, "COFINANCING", { amount_rub: "50" }));
  await save(op(pds, "INVESTMENT_RESULT", { amount_rub: "-20" }));
  const before = (
    await db.query(
      "select * from asset_operations_client where account_id=$1",
      [pds],
    )
  ).rows;
  await expect(
    save(op(pds, "INITIAL_BALANCE", { amount_rub: "1" })),
  ).rejects.toThrow("уже задан");
  await expect(
    save(op(pds, "WITHDRAWAL", { amount_rub: "131" })),
  ).rejects.toThrow("Недостаточно денег");
  expect(
    (
      await db.query(
        "select * from asset_operations_client where account_id=$1",
        [pds],
      )
    ).rows,
  ).toEqual(before);
});
it("B не видит A через views, не меняет выпуск, не удаляет / редактирует чужие операции", async () => {
  await actor(B);
  expect(
    (await db.query("select * from asset_operations_client")).rows,
  ).toHaveLength(0);
  expect(
    (await db.query("select * from private_assets_client")).rows,
  ).toHaveLength(0);
  expect((await db.query("select * from accounts_client")).rows).toHaveLength(
    0,
  );
  await expect(
    save(op(currency, "DEPOSIT", { quantity: "1" }), deposit),
  ).rejects.toThrow("недоступен");
  await expect(
    db.query("select delete_asset_operation($1::uuid)", [buy]),
  ).rejects.toThrow("недоступна");
  await expect(
    db.query("select save_private_asset($1::jsonb)", [
      JSON.stringify({
        id: issue,
        account_id: smart,
        title: "Взлом",
        issuer_name: "B",
      }),
    ]),
  ).rejects.toThrow("недоступен");
  await actor(A);
  expect(
    (await db.query("select * from private_assets_client")).rows,
  ).toHaveLength(1);
});
it("удаление только своего счёта каскадно удаляет его ЦФА / операции / заметки, seed не меняется", async () => {
  await db.query("select delete_account($1::uuid)", [smart]);
  expect(
    (await db.query("select * from private_assets_client")).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.query(
        "select * from asset_operations_client where account_id=$1",
        [smart],
      )
    ).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.query(
        "select * from asset_operations_client where account_id=$1",
        [currency],
      )
    ).rows,
  ).toHaveLength(1);
  await db.query("select bootstrap_demo_user()");
  expect(
    (await db.query("select * from accounts where is_demo")).rows,
  ).toHaveLength(1);
});
it("классы целей изолированы по auth.uid; чужой user_id в JSON не меняет владельца", async () => {
  await actor(A);
  const original = (await db.query("select * from targets")).rows;
  await actor(B);
  await db.query("select bootstrap_demo_user()");
  await db.query("select save_goal_preferences($1,$2::jsonb)", [
    ["bonds"],
    JSON.stringify({
      user_id: A,
      bonds: 100,
      stocks: 0,
      funds: 0,
      cash: 0,
      currency: 0,
      metals: 0,
      pds: 0,
      dfa: 0,
    }),
  ]);
  expect(
    (
      await db.query<{ goal_classes: string[] }>(
        "select goal_classes from settings",
      )
    ).rows[0].goal_classes,
  ).toEqual(["bonds"]);
  await actor(A);
  expect((await db.query("select * from targets")).rows).toEqual(original);
  await db.exec(
    "reset role;select set_config('request.jwt.claim.sub','',false);set role anon",
  );
  await expect(
    db.query("select save_goal_preferences($1,$2::jsonb)", [["bonds"], "{}"]),
  ).rejects.toThrow("permission denied");
  await actor(A);
});
