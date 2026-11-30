import { useEffect } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { Sun, Moon } from "lucide-react";
import { useApp } from "../store";
import { Btn, Card, ErrorBox, QuoteStatus } from "./ui";
const nav = [
  ["/overview", "Обзор"],
  ["/assistant", "AI-ассистент"],
  ["/portfolio", "Портфель"],
  ["/operations", "Операции"],
  ["/accounts", "Счета"],
  ["/goals", "Цели"],
  ["/risk-profile", "Риск-профиль"],
  ["/diary", "Дневник"],
  ["/notifications", "Уведомления"],
  ["/settings", "Настройки"],
  ["/profile", "Профиль"],
];
export function Brand() {
  return (
    <div className="brand">
      <img src="/logo.svg" alt="" />
      <strong>Arcwise</strong>
    </div>
  );
}
export function AppLayout() {
  const app = useApp();
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  if (!app.ready)
    return (
      <div className="loading-screen">
        <Brand />
        <p>Открываем ваш портфель…</p>
      </div>
    );
  if (!app.user && !app.preview)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  return (
    <div
      className={`app-shell ${location.pathname.startsWith("/assistant") ? "app-shell--chat" : ""}`}
    >
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Разделы приложения">
          {nav.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                isActive ||
                (to === "/portfolio" &&
                  location.pathname.startsWith("/securities")) ||
                (to === "/profile" && location.pathname === "/plans")
                  ? "active"
                  : ""
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="theme-switch" aria-label="Тема">
            <button
              className={app.theme === "light" ? "active" : ""}
              onClick={() => {
                void app
                  .saveSection("settings", {
                    ...app.data.settings,
                    theme: "light",
                  })
                  .catch((e) =>
                    app.setToast("Тема не сохранена: " + e.message),
                  );
              }}
            >
              <Sun size={14} />
              Светлая
            </button>
            <button
              className={app.theme === "dark" ? "active" : ""}
              onClick={() => {
                void app
                  .saveSection("settings", {
                    ...app.data.settings,
                    theme: "dark",
                  })
                  .catch((e) =>
                    app.setToast("Тема не сохранена: " + e.message),
                  );
              }}
            >
              <Moon size={14} />
              Тёмная
            </button>
          </div>
          <QuoteStatus compact />
          <div className="server-caption">
            {app.preview ? "Локально · без облака" : "Хранение: Supabase"}
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="app-container">
          <ErrorBox retry={() => void app.reload()}>{app.error}</ErrorBox>
          {app.error && !app.preview ? (
            <Card>
              <h2>Личные данные не загружены</h2>
              <p>
                Проверьте миграции и соединение с Supabase, затем повторите
                запрос.
              </p>
              <Btn
                onClick={() =>
                  void app.logout().catch((e) => app.setToast(e.message))
                }
              >
                Выйти из аккаунта
              </Btn>
            </Card>
          ) : (
            <Outlet />
          )}
        </div>
      </main>
      {app.toast && (
        <div className="toast" role="status">
          {app.toast}
        </div>
      )}
    </div>
  );
}
