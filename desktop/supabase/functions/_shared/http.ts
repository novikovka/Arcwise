import { createClient } from "@supabase/supabase-js";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function cors(req: Request) {
  const allowed = (
    Deno.env.get("APP_ORIGINS") ?? "http://localhost:5173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = req.headers.get("origin");
  if (origin && !allowed.includes(origin))
    throw new HttpError(403, "Этот origin не разрешён в APP_ORIGINS");
  return {
    "Access-Control-Allow-Origin":
      origin ?? allowed[0] ?? "http://localhost:5173",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}
export function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
export async function authenticate(req: Request) {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer "))
    throw new HttpError(401, "Требуется действующая сессия");
  const url = Deno.env.get("SUPABASE_URL")!,
    key = Deno.env.get("SUPABASE_ANON_KEY")!;
  const db = createClient(url, key, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(authorization.slice(7));
  if (error || !data.user)
    throw new HttpError(401, "Сессия недействительна. Войдите снова.");
  return { db, user: data.user };
}
export function admin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export async function readBody(req: Request) {
  if (req.method !== "POST") throw new HttpError(405, "Используйте POST");
  const text = await req.text();
  if (text.length > 16000) throw new HttpError(413, "Слишком большой запрос");
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Некорректный JSON");
  }
}
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export async function handle(
  req: Request,
  handler: (headers: Record<string, string>) => Promise<Response>,
) {
  let headers: Record<string, string> = {};
  try {
    headers = cors(req);
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    return await handler(headers);
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Ошибка сервера" },
      e instanceof HttpError ? e.status : 500,
      headers,
    );
  }
}
