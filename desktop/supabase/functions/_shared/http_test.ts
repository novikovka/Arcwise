import { authenticate, handle, json, readBody } from "./http.ts";
const assert = (condition: boolean) => {
  if (!condition) throw new Error("Assertion failed");
};
Deno.test("OPTIONS / CORS allows only configured origins", async () => {
  Deno.env.set("APP_ORIGINS", "http://localhost:5173");
  const good = await handle(
    new Request("https://test.local", {
      method: "OPTIONS",
      headers: { origin: "http://localhost:5173" },
    }),
    async (h) => json({ ok: true }, 200, h),
  );
  assert(good.status === 204);
  assert(
    good.headers.get("Access-Control-Allow-Origin") === "http://localhost:5173",
  );
  const bad = await handle(
    new Request("https://test.local", {
      method: "OPTIONS",
      headers: { origin: "https://foreign.example" },
    }),
    async (h) => json({ ok: true }, 200, h),
  );
  assert(bad.status === 403);
});
Deno.test(
  "missing / non-Bearer authorization is 401, no upstream call",
  async () => {
    for (const authorization of ["", "Basic invalid"]) {
      const response = await handle(
        new Request("https://test.local", {
          method: "POST",
          headers: { authorization },
        }),
        async (h) => {
          await authenticate(
            new Request("https://test.local", { headers: { authorization } }),
          );
          return json({ ok: true }, 200, h);
        },
      );
      assert(response.status === 401);
    }
  },
);
Deno.test("body: method, malformed JSON and size are rejected", async () => {
  for (const [request, status] of [
    [new Request("https://test.local"), 405],
    [
      new Request("https://test.local", { method: "POST", body: "invalid" }),
      400,
    ],
    [
      new Request("https://test.local", {
        method: "POST",
        body: "a".repeat(16001),
      }),
      413,
    ],
  ] as const) {
    const response = await handle(request, async (h) =>
      json(await readBody(request), 200, h),
    );
    assert(response.status === status);
  }
});
