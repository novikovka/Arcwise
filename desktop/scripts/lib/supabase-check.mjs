import { readSupabaseConfig } from "../../src/lib/supabase-config.ts";
export function localSupabaseConfig() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* Environment variables may be supplied by CI. */
  }
  const config = readSupabaseConfig(
    process.env.VITE_SUPABASE_URL,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!config.configured) throw new Error(config.issue);
  return config;
}
export async function publicAuthSettings({ url, key }) {
  const response = await fetch(url + "/auth/v1/settings", {
    headers: { apikey: key },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(
      `Supabase Auth недоступен: HTTP ${response.status}. Проверьте адрес проекта, publishable key и что проект не приостановлен.`,
    );
  const settings = await response.json();
  if (settings.disable_signup === true)
    throw new Error(
      "В Supabase запрещена регистрация. В Authentication → Sign In / Providers разрешите регистрацию новых пользователей.",
    );
  if (settings.external?.email !== true)
    throw new Error(
      "В Supabase не включён Email provider. В Authentication → Sign In / Providers включите Email.",
    );
  if (settings.mailer_autoconfirm !== true)
    throw new Error(
      "В Supabase включено подтверждение почты. Откройте Authentication → Sign In / Providers → Email, выключите Confirm email и сохраните. Тестовые пользователи пока не создавались.",
    );
  return {
    signupEnabled: true,
    emailPasswordEnabled: true,
    confirmEmailDisabled: true,
  };
}
