// Explicitly run after setup. Creates two disposable Auth users; no passwords or keys are logged.
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import {
  localSupabaseConfig,
  publicAuthSettings,
} from "./lib/supabase-check.mjs";
try {
  process.loadEnvFile(".env.local");
} catch {
  /* CI may supply environment variables directly. */
}
const url = process.env.VITE_SUPABASE_URL,
  key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error(
    "Не проверено: заполните две VITE_SUPABASE_* переменные в .env.local.",
  );
  process.exit(2);
}
const stamp = Date.now();
const clients = [];
const ok = (result) => {
  if (result.error) throw result.error;
  return result.data;
};
try {
  const config = localSupabaseConfig();
  await publicAuthSettings(config);
  for (const suffix of ["a", "b"]) {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const email = `arcwise-test-${stamp}-${suffix}@example.com`,
      password = crypto.randomUUID() + "Aa1!";
    const signup = ok(
      await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: `Проверка ${suffix}`,
            nickname: `test_${suffix}`,
          },
        },
      }),
    );
    assert(signup.session, "Сессия не создана: выключите Confirm email.");
    clients.push({ client, email, password, user: signup.user });
  }
  const [a, b] = clients;
  await Promise.all(
    Array.from({ length: 4 }, () =>
      a.client.rpc("bootstrap_demo_user").then(ok),
    ),
  );
  ok(await b.client.rpc("bootstrap_demo_user"));
  const accountsA = ok(await a.client.from("accounts").select("*")),
    accountsB = ok(await b.client.from("accounts").select("*"));
  assert.equal(accountsA.length, 1);
  assert.equal(accountsB.length, 1);
  assert.notEqual(accountsA[0].id, accountsB[0].id);
  assert.equal(ok(await a.client.from("operations").select("*")).length, 9);
  const profileA = ok(await a.client.from("profiles").select("*").single());
  assert.equal(profileA.display_name, "Проверка a");
  assert(profileA.demo_seeded_at);
  assert.equal(
    accountsA[0].cover_id,
    "teal-blue",
    "Примените добавочную миграцию cover_id.",
  );
  ok(
    await a.client
      .from("accounts")
      .update({ name: "Сохранённый счёт A", cover_id: "rose" })
      .eq("id", accountsA[0].id),
  );
  ok(
    await a.client
      .from("profiles")
      .update({ display_name: "Сохранённое имя A", nickname: "saved_a" })
      .eq("id", a.user.id),
  );
  ok(
    await a.client
      .from("targets")
      .update({ stocks: 20, bonds: 55, funds: 20, cash: 5 })
      .eq("user_id", a.user.id),
  );
  ok(
    await a.client
      .from("settings")
      .update({ assistant_model: "deepseek-v4-pro" })
      .eq("user_id", a.user.id),
  );
  ok(await a.client.auth.signOut());
  ok(
    await a.client.auth.signInWithPassword({
      email: a.email,
      password: a.password,
    }),
  );
  ok(await a.client.rpc("bootstrap_demo_user"));
  const restored = ok(await a.client.from("accounts").select("*"));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].cover_id, "rose");
  assert.equal(restored[0].name, "Сохранённый счёт A");
  assert.equal(
    ok(await a.client.from("settings").select("assistant_model").single())
      .assistant_model,
    "deepseek-v4-pro",
  );
  assert.equal(
    ok(await b.client.from("settings").select("assistant_model").single())
      .assistant_model,
    "deepseek-flash",
  );
  assert.equal(
    ok(await a.client.from("profiles").select("display_name").single())
      .display_name,
    "Сохранённое имя A",
  );
  assert.equal(
    ok(await a.client.from("targets").select("stocks").single()).stocks,
    20,
  );
  const otherBrowser = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  ok(
    await otherBrowser.auth.signInWithPassword({
      email: a.email,
      password: a.password,
    }),
  );
  assert.equal(
    ok(await otherBrowser.from("accounts").select("*").single()).cover_id,
    "rose",
  );
  ok(await otherBrowser.auth.signOut({ scope: "local" }));
  assert.equal(
    ok(await b.client.from("accounts").select("*").single()).cover_id,
    "teal-blue",
  );
  assert.equal(
    ok(await b.client.from("accounts").select("*").eq("id", accountsA[0].id))
      .length,
    0,
  );
  assert.equal(
    ok(
      await b.client
        .from("accounts")
        .update({ name: "Чужое" })
        .eq("id", accountsA[0].id)
        .select(),
    ).length,
    0,
  );
  assert(
    (await b.client.rpc("delete_account", { p_account_id: accountsA[0].id }))
      .error,
    "Чужое удаление должно быть запрещено",
  );
  const conv = ok(
    await a.client
      .from("conversations")
      .insert({ user_id: a.user.id, title: "Тест изоляции" })
      .select()
      .single(),
  );
  ok(
    await a.client.from("messages").insert({
      user_id: a.user.id,
      conversation_id: conv.id,
      role: "assistant",
      content: "Локальный тест",
      status: "local_demo",
      client_request_id: crypto.randomUUID(),
    }),
  );
  const note = ok(
    await a.client
      .from("diary_entries")
      .insert({ user_id: a.user.id, body: "Независимая проверочная запись" })
      .select()
      .single(),
  );
  assert.equal(
    ok(
      await b.client
        .from("messages")
        .select("*")
        .eq("conversation_id", conv.id),
    ).length,
    0,
  );
  assert.equal(
    ok(await b.client.from("diary_entries").select("*").eq("id", note.id))
      .length,
    0,
  );
  if (process.argv.includes("--integrations")) {
    const foreignAi = await b.client.functions.invoke("assistant", {
      body: {
        conversationId: conv.id,
        text: "Чужой диалог",
        client_request_id: crypto.randomUUID(),
      },
    });
    assert(foreignAi.error, "Чужой диалог должен быть запрещён");
  }
  const op = {
    account_id: accountsA[0].id,
    type: "DEPOSIT",
    secid: null,
    occurred_at: new Date().toISOString(),
    quantity: null,
    price_rub: null,
    amount_rub: "100",
    fee_rub: "0",
    note: "Проверка идемпотентности",
    mood: "сомневаюсь",
    client_request_id: crypto.randomUUID(),
  };
  const saved = await Promise.all(
    Array.from({ length: 3 }, () =>
      a.client.rpc("create_operation", { p_operation: op }).then(ok),
    ),
  );
  assert.equal(new Set(saved.map((o) => o.id)).size, 1);
  assert(saved.every((o) => o.mood === "сомневаюсь"));
  assert.equal(
    ok(
      await a.client
        .from("diary_entries")
        .select("mood")
        .eq("operation_id", saved[0].id)
        .single(),
    ).mood,
    "сомневаюсь",
  );
  assert.equal(ok(await a.client.from("operations").select("*")).length, 10);
  ok(await a.client.rpc("delete_account", { p_account_id: accountsA[0].id }));
  ok(await a.client.rpc("bootstrap_demo_user"));
  assert.equal(ok(await a.client.from("accounts").select("*")).length, 0);
  assert.equal(ok(await a.client.from("operations").select("*")).length, 0);
  assert.equal(ok(await a.client.from("diary_entries").select("*")).length, 1);
  ok(await a.client.auth.signOut());
  ok(
    await a.client.auth.signInWithPassword({
      email: a.email,
      password: a.password,
    }),
  );
  ok(await a.client.rpc("bootstrap_demo_user"));
  assert.equal(ok(await a.client.from("accounts").select("*")).length, 0);
  assert.equal(ok(await b.client.from("accounts").select("*")).length, 1);
  // These writes affect only the disposable user A created by this script.
  const nativeAccounts = ok(
    await a.client
      .from("accounts")
      .insert([
        {
          user_id: a.user.id,
          name: "SQL check USD",
          broker_label: "Тест",
          account_type: "currency",
          currency: "USD",
        },
        {
          user_id: a.user.id,
          name: "SQL check gold",
          broker_label: "Тест",
          account_type: "metal",
          metal_code: "XAU",
        },
        {
          user_id: a.user.id,
          name: "SQL check DFA",
          broker_label: "Тест",
          account_type: "smart",
        },
        {
          user_id: a.user.id,
          name: "SQL check PDS",
          broker_label: "Тест",
          account_type: "pds",
        },
      ])
      .select(),
  );
  const usd = nativeAccounts.find((x) => x.account_type === "currency");
  const native = (account, type, fields = {}) => ({
    account_id: account,
    type,
    private_asset_id: null,
    occurred_at: new Date().toISOString(),
    quantity: null,
    price_rub: null,
    amount_rub: null,
    fee_rub: "0",
    note: "Проверка native",
    mood: "по плану",
    client_request_id: crypto.randomUUID(),
    ...fields,
  });
  const nativeDeposit = native(usd.id, "DEPOSIT", {
    quantity: "100.00000001",
    user_id: b.user.id,
  });
  const nativeSaved = await Promise.all(
    Array.from({ length: 3 }, () =>
      a.client
        .rpc("save_asset_operation", {
          p_operation: nativeDeposit,
          p_operation_id: null,
        })
        .then(ok),
    ),
  );
  assert.equal(new Set(nativeSaved.map((x) => x.id)).size, 1);
  assert.equal(nativeSaved[0].quantity, "100.00000001");
  assert.equal(nativeSaved[0].user_id, a.user.id);
  const sales = await Promise.all(
    Array.from({ length: 2 }, () =>
      a.client.rpc("save_asset_operation", {
        p_operation: native(usd.id, "SELL", {
          quantity: "60",
          price_rub: "100",
        }),
        p_operation_id: null,
      }),
    ),
  );
  assert.equal(
    sales.filter((x) => !x.error).length,
    1,
    "Блокировка счёта должна предотвратить две продажи сверх остатка",
  );
  assert.equal(
    ok(
      await b.client
        .from("asset_operations_client")
        .select("*")
        .eq("account_id", usd.id),
    ).length,
    0,
  );
  assert(
    (
      await b.client.rpc("delete_asset_operation", {
        p_operation_id: nativeSaved[0].id,
      })
    ).error,
  );
  assert(
    (
      await a.client.rpc("delete_asset_operation", {
        p_operation_id: nativeSaved[0].id,
      })
    ).error,
    "Удаление раннего поступления должно отклоняться",
  );
  const smart = nativeAccounts.find((x) => x.account_type === "smart");
  const issue = ok(
    await a.client.rpc("save_private_asset", {
      p_asset: {
        account_id: smart.id,
        title: "Проверочный выпуск",
        issuer_name: "Проверочный эмитент",
        valuation_price_rub: "1000.12345678",
        valuation_as_of: new Date().toISOString().slice(0, 10),
        valuation_source: "Тест",
      },
    }),
  );
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(smart.id, "DEPOSIT", { amount_rub: "5000" }),
    }),
  );
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(smart.id, "BUY", {
        private_asset_id: issue.id,
        quantity: "1.5",
        price_rub: "1000",
      }),
    }),
  );
  assert.equal(
    ok(
      await b.client
        .from("private_assets_client")
        .select("*")
        .eq("id", issue.id),
    ).length,
    0,
  );
  const pdsAccount = nativeAccounts.find((x) => x.account_type === "pds");
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(pdsAccount.id, "DEPOSIT", { amount_rub: "36000" }),
    }),
  );
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(pdsAccount.id, "COFINANCING", {
        amount_rub: "12000",
      }),
    }),
  );
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(pdsAccount.id, "INVESTMENT_RESULT", {
        amount_rub: "-100",
      }),
    }),
  );
  const metal = nativeAccounts.find((x) => x.account_type === "metal");
  ok(
    await a.client.rpc("save_asset_operation", {
      p_operation: native(metal.id, "BUY", {
        quantity: "0.12345678",
        price_rub: "9000",
      }),
    }),
  );
  ok(await a.client.auth.signOut());
  ok(
    await a.client.auth.signInWithPassword({
      email: a.email,
      password: a.password,
    }),
  );
  assert.equal(
    ok(
      await a.client
        .from("asset_operations_client")
        .select("quantity")
        .eq("id", nativeSaved[0].id)
        .single(),
    ).quantity,
    "100.00000001",
  );
  for (const account of nativeAccounts)
    ok(await a.client.rpc("delete_account", { p_account_id: account.id }));
  assert.equal(
    ok(await a.client.from("asset_operations_client").select("*")).length,
    0,
  );
  assert.equal(
    ok(await a.client.from("private_assets_client").select("*")).length,
    0,
  );
  ok(await a.client.rpc("bootstrap_demo_user"));
  assert.equal(ok(await a.client.from("accounts").select("*")).length, 0);
  console.log(
    "PASS: валюта, граммы, ЦФА и ПДС; дробная точность, RLS новых таблиц, повторный вход, сериализация продаж и каскадное удаление.",
  );
  const allClasses = [
    "bonds",
    "stocks",
    "funds",
    "cash",
    "currency",
    "metals",
    "pds",
    "dfa",
  ];
  const savedGoals = ok(await a.client.from("targets").select("*").single());
  const threeGoals = {
    bonds: 60,
    stocks: 20,
    funds: 20,
    cash: 0,
    currency: 0,
    metals: 0,
    pds: 0,
    dfa: 0,
  };
  assert(
    (
      await a.client.rpc("save_goal_preferences", {
        p_classes: [],
        p_targets: threeGoals,
      })
    ).error,
  );
  ok(
    await a.client.rpc("save_goal_preferences", {
      p_classes: ["bonds", "stocks", "funds"],
      p_targets: threeGoals,
    }),
  );
  ok(await a.client.auth.signOut());
  ok(
    await a.client.auth.signInWithPassword({
      email: a.email,
      password: a.password,
    }),
  );
  assert.deepEqual(
    ok(await a.client.from("settings").select("goal_classes").single())
      .goal_classes,
    ["bonds", "stocks", "funds"],
  );
  assert.deepEqual(
    ok(await b.client.from("settings").select("goal_classes").single())
      .goal_classes,
    allClasses,
  );
  assert(
    (
      await a.client
        .from("settings")
        .update({ goal_classes: allClasses })
        .eq("user_id", a.user.id)
    ).error,
  );
  assert(
    (
      await a.client.rpc("save_goal_preferences", {
        p_classes: ["bonds"],
        p_targets: { ...threeGoals, bonds: 95, stocks: 0, funds: 0 },
      })
    ).error,
  );
  assert.deepEqual(
    ok(await a.client.from("settings").select("goal_classes").single())
      .goal_classes,
    ["bonds", "stocks", "funds"],
  );
  ok(
    await a.client.rpc("save_goal_preferences", {
      p_classes: allClasses,
      p_targets: savedGoals,
    }),
  );
  console.log(
    "PASS: классы целей / доли сохраняются вместе, переживают повторный вход и изолированы.",
  );
  console.log(
    "PASS: реальные signup/session, параллельный seed, идемпотентные операции, RLS двух пользователей, удаление последнего счёта и повторный вход.",
  );
  console.log(
    "PASS: имя, цели и обложка сохраняются после повторного входа и доступны из отдельного клиента.",
  );
  if (process.argv.includes("--integrations")) {
    const market = await a.client.functions.invoke("market-data", {
      body: {
        secids: ["SBER", "LQDT", "SU26238RMFS4"],
        currencies: ["USD"],
        metals: ["XAU"],
      },
    });
    if (
      market.error ||
      market.data?.errors?.length ||
      market.data?.quotes?.some((q) => q.priceRub === null)
    )
      console.log(
        "НЕ ПРОВЕРЕНО: реальные котировки MOEX; проверьте ответ market-data и сеть.",
      );
    else console.log("PASS: market-data вернул три нормализованные котировки.");
    if (
      market.data?.referenceQuotes?.length === 2 &&
      !market.data?.errors?.some((e) => /ЦБ/.test(e))
    )
      console.log("PASS: market-data вернул USD и XAU из ЦБ РФ.");
    else console.log("НЕ ПРОВЕРЕНО: справочные цены ЦБ из Edge Runtime.");
    const noAuth = await fetch(url + "/functions/v1/market-data", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ secids: ["SBER"] }),
    });
    assert.equal(noAuth.status, 401);
    console.log(
      "PASS: вызов Edge Function без пользовательской сессии отклонён.",
    );
    console.log(
      "DeepSeek не проверялся: отправьте вопрос из UI после настройки серверного ключа.",
    );
  }
} catch (error) {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
} finally {
  for (const { client, email } of clients) {
    try {
      const accounts = ok(await client.from("accounts").select("id"));
      for (const a of accounts)
        ok(await client.rpc("delete_account", { p_account_id: a.id }));
      await client
        .from("conversations")
        .delete()
        .eq("user_id", (await client.auth.getUser()).data.user?.id);
      await client.auth.signOut();
    } catch {
      /* Do not hide the original failure. */
    }
    console.log(
      "Удалите технического пользователя в Supabase Authentication → Users:",
      email,
    );
  }
}
