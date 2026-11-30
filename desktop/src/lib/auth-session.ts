import type { User } from "@supabase/supabase-js";
type Session = { user: User };
export interface AuthSource {
  getSession: () => Promise<{
    data: { session: Session | null };
    error: { message: string } | null;
  }>;
  onAuthStateChange: (
    callback: (event: string, session: Session | null) => void,
  ) => { data: { subscription: { unsubscribe: () => void } } };
}
// Auth callbacks stay synchronous: Supabase methods are invoked outside its session lock.
// An older getSession result must never overwrite a newer SIGNED_IN / SIGNED_OUT event.
export function observeAuth(
  auth: AuthSource,
  onSession: (user: User | null) => Promise<void> | void,
  onError: (error: unknown) => void,
) {
  let disposed = false,
    version = 0;
  const pending = new Set<ReturnType<typeof setTimeout>>();
  const publish = (user: User | null, revision: number) => {
    const timer = setTimeout(() => {
      pending.delete(timer);
      if (disposed || revision !== version) return;
      void Promise.resolve(onSession(user)).catch(onError);
    }, 0);
    pending.add(timer);
  };
  const snapshotVersion = version;
  const {
    data: { subscription },
  } = auth.onAuthStateChange((_event, session) => {
    publish(session?.user ?? null, ++version);
  });
  void auth
    .getSession()
    .then((result) => {
      if (disposed || version !== snapshotVersion) return;
      if (result.error) {
        onError(result.error);
        return;
      }
      publish(result.data.session?.user ?? null, version);
    })
    .catch((error) => {
      if (!disposed && version === snapshotVersion) onError(error);
    });
  return () => {
    disposed = true;
    version++;
    subscription.unsubscribe();
    for (const timer of pending) clearTimeout(timer);
    pending.clear();
  };
}
export function dataAccessError(error: unknown): Error {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(code))
    return new Error(
      "В Supabase не установлена часть схемы Arcwise. Не пересоздавайте базу: проверьте ещё не применённые миграции, включая 202611300002_multi_asset.sql, по инструкции подключения.",
    );
  if (code === "42501")
    return new Error(
      "Supabase отклонил доступ к личным данным. Проверьте RLS и права authenticated; не отключайте защиту таблиц.",
    );
  return error instanceof Error
    ? error
    : new Error(
        error && typeof error === "object" && "message" in error
          ? String(error.message)
          : "Не удалось загрузить личные данные. Повторите запрос.",
      );
}
