import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const A = "11111111-1111-4111-8111-111111111111",
  B = "22222222-2222-4222-8222-222222222222";
let db: PGlite;
let accountA: string, accountB: string;
async function asUser(id: string) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`,
  );
}
async function count(table: string) {
  return (
    await db.query<{ count: number }>(
      `select count(*)::integer as count from public.${table}`,
    )
  ).rows[0].count;
}
const operation = (
  account: string,
  type: string,
  quantity: number | null,
  price: string | null,
  amount: string | null,
  key = crypto.randomUUID(),
  occurred = "2026-01-01T12:00:00Z",
) => ({
  account_id: account,
  type,
  secid: ["DEPOSIT", "WITHDRAWAL"].includes(type) ? null : "SBER",
  quantity,
  price_rub: price,
  amount_rub: amount,
  fee_rub: "0",
  note: "Тестовая заметка",
  client_request_id: key,
  occurred_at: occurred,
});
async function create(op: ReturnType<typeof operation>) {
  return (
    await db.query<{ saved: { id: string } }>(
      "select to_jsonb(public.create_operation($1::jsonb)) as saved",
      [JSON.stringify(op)],
    )
  ).rows[0].saved;
}
describe("Реальные миграции / PostgreSQL (PGlite, без Supabase Auth)", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.waitReady;
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;insert into auth.users(id,raw_user_meta_data) values('${A}','{"display_name":"Альфа","nickname":"alpha"}'),('${B}','{"display_name":"Бета","nickname":"beta"}');`,
    );
    for (const file of [
      "202611270001_schema.sql",
      "202611270002_seed.sql",
      "202611290001_account_covers.sql",
      "202611290002_auth_guards.sql",
      "202611300001_usability.sql",
      "202611300002_multi_asset.sql",
      "202612080001_goal_preferences.sql",
    ])
      await db.exec(
        readFileSync(
          new URL("../supabase/migrations/" + file, import.meta.url),
          "utf8",
        ),
      );
  });
  afterAll(async () => {
    await db?.close();
  });
  it("seed идемпотентен, 1 счёт / 9 операций, персональный профиль", async () => {
    await asUser(A);
    await db.query("select public.bootstrap_demo_user()");
    await db.query("select public.bootstrap_demo_user()");
    expect(await count("accounts")).toBe(1);
    expect(await count("operations")).toBe(9);
    expect(
      (
        await db.query<{ display_name: string }>(
          "select display_name from profiles",
        )
      ).rows[0].display_name,
    ).toBe("Альфа");
    accountA = (await db.query<{ id: string }>("select id from accounts"))
      .rows[0].id;
  });
  it("B не читает и не изменяет данные A, FK запрещает чужого родителя", async () => {
    await asUser(B);
    expect(await count("accounts")).toBe(0);
    await db.query("select bootstrap_demo_user()");
    accountB = (await db.query<{ id: string }>("select id from accounts"))
      .rows[0].id;
    expect(accountB).not.toBe(accountA);
    await expect(
      create(operation(accountA, "DEPOSIT", null, null, "100")),
    ).rejects.toThrow("Счёт недоступен");
    await expect(
      db.query("select delete_account($1::uuid)", [accountA]),
    ).rejects.toThrow("Счёт недоступен");
    const modified = await db.query(
      "update accounts set name=$1 where id=$2 returning id",
      ["чужое", accountA],
    );
    expect(modified.rows).toHaveLength(0);
    await expect(
      db.query("insert into diary_entries(user_id,body) values($1,$2)", [
        A,
        "чужая запись",
      ]),
    ).rejects.toThrow();
  });
  it("клиент не меняет marker, quota, справочник и журнал напрямую", async () => {
    await asUser(A);
    await expect(
      db.query("update profiles set demo_seeded_at=null"),
    ).rejects.toThrow();
    await expect(db.query("update ai_usage set count=0")).rejects.toThrow();
    await expect(
      db.query("update instruments set title='чужое'"),
    ).rejects.toThrow();
    await expect(db.query("delete from operations")).rejects.toThrow();
    await expect(
      db.query("select consume_ai_quota($1)", [A]),
    ).rejects.toThrow();
  });
  it("идемпотентность операции, проверка будущих состояний и откат ошибки", async () => {
    await asUser(A);
    const topup = operation(accountA, "DEPOSIT", null, null, "1000");
    const one = await create(topup);
    const again = await create(topup);
    expect(again.id).toBe(one.id);
    const countBefore = await count("operations");
    await expect(
      create(operation(accountA, "BUY", 999999, "900", null)),
    ).rejects.toThrow("Недостаточно денег");
    expect(await count("operations")).toBe(countBefore);
    const seedDeposit = (
      await db.query<{ id: string }>(
        "select id from operations where type='DEPOSIT' and amount_rub=600000 limit 1",
      )
    ).rows[0].id;
    await expect(
      db.query("select delete_operation($1::uuid)", [seedDeposit]),
    ).rejects.toThrow("Недостаточно денег");
    expect(await count("operations")).toBe(countBefore);
  });
  it("SQL отклоняет перепродажу и правку ранней покупки, ломающую последующую продажу", async () => {
    await asUser(A);
    await expect(
      create(
        operation(
          accountA,
          "SELL",
          301,
          "300",
          null,
          crypto.randomUUID(),
          new Date(Date.now() + 86400000).toISOString(),
        ),
      ),
    ).rejects.toThrow("Недостаточно бумаг");
    const sell = await create(
      operation(
        accountA,
        "SELL",
        300,
        "300",
        null,
        crypto.randomUUID(),
        new Date(Date.now() + 86400000).toISOString(),
      ),
    );
    const buy = (
      await db.query<{ id: string; occurred_at: string }>(
        "select id,occurred_at from operations where type='BUY' and secid='SBER'",
      )
    ).rows[0];
    const changed = operation(
      accountA,
      "BUY",
      299,
      "274.30",
      null,
      crypto.randomUUID(),
      buy.occurred_at,
    );
    await expect(
      db.query("select update_operation($1::uuid,$2::jsonb)", [
        buy.id,
        JSON.stringify(changed),
      ]),
    ).rejects.toThrow("Недостаточно бумаг");
    expect(
      (
        await db.query<{ quantity: number }>(
          "select quantity from operations where id=$1",
          [buy.id],
        )
      ).rows[0].quantity,
    ).toBe(300);
    await db.query("select delete_operation($1::uuid)", [sell.id]);
  });
  it("RPC игнорирует клиентский user_id и не даёт отрицательный cash после правки", async () => {
    await asUser(A);
    const saved = await create({
      ...operation(accountA, "DEPOSIT", null, null, "25"),
      user_id: B,
    } as ReturnType<typeof operation>);
    expect(
      (
        await db.query<{ user_id: string }>(
          "select user_id from operations where id=$1",
          [saved.id],
        )
      ).rows[0].user_id,
    ).toBe(A);
    await db.query("select delete_operation($1::uuid)", [saved.id]);
    const deposit = (
      await db.query<{ id: string; occurred_at: string }>(
        "select id,occurred_at from operations where type='DEPOSIT' and amount_rub=600000",
      )
    ).rows[0];
    await expect(
      db.query("select update_operation($1::uuid,$2::jsonb)", [
        deposit.id,
        JSON.stringify(
          operation(
            accountA,
            "DEPOSIT",
            null,
            null,
            "100",
            crypto.randomUUID(),
            deposit.occurred_at,
          ),
        ),
      ]),
    ).rejects.toThrow("Недостаточно денег");
  });
  it("удаление счёта каскадно удаляет его заметки, marker остаётся; B цел", async () => {
    await asUser(A);
    await db.query("insert into diary_entries(user_id,body) values($1,$2)", [
      A,
      "Независимая запись",
    ]);
    await db.query("select delete_account($1::uuid)", [accountA]);
    expect(await count("accounts")).toBe(0);
    expect(await count("operations")).toBe(0);
    expect(await count("diary_entries")).toBe(1);
    await db.query("select bootstrap_demo_user()");
    expect(await count("accounts")).toBe(0);
    await asUser(B);
    expect(await count("accounts")).toBe(1);
    expect(await count("operations")).toBe(9);
  });
  it("чужие сообщения и дневник изолированы, message parent проверяется", async () => {
    await asUser(A);
    const conv = crypto.randomUUID();
    await db.query(
      "insert into conversations(id,user_id,title) values($1,$2,$3)",
      [conv, A, "Личный чат"],
    );
    await db.query(
      "insert into messages(user_id,conversation_id,role,content,status,client_request_id) values($1,$2,'assistant','Локальный ответ','local_demo',$3)",
      [A, conv, crypto.randomUUID()],
    );
    await asUser(B);
    expect(await count("conversations")).toBe(0);
    expect(await count("messages")).toBe(0);
    await expect(
      db.query(
        "insert into messages(user_id,conversation_id,role,content,status,client_request_id) values($1,$2,'user','чужое','local_demo',$3)",
        [B, conv, crypto.randomUUID()],
      ),
    ).rejects.toThrow();
  });
  it("server claim/quota/finish — один user message, busy, идемпотентный ответ", async () => {
    await db.exec("reset role");
    const conv = crypto.randomUUID(),
      request = crypto.randomUUID();
    await db.query(
      "insert into conversations(id,user_id,title) values($1,$2,$3)",
      [conv, B, "AI"],
    );
    await db.exec("set role service_role");
    const claim = await db.query<{ claim: { state: string; lease: string } }>(
      "select claim_ai_request($1,$2,$3,$4,2,3) as claim",
      [B, request, conv, "Вопрос"],
    );
    expect(claim.rows[0].claim.state).toBe("claimed");
    const second = await db.query<{ claim: { state: string } }>(
      "select claim_ai_request($1,$2,$3,$4,2,3) as claim",
      [B, request, conv, "Вопрос"],
    );
    expect(second.rows[0].claim.state).toBe("busy");
    await db.query("select finish_ai_request($1,$2,$3,$4)", [
      B,
      request,
      claim.rows[0].claim.lease,
      "Ответ",
    ]);
    const complete = await db.query<{ claim: { state: string } }>(
      "select claim_ai_request($1,$2,$3,$4,2,3) as claim",
      [B, request, conv, "Вопрос"],
    );
    expect(complete.rows[0].claim.state).toBe("complete");
    await db.query("select consume_ai_quota($1,2,3)", [B]);
    await expect(
      db.query("select consume_ai_quota($1,2,3)", [B]),
    ).rejects.toThrow("Ваш дневной лимит");
    await asUser(B);
    expect(await count("messages")).toBe(2);
  });
});
