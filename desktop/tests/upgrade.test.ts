import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const A = "31111111-1111-4111-8111-111111111111",
  B = "32222222-2222-4222-8222-222222222222",
  C = "33333333-3333-4333-8333-333333333333";
let db: PGlite;
const migration = (file: string) =>
  readFileSync(
    new URL("../supabase/migrations/" + file, import.meta.url),
    "utf8",
  );
async function actor(id: string) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`,
  );
}
beforeAll(async () => {
  db = new PGlite();
  await db.waitReady;
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;insert into auth.users(id) values('${A}'),('${B}');`,
  );
  for (const f of ["202611270001_schema.sql", "202611270002_seed.sql"])
    await db.exec(migration(f));
  await actor(A);
  await db.query("select bootstrap_demo_user()");
  await db.query("select delete_account(id) from accounts");
  await actor(B);
  await db.query("select bootstrap_demo_user()");
  await db.query("update accounts set name='Мой существующий счёт'");
  await db.query(
    "insert into diary_entries(user_id,body) values($1,'Важная независимая запись')",
    [B],
  );
});
afterAll(async () => {
  await db?.close();
});
it("добавочные миграции повторяемы и сохраняют счета, операции, профиль и seed-маркер", async () => {
  await db.exec("reset role");
  const before = await db.query(
    "select id,user_id,name,created_at from accounts order by id",
  );
  const ops = await db.query(
    "select to_jsonb(o)-'mood' as row from operations o order by id",
  );
  const profiles = await db.query("select * from profiles order by id");
  for (let i = 0; i < 2; i++)
    for (const f of [
      "202611290001_account_covers.sql",
      "202611290002_auth_guards.sql",
      "202611300001_usability.sql",
    ])
      await db.exec(migration(f));
  await db.exec(migration("202611300002_multi_asset.sql"));
  await db.exec(migration("202612080001_goal_preferences.sql"));
  expect(
    (
      await db.query(
        "select id,user_id,name,created_at from accounts order by id",
      )
    ).rows,
  ).toEqual(before.rows);
  expect(
    (
      await db.query(
        "select to_jsonb(o)-'mood' as row from operations o order by id",
      )
    ).rows,
  ).toEqual(ops.rows);
  expect((await db.query("select * from profiles order by id")).rows).toEqual(
    profiles.rows,
  );
  expect(
    (await db.query<{ cover_id: string }>("select cover_id from accounts"))
      .rows[0].cover_id,
  ).toBe("teal-blue");
});
it("выбранная обложка сохраняется, неверная отклоняется и чужая запись недоступна", async () => {
  await actor(B);
  await db.query("update accounts set cover_id='rose'");
  expect(
    (await db.query<{ cover_id: string }>("select cover_id from accounts"))
      .rows[0].cover_id,
  ).toBe("rose");
  await expect(
    db.query("update accounts set cover_id='unknown'"),
  ).rejects.toThrow();
  await actor(A);
  expect((await db.query("select id from accounts")).rows).toHaveLength(0);
  expect(
    (await db.query("update accounts set cover_id='graphite' returning id"))
      .rows,
  ).toHaveLength(0);
  await db.query("select bootstrap_demo_user()");
  expect((await db.query("select id from accounts")).rows).toHaveLength(0);
});
it("при реальном INSERT в тестовую auth.users создаётся профиль, bootstrap добавляет счёт ровно один раз", async () => {
  await db.exec("reset role");
  await db.query(
    "insert into auth.users(id,raw_user_meta_data) values($1,$2)",
    [
      C,
      JSON.stringify({
        display_name: "Новый инвестор",
        nickname: "new_investor",
      }),
    ],
  );
  await actor(C);
  expect(
    (
      await db.query<{ display_name: string }>(
        "select display_name from profiles",
      )
    ).rows[0].display_name,
  ).toBe("Новый инвестор");
  await db.query("select bootstrap_demo_user()");
  await db.query("select bootstrap_demo_user()");
  expect((await db.query("select id from accounts")).rows).toHaveLength(1);
  expect((await db.query("select id from operations")).rows).toHaveLength(9);
  // Match the frontend's narrow UPDATE: a PostgREST upsert would also SET id
  // and violate the intentional column privileges protecting profile identity.
  await db.query(
    "update profiles set display_name='Сохранённый профиль',nickname='saved',demo_plan='plus' where id=$1 returning id",
    [C],
  );
  await actor(B);
  expect(
    (await db.query("select id from profiles where id=$1", [C])).rows,
  ).toHaveLength(0);
  await actor(C);
  expect(
    (
      await db.query<{ display_name: string }>(
        "select display_name from profiles",
      )
    ).rows[0].display_name,
  ).toBe("Сохранённый профиль");
  await expect(db.query("update profiles set id=id")).rejects.toThrow();
  await expect(
    db.query("update profiles set demo_seeded_at=null"),
  ).rejects.toThrow();
  await db.query("select bootstrap_demo_user()");
  expect(
    (
      await db.query<{ display_name: string }>(
        "select display_name from profiles",
      )
    ).rows[0].display_name,
  ).toBe("Сохранённый профиль");
  await expect(db.query("delete from profiles")).rejects.toThrow();
});
it("restrictive owner guard блокирует даже добавленную широкую permissive-политику", async () => {
  await db.exec("reset role");
  await db.exec(
    "create policy old_open_policy on accounts for select to authenticated using(true)",
  );
  await actor(A);
  expect((await db.query("select id from accounts")).rows).toHaveLength(0);
});
it("настроение атомарно сохраняется с операцией и дневником, повтор не создаёт дубликаты", async () => {
  await actor(C);
  const account = (await db.query<{ id: string }>("select id from accounts"))
    .rows[0].id;
  const input = {
    account_id: account,
    type: "DEPOSIT",
    secid: null,
    occurred_at: "2026-12-01T12:00:00Z",
    quantity: null,
    price_rub: null,
    amount_rub: "100",
    fee_rub: "0",
    note: "",
    mood: "сомневаюсь",
    client_request_id: crypto.randomUUID(),
  };
  const save = async () =>
    (
      await db.query<{ saved: { id: string; mood: string } }>(
        "select create_operation($1::jsonb) as saved",
        [JSON.stringify(input)],
      )
    ).rows[0].saved;
  const first = await save();
  expect(first.mood).toBe("сомневаюсь");
  expect((await save()).id).toBe(first.id);
  expect(
    (
      await db.query<{ mood: string }>(
        "select mood from diary_entries where operation_id=$1",
        [first.id],
      )
    ).rows,
  ).toEqual([{ mood: "сомневаюсь" }]);
  input.mood = "по плану";
  await db.query("select update_operation($1,$2::jsonb)", [
    first.id,
    JSON.stringify(input),
  ]);
  expect(
    (
      await db.query<{ mood: string }>(
        "select mood from diary_entries where operation_id=$1",
        [first.id],
      )
    ).rows,
  ).toEqual([{ mood: "по плану" }]);
  await expect(
    db.query("select update_operation($1,$2::jsonb)", [
      first.id,
      JSON.stringify({ ...input, mood: "invalid" }),
    ]),
  ).rejects.toThrow();
  expect(
    (
      await db.query<{ mood: string }>(
        "select mood from operations where id=$1",
        [first.id],
      )
    ).rows[0].mood,
  ).toBe("по плану");
  await actor(B);
  await expect(
    db.query("select update_operation($1,$2::jsonb)", [
      first.id,
      JSON.stringify(input),
    ]),
  ).rejects.toThrow();
  await actor(C);
  await db.query("select delete_operation($1)", [first.id]);
  expect(
    (
      await db.query("select id from diary_entries where operation_id=$1", [
        first.id,
      ])
    ).rows,
  ).toHaveLength(0);
});
it("новые оттенки и выбор модели сохраняются, справочник рисков недоступен для записи клиентом", async () => {
  await actor(B);
  await db.query("update accounts set cover_id='sunshine'");
  await db.query("update settings set assistant_model='deepseek-v4-pro'");
  await expect(
    db.query("update settings set assistant_model='untrusted-model'"),
  ).rejects.toThrow();
  await expect(
    db.query("update instruments set risk_facts='{}'::jsonb"),
  ).rejects.toThrow();
  await db.exec("reset role");
  await db.exec(migration("202611300001_usability.sql"));
  await actor(B);
  expect(
    (await db.query<{ cover_id: string }>("select cover_id from accounts"))
      .rows[0].cover_id,
  ).toBe("sunshine");
  expect(
    (
      await db.query<{ assistant_model: string }>(
        "select assistant_model from settings",
      )
    ).rows[0].assistant_model,
  ).toBe("deepseek-v4-pro");
  await actor(A);
  expect((await db.query("select id from accounts")).rows).toHaveLength(0);
});
it("модель привязана к lease запроса, сохраняется в истории и не подменяется повтором", async () => {
  await actor(C);
  const conversation = (
    await db.query<{ id: string }>(
      "insert into conversations(user_id,title) values($1,'Проверка моделей') returning id",
      [C],
    )
  ).rows[0].id;
  const request = crypto.randomUUID();
  await expect(
    db.query("select bind_ai_request_model($1,$2,$3,'deepseek-flash')", [
      C,
      request,
      crypto.randomUUID(),
    ]),
  ).rejects.toThrow();
  await db.exec("reset role;set role service_role");
  const claim = (
    await db.query<{ claim: { lease: string } }>(
      "select claim_ai_request($1,$2,$3,'Вопрос',20,200) as claim",
      [C, request, conversation],
    )
  ).rows[0].claim;
  await db.query("select bind_ai_request_model($1,$2,$3,'deepseek-v4-pro')", [
    C,
    request,
    claim.lease,
  ]);
  await expect(
    db.query("select bind_ai_request_model($1,$2,$3,'deepseek-flash')", [
      C,
      request,
      claim.lease,
    ]),
  ).rejects.toThrow("другой моделью");
  await db.query("select finish_ai_request($1,$2,$3,'Ответ Pro')", [
    C,
    request,
    claim.lease,
  ]);
  await actor(C);
  const messages = await db.query<{ model_id: string }>(
    "select model_id from messages where client_request_id=$1",
    [request],
  );
  expect(messages.rows).toHaveLength(2);
  expect(messages.rows.every((m) => m.model_id === "deepseek-v4-pro")).toBe(
    true,
  );
  await expect(
    db.query(
      "insert into messages(user_id,conversation_id,role,content,status,client_request_id,model_id) values($1,$2,'assistant','подделка','local_demo',$3,'deepseek-flash')",
      [C, conversation, crypto.randomUUID()],
    ),
  ).rejects.toThrow();
  await actor(B);
  expect(
    (
      await db.query("select id from messages where conversation_id=$1", [
        conversation,
      ])
    ).rows,
  ).toHaveLength(0);
});
