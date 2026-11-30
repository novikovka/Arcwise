import { Component, type ErrorInfo, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Btn, Go } from "./components/ui";
import { Overview, Portfolio, Security } from "./pages/portfolio";
import { Accounts, OperationForm, Operations } from "./pages/operations";
import { Goals, RiskProfile } from "./pages/planning";
import {
  Diary,
  Notifications,
  Profile,
  Plans,
  SettingsPage,
} from "./pages/personal";
import { Assistant } from "./pages/assistant";
import { Auth } from "./pages/auth";
import { AppLayout, Brand } from "./components/AppLayout";
class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Ошибка интерфейса", error.message, info.componentStack);
  }
  render() {
    return this.state.error ? (
      <div className="loading-screen">
        <Brand />
        <h1>Не удалось открыть экран</h1>
        <Btn primary onClick={() => location.reload()}>
          Перезагрузить
        </Btn>
      </div>
    ) : (
      this.props.children
    );
  }
}
function OperationRoute() {
  const location = useLocation();
  return <OperationForm key={location.pathname} />;
}
export default function App() {
  return (
    <Boundary>
      <Routes>
        <Route path="/login" element={<Auth />} />
        <Route path="/register" element={<Auth register />} />
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/overview" replace />} />
          <Route path="overview" element={<Overview />} />
          <Route path="portfolio" element={<Portfolio />} />
          <Route path="securities/:secid" element={<Security />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="assistant/:id" element={<Assistant />} />
          <Route path="operations" element={<Operations />} />
          <Route path="operations/new" element={<OperationRoute />} />
          <Route path="operations/:id/edit" element={<OperationRoute />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="goals" element={<Goals />} />
          <Route path="risk-profile" element={<RiskProfile />} />
          <Route path="diary" element={<Diary />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="profile" element={<Profile />} />
          <Route path="plans" element={<Plans />} />
        </Route>
        <Route
          path="*"
          element={
            <div className="loading-screen">
              <Brand />
              <h1>404 · Страница не найдена</h1>
              <Go primary to="/overview">
                В обзор
              </Go>
            </div>
          }
        />
      </Routes>
    </Boundary>
  );
}
