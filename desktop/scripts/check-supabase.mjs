// Read-only: no migrations, users, accounts, passwords or data are changed.
import {
  localSupabaseConfig,
  publicAuthSettings,
} from "./lib/supabase-check.mjs";
try {
  const config = localSupabaseConfig();
  console.log(
    "PASS: две клиентские переменные заполнены, серверный секрет не используется.",
  );
  const settings = await publicAuthSettings(config);
  console.log(
    "PASS: Supabase доступен, email/password и регистрация включены, Confirm email выключен.",
  );
  console.log(JSON.stringify(settings));
  console.log(
    "Это проверка настройки. Регистрация и изоляция ещё требуют npm.cmd run test:cloud.",
  );
} catch (error) {
  console.error("НЕ ПРОВЕРЕНО:", error.message);
  process.exitCode = 2;
}
