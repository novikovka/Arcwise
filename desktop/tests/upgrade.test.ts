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
  const ops = await db.query("select * from operations order by id");
  const profiles = await db.query("select * from profiles order by id");
  for (let i = 0; i < 2; i++)
    for (const f of [
      "202611290001_account_covers.sql",
      "202611290002_auth_guards.sql",
    ])
      await db.exec(migration(f));
  expect(
    (
      await db.query(
        "select id,user_id,name,created_at from accounts order by id",
      )
    ).rows,
  ).toEqual(before.rows);
  expect((await db.query("select * from operations order by id")).rows).toEqual(
    ops.rows,
  );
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
