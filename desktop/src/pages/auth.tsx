import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useApp, message } from "../store";
import { supabase, supabaseConfig } from "../lib/supabase";
import { Brand } from "../components/AppLayout";
import { ValueChart } from "../components/charts";
import { Btn, ErrorBox, Field, Go, Modal } from "../components/ui";
export function Auth({ register = false }: { register?: boolean }) {
  const app = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState<"password" | "demo" | null>(null);
  const [submitted, setSubmitted] = useState(false);
  if (app.ready && app.user)
    return (
      <Navigate
        to={(location.state as { from?: string })?.from ?? "/overview"}
        replace
      />
    );
  return (
    <div className="auth-page">
      <Btn
        className="auth-theme"
        onClick={() =>
          app.applyTheme(
            document.documentElement.dataset.theme === "dark"
              ? "light"
              : "dark",
          )
        }
      >
        {app.theme === "dark" ? "☀ Светлая тема" : "Тёмная тема"}
      </Btn>
      <div className={`auth-card card ${register ? "registration" : ""}`}>
        <section className="auth-story">
          <Brand />
          <h2>
            Ассистент
            <br />
            частного инвестора
          </h2>
          <p className="muted">
            Следите за портфелем, замечайте отклонения от целей и разбирайтесь в
            причинах вместе с AI-ассистентом.
          </p>
          <ValueChart compact />
          <small className="muted">
            Ваши счета. Ваши цели. Понятная картина.
          </small>
        </section>
        <section className="auth-form">
          <h1>{register ? "Создать аккаунт" : "Вход в аккаунт"}</h1>
          <p className="muted">
            {register
              ? "Ваш личный тестовый портфель появится после регистрации."
              : "Войдите, чтобы открыть свой портфель."}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (register && password !== repeat)
                  throw new Error("Пароли не совпадают");
                if (register && !name.trim()) throw new Error("Введите имя");
                if (!supabase)
                  throw new Error(
                    supabaseConfig.issue ?? "Регистрация ещё не подключена",
                  );
                const result = register
                  ? await supabase.auth.signUp({
                      email: email.trim(),
                      password,
                      options: {
                        data: {
                          display_name: name.trim(),
                          nickname: nickname.trim(),
                        },
                      },
                    })
                  : await supabase.auth.signInWithPassword({
                      email: email.trim(),
                      password,
                    });
                if (result.error) throw result.error;
                if (!result.data.session)
                  throw new Error(
                    "Сессия не создана. В Supabase Authentication отключите Confirm email, затем войдите в аккаунт.",
                  );
                setSubmitted(true);
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {supabaseConfig.issue && (
              <div className="connection-notice">
                <b>Регистрация ещё не подключена</b>
                <p>
                  Для настоящих аккаунтов нужна облачная база Supabase.
                  Локальный просмотр не создаёт учётную запись.
                </p>
                <details>
                  <summary>Что нужно настроить владельцу сайта</summary>
                  <p>{supabaseConfig.issue}</p>
                </details>
              </div>
            )}
            {register && (
              <div className="grid two">
                <Field label="Имя">
                  <input
                    autoComplete="name"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field label="Никнейм">
                  <input
                    autoComplete="username"
                    required
                    minLength={2}
                    maxLength={40}
                    pattern="[A-Za-z0-9_]+"
                    title="Латинские буквы, цифры, подчёркивание"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                  />
                </Field>
              </div>
            )}
            <Field label="Электронная почта">
              <input
                autoComplete="email"
                type="email"
                required
                maxLength={254}
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Пароль">
              <div className="password-control">
                <input
                  autoComplete={register ? "new-password" : "current-password"}
                  type={show ? "text" : "password"}
                  minLength={8}
                  maxLength={72}
                  required
                  placeholder={
                    register ? "Не менее 8 символов" : "Введите пароль"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => setShow(!show)}
                >
                  {show ? "Скрыть" : "Показать"}
                </button>
              </div>
            </Field>
            {register && (
              <Field label="Повторите пароль">
                <input
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                />
              </Field>
            )}
            {!register && (
              <button
                type="button"
                className="text-btn forgot"
                onClick={() => setInfo("password")}
              >
                Забыли пароль?
              </button>
            )}
            <ErrorBox>{error}</ErrorBox>
            <Btn
              primary
              className="full auth-submit"
              type="submit"
              disabled={busy || submitted}
            >
              {submitted
                ? "Открываем личный портфель…"
                : busy
                  ? "Подождите…"
                  : register
                    ? "Создать аккаунт"
                    : "Войти"}
            </Btn>
          </form>
          <div className="auth-links">
            <Go className="text-link" to={register ? "/login" : "/register"}>
              {register ? "Уже есть аккаунт? Войти" : "Создать аккаунт"}
            </Go>
            <button className="text-btn" onClick={() => setInfo("demo")}>
              Заполнить демоданные
            </button>
          </div>
          {supabaseConfig.empty && (
            <div className="preview-entry">
              <Btn
                className="full"
                onClick={() => {
                  app.enterPreview();
                  navigate("/overview");
                }}
              >
                Открыть локальный просмотр
              </Btn>
              <small className="muted">
                Демонстрация без авторизации. Данные только в этом браузере.
              </small>
            </div>
          )}
        </section>
      </div>
      {info && (
        <Modal
          title={
            info === "password"
              ? "Восстановление пароля"
              : "Персональный тестовый счёт"
          }
          onClose={() => setInfo(null)}
        >
          <p>
            {info === "password"
              ? "Восстановление пароля недоступно в текущем прототипе. Письмо не отправлено."
              : "Создайте собственный аккаунт: после регистрации приложение один раз добавит один личный тестовый счёт, 8 позиций и учебные операции. Общих логина и пароля нет."}
          </p>
          <Btn
            primary
            className="full"
            onClick={() => {
              setInfo(null);
              if (info === "demo") navigate("/register");
            }}
          >
            {info === "demo" ? "Перейти к регистрации" : "Понятно"}
          </Btn>
        </Modal>
      )}
    </div>
  );
}
