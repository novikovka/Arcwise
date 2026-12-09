import { portfolioPerformance } from "../lib/performance";
import { combinedPortfolio } from "../lib/asset-finance";
import { ExtraPositions, PrivateAssets } from "./assets";
import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { RefreshCw, Sparkles } from "lucide-react";
import { useApp, message } from "../store";
import { rub, num } from "../lib/finance";
import {
  Btn,
  Card,
  classes,
  classColors,
  classNames,
  Definition,
  Empty,
  ErrorBox,
  Go,
  NewOperation,
  Progress,
  QuoteStatus,
  Stat,
  Title,
} from "../components/ui";
import { SecurityChart, Structure, ValueChart } from "../components/charts";
import { supabase } from "../lib/supabase";

export function usePortfolio(account?: string) {
  const { data, quotes, referenceQuotes } = useApp();
  return combinedPortfolio(
    account
      ? data.operations.filter((o) => o.account_id === account)
      : data.operations,
    data.instruments,
    quotes,
    account ? data.accounts.filter((a) => a.id === account) : data.accounts,
    data.asset_operations,
    data.private_assets,
    referenceQuotes,
  );
}
function Attention() {
  const { data } = useApp();
  const p = usePortfolio();
  const losers = p.positions.filter((p) => p.percent?.lt(-10));
  return (
    <Card className="attention">
      <h2>Требует внимания</h2>
      {losers.map((p) => (
        <Link key={p.secid} to={`/securities/${p.secid}`}>
          <b className="negative">
            {p.instrument?.title} {num(p.percent)} %
          </b>{" "}
          · Почему упал?
        </Link>
      ))}
      <Link to="/goals">Сравнить структуру с целями</Link>
      <p className="muted small">
        Календарь купонов не подключён. Будущие выплаты не рассчитаны.
      </p>
      {!data.accounts.length && (
        <Go to="/accounts" primary>
          Создать первый счёт
        </Go>
      )}
    </Card>
  );
}
export function Overview() {
  const {
    data,
    refreshQuotes,
    refreshing,
    quotes,
    preview,
    quoteError,
    referenceQuotes,
  } = useApp();
  const fetched = Object.values(quotes)
    .map((q) => Date.parse(q.fetchedAt))
    .filter(Number.isFinite);
  const updatedAt = fetched.length
    ? new Date(Math.max(...fetched)).toLocaleTimeString("ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const p = usePortfolio();
  const performance = portfolioPerformance(data, quotes, referenceQuotes);
  const largest = [...p.positions]
    .sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0))
    .slice(0, 4);
  return (
    <>
      <Title
        title="Обзор портфеля"
        eyebrow={`${new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })} · ${data.accounts.length} счёт · ${p.positionCount} позиций`}
      >
        <div className="quote-refresh">
          <span className="quote-refresh-label" role="status">
            {refreshing
              ? "Обновляем котировки…"
              : preview
                ? "Демокотировки"
                : updatedAt
                  ? `Котировки · ${updatedAt}`
                  : "Котировки не загружены"}
            <small>
              {preview
                ? "Локальный просмотр"
                : data.settings.quote_refresh === "60"
                  ? "Авто · каждые 60 секунд"
                  : "Ручное обновление"}
            </small>
          </span>
          <Btn
            className="icon-button"
            aria-label="Обновить котировки"
            title="Обновить котировки MOEX"
            disabled={refreshing}
            onClick={() => void refreshQuotes()}
          >
            <RefreshCw size={18} className={refreshing ? "spin" : ""} />
          </Btn>
        </div>
        <NewOperation />
      </Title>
      <ErrorBox retry={() => void refreshQuotes()}>{quoteError}</ErrorBox>
      <Card className="assistant-banner">
        <div className="spark">
          <Sparkles size={21} />
        </div>
        <div>
          <div className="eyebrow">АССИСТЕНТ ЗАМЕТИЛ</div>
          <p>
            Структура портфеля меняется вместе с ценами. Сравните текущие доли с
            целями и рассчитайте план пополнения без продаж.
          </p>
        </div>
        <Go primary to="/goals">
          План ребалансировки
        </Go>
      </Card>
      <div className="grid four kpis">
        <Stat label="Стоимость портфеля" value={rub(p.total)} />
        <Stat
          label="Доходность за всё время"
          value={rub(performance.allTime)}
          positive={performance.allTime?.gt(0)}
          negative={performance.allTime?.lt(0)}
        >
          <small className="kpi-note">
            {performance.allTimeReason ||
              "Финансовый результат, ₽ · без процента"}
            {performance.cofinancing.gt(0)
              ? ` · софинансирование ПДС отдельно: ${rub(performance.cofinancing)}`
              : ""}
          </small>
        </Stat>
        <Stat
          label="Изменение за день"
          value={rub(performance.day)}
          positive={performance.day?.gt(0)}
          negative={performance.day?.lt(0)}
        >
          <small className="kpi-note">
            {performance.dayReason ||
              "С 00:00 по Москве · без внешних поступлений"}
          </small>
        </Stat>
        <Stat label="Свободные деньги" value={rub(p.cash)} />
      </div>
      {(p.partial || p.accruedUnknown) && (
        <p className="warning small">
          {p.partial
            ? "Есть позиции без котировки. Общая оценка частичная. "
            : ""}
          {p.accruedUnknown
            ? "НКД части облигаций неизвестен: оценка по чистой цене."
            : ""}
        </p>
      )}
      <div className="grid overview-grid">
        <div className="stack">
          <Card className="overview-chart">
            <div className="section-heading">
              <h2>Стоимость портфеля</h2>
              <span className="muted small">Демонстрационный график</span>
            </div>
            <ValueChart />
          </Card>
          <Card className="largest">
            <h2>Крупнейшие позиции</h2>
            {largest.length ? (
              largest.map((x) => (
                <Link
                  className="position-line"
                  key={x.secid}
                  to={`/securities/${x.secid}`}
                >
                  <span>{x.instrument?.title ?? x.secid}</span>
                  <span>
                    {rub(x.value)}{" "}
                    <b
                      className={x.unrealized?.lt(0) ? "negative" : "positive"}
                    >
                      {num(x.percent)} %
                    </b>
                  </span>
                </Link>
              ))
            ) : (
              <Empty
                title="Портфель пока пуст"
                text="Создайте счёт и добавьте первую операцию."
              />
            )}
          </Card>
        </div>
        <div className="stack">
          <Card className="overview-structure">
            <Structure values={p.classes} total={p.total} />
          </Card>
          <Attention />
        </div>
      </div>
    </>
  );
}
export function AccountFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const { data } = useApp();
  return (
    <select
      className="pill-select"
      aria-label="Счёт"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Все счета</option>
      {data.accounts.map((a) => (
        <option value={a.id} key={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
export function Portfolio() {
  const { data } = useApp();
  const [params, setParams] = useSearchParams();
  const account = params.get("account") ?? "";
  const p = usePortfolio(account);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("value");
  const [asset, setAsset] = useState("all");
  const navigate = useNavigate();
  const positions = p.positions
    .filter(
      (x) =>
        (asset === "all" || x.instrument?.asset_class === asset) &&
        `${x.secid} ${x.instrument?.title}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "title"
        ? (a.instrument?.title ?? a.secid).localeCompare(
            b.instrument?.title ?? b.secid,
          )
        : Number(b[sort as "value" | "percent"] ?? 0) -
          Number(a[sort as "value" | "percent"] ?? 0),
    );
  return (
    <>
      <Title
        title="Портфель"
        eyebrow={`${p.positionCount} позиций · ${data.accounts.length} счёт`}
      >
        <AccountFilter
          value={account}
          onChange={(v) => setParams(v ? { account: v } : {})}
        />
      </Title>
      <div className="grid four asset-stats">
        {classes
          .filter((k) => p.classes[k].gt(0) || data.targets[k] > 0)
          .map((k) => (
            <button
              key={k}
              className={`card stat asset-stat ${asset === k ? "selected" : ""}`}
              onClick={() => setAsset(asset === k ? "all" : k)}
            >
              <span className="muted small">
                {classNames[k]} ·{" "}
                {p.total.gt(0) ? num(p.classes[k].div(p.total).times(100)) : 0}{" "}
                %
              </span>
              <strong>{rub(p.classes[k])}</strong>
              <Progress
                value={
                  p.total.gt(0)
                    ? p.classes[k].div(p.total).times(100).toNumber()
                    : 0
                }
                color={classColors[k]}
              />
            </button>
          ))}
      </div>
      {p.partial && (
        <p className="warning">
          Общая оценка неполная: часть активов без текущей цены. Доли рассчитаны
          по оценённой части.
        </p>
      )}
      {data.accounts
        .filter(
          (a) => a.account_type === "smart" && (!account || a.id === account),
        )
        .map((a) => (
          <PrivateAssets account={a} key={a.id} />
        ))}
      <ExtraPositions
        positions={p.extraPositions.filter(
          (p) =>
            (asset === "all" || p.assetClass === asset) &&
            `${p.title} ${p.account.name}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )}
      />
      {[...p.extra.pdsDetails.entries()]
        .filter(([id]) => !account || id === account)
        .map(([id, d]) => (
          <Card key={id} className="native-section">
            <h2>ПДС · {data.accounts.find((a) => a.id === id)?.name}</h2>
            {Object.entries({
              "Личные взносы": d.personal,
              "Начальный остаток": d.initial,
              Софинансирование: d.state,
              "Перевод накоплений": d.pension,
              "Инвестиционный результат": d.investment,
              Выплачено: d.withdrawals,
            }).map(([k, v]) => (
              <Definition key={k} label={k} value={rub(v)} />
            ))}
          </Card>
        ))}
      <Card className="portfolio-table">
        <div className="section-heading">
          <h2>Позиции</h2>
          <div className="actions">
            <input
              className="pill-input"
              aria-label="Поиск по тикеру или названию"
              placeholder="Поиск по тикеру или названию"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="pill-select"
              aria-label="Сортировка"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="value">Сортировка: стоимость</option>
              <option value="percent">Сортировка: результат</option>
              <option value="title">Сортировка: название</option>
            </select>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>БУМАГА</th>
                <th>КОЛ-ВО</th>
                <th>СРЕДНЯЯ, ₽</th>
                <th>ТЕКУЩАЯ, ₽</th>
                <th>СТОИМОСТЬ</th>
                <th>РЕЗУЛЬТАТ</th>
                <th>ИСТОЧНИК</th>
                <th>ДОЛЯ</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((x) => (
                <tr
                  key={x.secid}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      navigate(
                        `/securities/${x.secid}${account ? "?account=" + account : ""}`,
                      );
                  }}
                  onClick={() =>
                    navigate(
                      `/securities/${x.secid}${account ? "?account=" + account : ""}`,
                    )
                  }
                >
                  <td>
                    <Link
                      className="security-name"
                      to={`/securities/${x.secid}${account ? "?account=" + account : ""}`}
                    >
                      <span className="ticker">
                        {x.secid.startsWith("SU") ? "ОФЗ" : x.secid}
                      </span>
                      <span>
                        <b>{x.instrument?.title ?? x.secid}</b>
                        <small>
                          {classNames[x.instrument?.asset_class ?? "stocks"]} ·{" "}
                          {account
                            ? data.accounts.find((a) => a.id === account)?.name
                            : "Все счета"}
                        </small>
                      </span>
                    </Link>
                  </td>
                  <td>{num(x.quantity, 0)}</td>
                  <td className="muted">{num(x.average, 2)}</td>
                  <td>{num(x.price, 2)}</td>
                  <td>
                    <b>{rub(x.value)}</b>
                  </td>
                  <td className={x.unrealized?.lt(0) ? "negative" : "positive"}>
                    <b>{num(x.percent)} %</b>
                  </td>
                  <td>
                    <span className="small muted">
                      {x.quote?.source === "synthetic_demo"
                        ? "Демо"
                        : x.quote?.stale
                          ? "Устарела"
                          : x.quote?.priceStatus === "previous_close"
                            ? "Закрытие"
                            : x.price
                              ? "MOEX"
                              : "Нет цены"}
                    </span>
                  </td>
                  <td className="muted">
                    {x.value && p.total.gt(0)
                      ? num(x.value.div(p.total).times(100)) + " %"
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>
                  Итого с деньгами {p.partial ? "· частичная оценка" : ""}
                </td>
                <td colSpan={2}>
                  <b>{rub(p.total)}</b>
                </td>
                <td colSpan={2} className="muted">
                  деньги {rub(p.cash)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {!positions.length && (
          <Empty
            title="Нет позиций"
            text="Измените фильтры или добавьте покупку."
          >
            <NewOperation />
          </Empty>
        )}
        <p className="small muted table-caption">
          Результат по позициям — нереализованный.{" "}
          {p.accruedUnknown ? "НКД неизвестен для части облигаций. " : ""}
          <QuoteStatus />
        </p>
      </Card>
    </>
  );
}
export function Security() {
  const { secid = "" } = useParams();
  const [params] = useSearchParams();
  const account = params.get("account") ?? "";
  const { data, preview } = useApp();
  const p = usePortfolio(account);
  const pos = p.positions.find((x) => x.secid === secid);
  const instrument = data.instruments.find((i) => i.secid === secid);
  const [candles, setCandles] = useState<{ time: string; close: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (preview || !supabase) return;
    let cancelled = false;
    setLoading(true);
    void supabase.functions
      .invoke("market-data", { body: { secids: [secid], history: secid } })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || data?.error) setError(error?.message ?? data.error);
        else setCandles(data.candles ?? []);
        setLoading(false);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(message(e));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [secid, preview, attempt]);
  if (!instrument)
    return (
      <Card>
        <Empty
          title="Бумага не найдена"
          text="Откройте инструмент из портфеля."
        >
          <Go to="/portfolio">Портфель</Go>
        </Empty>
      </Card>
    );
  const suffix = `?secid=${secid}${account ? "&account=" + account : ""}`;
  const notes = data.diary_entries.filter((n) => n.secid === secid);
  return (
    <>
      <Go
        to={`/portfolio${account ? "?account=" + account : ""}`}
        className="back"
      >
        ‹ Портфель
      </Go>
      <Title
        title={instrument.title}
        subtitle
        leading={
          <span className="ticker security-ticker">
            {secid.startsWith("SU") ? "ОФЗ" : secid}
          </span>
        }
        eyebrow={`${secid} · ${classNames[instrument.asset_class]} · ${instrument.board}`}
      >
        <div className="security-price">
          <strong>{rub(pos?.price, 2)}</strong>
          <small className={pos?.percent?.lt(0) ? "negative" : "positive"}>
            {num(pos?.percent)} % от вашей средней
          </small>
        </div>
        <Go primary to={"/operations/new" + suffix + "&type=BUY"}>
          Докупить
        </Go>
        <Go to={"/operations/new" + suffix + "&type=SELL"}>Продать</Go>
      </Title>
      <div className="grid security-top">
        <Card>
          <div className="section-heading">
            <h2>Цена и ваша средняя</h2>
            <span className="small muted">6 месяцев</span>
          </div>
          {loading ? (
            <div className="chart-empty">Загружаем историю MOEX…</div>
          ) : candles.length ? (
            <SecurityChart
              candles={candles}
              average={pos?.average.toNumber()}
            />
          ) : (
            <div className="chart-empty">
              <span>История недоступна</span>
              <small>
                {preview
                  ? "Подключите MOEX, чтобы увидеть историю инструмента."
                  : "Биржа не вернула свечи за выбранный период."}
              </small>
            </div>
          )}
          <ErrorBox retry={() => setAttempt((a) => a + 1)}>{error}</ErrorBox>
          <small className="muted">
            Ваша средняя: {rub(pos?.average, 2)} за бумагу · цены сделки в
            рублях
          </small>
        </Card>
        <div className="stack">
          <div className="grid two">
            <Stat label="Позиция" value={`${num(pos?.quantity, 0)} шт.`} />
            <Stat label="Стоимость" value={rub(pos?.value)} />
            <Stat label="Вложено" value={rub(pos?.costBasis)} />
            <Stat
              label="Нереализованный результат"
              value={rub(pos?.unrealized)}
              positive={pos?.unrealized?.gte(0)}
              negative={pos?.unrealized?.lt(0)}
            />
          </div>
          <Card>
            <div className="section-heading">
              <h2>Доля в портфеле</h2>
              <b>
                {pos?.value && p.total.gt(0)
                  ? num(pos.value.div(p.total).times(100)) + " %"
                  : "—"}
              </b>
            </div>
            <Progress
              value={
                pos?.value && p.total.gt(0)
                  ? pos.value.div(p.total).times(100).toNumber()
                  : 0
              }
              color={classColors[instrument.asset_class]}
            />
            <QuoteStatus secid={secid} />
          </Card>
        </div>
      </div>
      <Card className="security-explain">
        <div className="section-heading">
          <h2>✦ Что происходит с позицией?</h2>
          <small className="muted">рассчитано приложением</small>
        </div>
        <div className="grid three">
          {[
            [
              "ЧТО ВИДНО ПО ДАННЫМ",
              `Отклонение от вашей средней: ${num(pos?.percent)} %. Нереализованный результат: ${rub(pos?.unrealized)}.`,
            ],
            [
              "ВОЗМОЖНЫЕ ПРИЧИНЫ",
              "Свежие новости не подключены. Изменение цены само по себе не объясняет причины движения.",
            ],
            [
              "ЧТО УЧЕСТЬ ВАМ",
              `Сопоставьте долю класса «${classNames[instrument.asset_class]}» с целевыми ${data.targets[instrument.asset_class]} %. Сохраните причины решения в дневнике.`,
            ],
          ].map(([t, v]) => (
            <div className="inset" key={t}>
              <h3 className="brand-text small">{t}</h3>
              <p>{v}</p>
            </div>
          ))}
        </div>
        <div className="actions">
          <Go
            primary
            to={`/assistant?secid=${secid}&question=${encodeURIComponent("Что учесть по позиции " + instrument.title + "?")}`}
          >
            Задать уточняющий вопрос
          </Go>
          <Go to={`/diary?new=1&secid=${secid}`}>Записать решение в дневник</Go>
          <small className="muted">
            Не является индивидуальной инвестиционной рекомендацией.
          </small>
        </div>
      </Card>
      <Card className="security-note">
        <div>
          <small className="muted">Ваша последняя заметка</small>
          <p>
            {notes[0]?.body ?? "Здесь появится ваше решение по этой бумаге."}
          </p>
        </div>
        <Go to={`/diary?secid=${secid}`}>Все записи</Go>
      </Card>
      {instrument.asset_class === "bonds" && (
        <Card>
          <h2>Облигация</h2>
          <Definition label="Номинал" value={rub(instrument.face_value, 2)} />
          <p className="small muted">
            Биржевая котировка переводится из процентов номинала в рубли.{" "}
            {pos?.quote?.accruedInterestRub == null
              ? "НКД неизвестен; показана чистая цена."
              : `НКД ${rub(pos.quote.accruedInterestRub, 2)} включён в оценку.`}{" "}
            Календарь выплат не подключён.
          </p>
        </Card>
      )}
    </>
  );
}
