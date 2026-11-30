import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { X, Plus, Sparkles } from "lucide-react";
import { useApp } from "../store";
import { num, rub } from "../lib/finance";
import type { AssetClass } from "../types";
export const classNames: Record<AssetClass, string> = {
  bonds: "Облигации",
  stocks: "Акции",
  funds: "Фонды",
  cash: "Деньги",
};
export const classColors: Record<AssetClass, string> = {
  bonds: "#4d78ff",
  stocks: "#dc8b00",
  funds: "#9055ff",
  cash: "#ed407b",
};
export const classes: AssetClass[] = ["bonds", "stocks", "funds", "cash"];
export function Card({
  children,
  className = "",
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={`card ${className}`} {...props}>
      {children}
    </section>
  );
}
export function Title({
  title,
  eyebrow,
  children,
  subtitle = false,
  leading,
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
  subtitle?: boolean;
  leading?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="title-content">
        {leading}
        <div>
          {eyebrow && !subtitle && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
          {eyebrow && subtitle && (
            <div className="eyebrow subtitle">{eyebrow}</div>
          )}
        </div>
      </div>
      <div className="actions">{children}</div>
    </header>
  );
}
export function Btn({
  children,
  primary = false,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      className={`btn ${primary ? "primary" : ""} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
export function Go({
  to,
  children,
  primary = false,
  className = "",
}: {
  to: string;
  children: ReactNode;
  primary?: boolean;
  className?: string;
}) {
  return (
    <Link className={`btn ${primary ? "primary" : ""} ${className}`} to={to}>
      {children}
    </Link>
  );
}
export function NewOperation() {
  return (
    <Go to="/operations/new" primary>
      <Plus size={15} />
      Новая операция
    </Go>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function ErrorBox({
  children,
  retry,
}: {
  children: ReactNode;
  retry?: () => void;
}) {
  if (!children) return null;
  return (
    <div role="alert" className="error-box">
      {children}
      {retry && <Btn onClick={retry}>Повторить</Btn>}
    </div>
  );
}
export function Empty({
  title = "Пока ничего нет",
  text = "Добавьте данные, чтобы увидеть результат.",
  children,
}: {
  title?: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Sparkles size={30} />
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    const node = ref.current;
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="modal-title"
    >
      <div className="modal-heading">
        <h2 id="modal-title">{title}</h2>
        <button
          className="icon-btn"
          aria-label="Закрыть окно"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Stat({
  label,
  value,
  positive = false,
  negative = false,
  children,
}: {
  label: string;
  value: ReactNode;
  positive?: boolean;
  negative?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card className="stat">
      <div className="muted small">{label}</div>
      <strong className={positive ? "positive" : negative ? "negative" : ""}>
        {value}
      </strong>
      {children}
    </Card>
  );
}
export function Progress({
  value,
  color = "#4d78ff",
  target,
}: {
  value: number;
  color?: string;
  target?: number;
}) {
  return (
    <div className="progress">
      <span
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          background: color,
        }}
      />
      {target !== undefined && <i style={{ left: `${target}%` }} />}
    </div>
  );
}
export function QuoteStatus({
  secid,
  compact = false,
}: {
  secid?: string;
  compact?: boolean;
}) {
  const { preview, quotes, quoteError, refreshing, refreshQuotes } = useApp();
  const values = secid
    ? [quotes[secid]].filter(Boolean)
    : Object.values(quotes);
  const latest = values.find((q) => q.quoteTime)?.quoteTime;
  const fetched = values.find((q) => q.fetchedAt)?.fetchedAt;
  return (
    <div className="quote-status">
      <span className={quoteError ? "warning" : ""}>
        {refreshing
          ? "Обновляем цены…"
          : preview
            ? "Демонстрационные цены"
            : values.some((q) => q.priceRub !== null)
              ? values.some((q) => q.stale)
                ? compact
                  ? "MOEX · устарела"
                  : "MOEX · цены устарели"
                : compact
                  ? "MOEX"
                  : "MOEX · задержка до 15 мин"
              : "Нет котировок"}
        {latest &&
          (latest.length === 10
            ? ` · закрытие ${new Date(latest).toLocaleDateString("ru-RU")}`
            : ` · цена ${new Date(latest).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" })} мск`)}
      </span>
      {fetched && !preview && !compact && (
        <span>
          Загружено {new Date(fetched).toLocaleTimeString("ru-RU")} ·{" "}
          {values.some((q) => q.priceStatus === "previous_close")
            ? "есть цены закрытия"
            : ""}
        </span>
      )}
      {quoteError && (
        <button
          onClick={() => void refreshQuotes()}
          className="text-btn warning"
          title={quoteError}
        >
          Ошибка источника · повторить
        </button>
      )}
    </div>
  );
}
export const pct = (value: unknown) => num(Number(value), 1) + " %";
export function Definition({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="definition">
      <span className="muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}
export function Money({ value }: { value: number | string }) {
  return <span>{rub(value)}</span>;
}
