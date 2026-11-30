import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import {
  readSupabaseConfig,
  isPrivilegedKey,
} from "../src/lib/supabase-config";
import { observeAuth, type AuthSource } from "../src/lib/auth-session";
const user = (id: string) => ({ id }) as User;
const jwt = (role: string) =>
  "eyJhbGciOiJIUzI1NiJ9." + btoa(JSON.stringify({ role })) + ".signature";
describe("Конфигурация настоящего Supabase", () => {
  it("build guard обнаруживает секрет даже при пустом URL", () => {
    expect(isPrivilegedKey("sb_secret_fake_for_test")).toBe(true);
    expect(isPrivilegedKey(jwt("service_role"))).toBe(true);
    expect(isPrivilegedKey(jwt("anon"))).toBe(false);
    expect(isPrivilegedKey("sb_publishable_test")).toBe(false);
  });
  it("без двух значений реальное подключение не объявляется настроенным", () => {
    const c = readSupabaseConfig("", "");
    expect(c.configured).toBe(false);
    expect(c.empty).toBe(true);
    expect(c.issue).toContain("VITE_SUPABASE_URL");
  });
  it("не допускает частичную конфигурацию и неправильный URL", () => {
    expect(readSupabaseConfig("https://test.supabase.co", "").configured).toBe(
      false,
    );
    for (const url of [
      "не адрес",
      "http://external.example",
      "https://test.supabase.co/rest/v1",
      "https://user:pass@test.supabase.co",
    ])
      expect(readSupabaseConfig(url, "sb_publishable_test").configured).toBe(
        false,
      );
  });
  it("отклоняет секрет и service_role JWT, допускает publishable и старый anon", () => {
    for (const key of [
      "sb_secret_test",
      jwt("service_role"),
      "случайная строка",
    ])
      expect(
        readSupabaseConfig("https://test.supabase.co", key).configured,
      ).toBe(false);
    for (const key of ["sb_publishable_test", jwt("anon")])
      expect(
        readSupabaseConfig("https://test.supabase.co/", key).configured,
      ).toBe(true);
  });
  it("разрешает локальный Supabase и нормализует пробелы/слеш", () => {
    const c = readSupabaseConfig(
      " http://127.0.0.1:54321/ ",
      " sb_publishable_test ",
    );
    expect(c.configured).toBe(true);
    expect(c.url).toBe("http://127.0.0.1:54321");
  });
});
function source() {
  let callback: Parameters<AuthSource["onAuthStateChange"]>[0] = () => {};
  let resolve!: (value: Awaited<ReturnType<AuthSource["getSession"]>>) => void;
  const unsubscribe = vi.fn();
  const auth: AuthSource = {
    getSession: () =>
      new Promise((done) => {
        resolve = done;
      }),
    onAuthStateChange: (cb) => {
      callback = cb;
      return { data: { subscription: { unsubscribe } } };
    },
  };
  return {
    auth,
    emit: (u: User | null, event = "SIGNED_IN") =>
      callback(event, u ? { user: u } : null),
    resolve: (u: User | null) =>
      resolve({ data: { session: u ? { user: u } : null }, error: null }),
    unsubscribe,
  };
}
afterEach(() => {
  vi.useRealTimers();
});
describe("События сессии (имитация SDK, не облачная Auth)", () => {
  it("устаревший пустой getSession не отменяет новый вход", async () => {
    vi.useFakeTimers();
    const s = source(),
      receive = vi.fn();
    const stop = observeAuth(s.auth, receive, vi.fn());
    s.emit(user("a"));
    s.resolve(null);
    await vi.runAllTimersAsync();
    expect(receive.mock.calls).toEqual([[user("a")]]);
    stop();
  });
  it("после выхода поздний getSession не возвращает прежнего пользователя", async () => {
    vi.useFakeTimers();
    const s = source(),
      receive = vi.fn();
    const stop = observeAuth(s.auth, receive, vi.fn());
    s.emit(null, "SIGNED_OUT");
    s.resolve(user("a"));
    await vi.runAllTimersAsync();
    expect(receive.mock.calls).toEqual([[null]]);
    stop();
  });
  it("быстрая смена A → B публикует только последнюю сессию", async () => {
    vi.useFakeTimers();
    const s = source(),
      receive = vi.fn();
    const stop = observeAuth(s.auth, receive, vi.fn());
    s.emit(user("a"));
    s.emit(user("b"));
    await vi.runAllTimersAsync();
    expect(receive.mock.calls).toEqual([[user("b")]]);
    stop();
  });
  it("unmount отменяет отложенные callbacks и StrictMode может восстановить сессию заново", async () => {
    vi.useFakeTimers();
    const s = source(),
      receive = vi.fn();
    const stop = observeAuth(s.auth, receive, vi.fn());
    s.emit(user("a"));
    stop();
    s.resolve(user("a"));
    await vi.runAllTimersAsync();
    expect(receive).not.toHaveBeenCalled();
    expect(s.unsubscribe).toHaveBeenCalledOnce();
    const again = source();
    const close = observeAuth(again.auth, receive, vi.fn());
    again.resolve(user("a"));
    await vi.runAllTimersAsync();
    expect(receive).toHaveBeenCalledWith(user("a"));
    close();
  });
});
