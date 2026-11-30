export interface SupabaseConfig {
  url: string;
  key: string;
  configured: boolean;
  issue: string | null;
  empty: boolean;
}
export function isPrivilegedKey(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const key = value.trim();
  if (key.startsWith("sb_secret_") || key.startsWith("sk-")) return true;
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return false;
    const claims = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return typeof claims.role === "string" && claims.role !== "anon";
  } catch {
    return false;
  }
}
export function readSupabaseConfig(
  rawUrl: unknown,
  rawKey: unknown,
): SupabaseConfig {
  const url =
    typeof rawUrl === "string" ? rawUrl.trim().replace(/\/+$/, "") : "";
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  const empty = !url && !key;
  let issue: string | null = null;
  if (!url || !key)
    issue =
      "Для настоящей регистрации нужно подключить Supabase: заполнить VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY в .env.local, затем перезапустить приложение.";
  else {
    try {
      const parsed = new URL(url);
      if (
        parsed.protocol !== "https:" &&
        !(
          parsed.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
        )
      )
        throw new Error();
      if (
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        parsed.pathname !== "/"
      )
        throw new Error();
    } catch {
      issue =
        "VITE_SUPABASE_URL должен содержать адрес проекта Supabase, например https://PROJECT.supabase.co, без пути /rest/v1 или /auth/v1.";
    }
    if (key.startsWith("sb_secret_") || key.startsWith("sk-"))
      issue =
        "В клиентских переменных указан серверный секрет. Удалите его из .env.local и используйте только publishable key или старый anon key.";
    else if (!key.startsWith("sb_publishable_")) {
      try {
        const parts = key.split(".");
        if (parts.length !== 3) throw new Error();
        const claims = JSON.parse(
          atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")),
        );
        if (claims.role !== "anon") throw new Error();
      } catch {
        issue =
          "VITE_SUPABASE_PUBLISHABLE_KEY должен содержать publishable key проекта (sb_publishable_…) или старый anon key. Service role key использовать нельзя.";
      }
    }
  }
  return { url, key, configured: !issue, issue, empty };
}
