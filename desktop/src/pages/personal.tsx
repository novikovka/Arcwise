import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Bell, Check, Plus, Settings as SettingsIcon } from "lucide-react";
import { DECISION_MOODS } from "../lib/moods";
import { useApp, message } from "../store";
import { num } from "../lib/finance";
import {
  Btn,
  Card,
  Definition,
  Empty,
  ErrorBox,
  Field,
  Go,
  Modal,
  QuoteStatus,
  Title,
} from "../components/ui";
import { Confirm } from "./operations";
import type { DiaryEntry, Settings } from "../types";
function Info({
  title,
  text,
  onClose,
}: {
  title: string;
  text: string;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <Btn className="full" primary onClick={onClose}>
        Понятно
      </Btn>
    </Modal>
  );
}
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="toggle-row">
      <div>
        <b>{label}</b>
        {description && <small className="muted">{description}</small>}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`toggle ${checked ? "on" : ""}`}
        onClick={onChange}
        disabled={disabled}
      >
        <span />
      </button>
    </div>
  );
}
function DiaryEditor({
  entry,
  secid,
  onClose,
}: {
  entry: DiaryEntry | null;
  secid: string;
  onClose: () => void;
}) {
  const { saveDiary } = useApp();
  const [body, setBody] = useState(entry?.body ?? "");
  const [tags, setTags] = useState(entry?.tags.join(", ") ?? "");
  const [mood, setMood] = useState(entry?.mood ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal title={entry ? "Изменить запись" : "Новая запись"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await saveDiary({
              ...entry,
              body: body.trim(),
              secid: entry?.secid ?? (secid || null),
              tags: tags
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
              mood: mood || null,
            });
            onClose();
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Запись">
          <textarea
            autoFocus
            required
            minLength={1}
            maxLength={6000}
            rows={6}
            placeholder="Что повлияло на ваше решение?"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <Field label="Теги через запятую">
          <input
            maxLength={150}
            placeholder="стратегия, облигации"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </Field>
        <Field label="Настроение при решении">
          <select value={mood} onChange={(e) => setMood(e.target.value)}>
            <option value="">Не выбрано</option>
            {DECISION_MOODS.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <div className="actions modal-actions">
          <Btn type="button" onClick={onClose}>
            Отмена
          </Btn>
          <Btn primary type="submit" disabled={busy}>
            {busy ? "Сохраняем…" : "Сохранить запись"}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
export function Diary() {
  const { data, deleteDiary } = useApp();
  const [params, setParams] = useSearchParams();
  const secid = params.get("secid") ?? "";
  const [search, setSearch] = useState("");
  const [question, setQuestion] = useState("");
  const [editor, setEditor] = useState<DiaryEntry | null | false>(
    params.get("new") ? null : false,
  );
  const [deleting, setDeleting] = useState<DiaryEntry | null>(null);
  const [consent, setConsent] = useState(false);
  const navigate = useNavigate();
  const entries = [...data.diary_entries]
    .filter(
      (n) =>
        (!secid || n.secid === secid) &&
        `${n.body} ${n.tags.join(" ")} ${n.secid ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const moods = ["по плану", "сомневаюсь", "тревожно"];
  const moodCount = moods.map(
    (m) => data.diary_entries.filter((n) => n.mood === m).length,
  );
  const total = moodCount.reduce((s, n) => s + n, 0);
  const colors = ["#0c966c", "#4d78ff", "#d82a55"];
  return (
    <>
      <Title
        title="Дневник инвестора"
        eyebrow={`${data.diary_entries.length} записей · ${data.diary_entries.filter((n) => n.operation_id).length} заметок к сделкам`}
      >
        <Btn primary onClick={() => setEditor(null)}>
          <Plus size={15} />
          Новая запись
        </Btn>
      </Title>
      <div className="grid diary-layout">
        <div className="stack">
          <Card className="diary-question">
            <input
              aria-label="Вопрос по дневнику"
              maxLength={2000}
              placeholder="✦ Почему я покупал ОФЗ 26238?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Btn
              primary
              disabled={!question.trim() || !data.settings.allow_diary_context}
              onClick={() => setConsent(true)}
            >
              Спросить
            </Btn>
          </Card>
          <div className="actions">
            <input
              className="pill-input full"
              placeholder="Поиск записей, тегов и тикеров"
              aria-label="Поиск дневника"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {secid && <Btn onClick={() => setParams({})}>Сбросить {secid}</Btn>}
          </div>
          {entries.map((entry) => (
            <Card
              key={entry.id}
              id={"entry-" + entry.id}
              className="diary-entry"
              style={{
                borderLeftColor:
                  entry.mood === "тревожно"
                    ? "#ed407b"
                    : entry.operation_id
                      ? "#4d78ff"
                      : "#9055ff",
              }}
            >
              <div className="section-heading">
                <div>
                  <b>
                    {new Date(entry.created_at).toLocaleDateString("ru-RU", {
                      day: "numeric",
                      month: "long",
                    })}
                  </b>{" "}
                  <small className="muted">
                    {entry.operation_id ? "заметка к сделке" : "запись"}
                  </small>
                </div>
                <div className="tags">
                  {[entry.secid, ...entry.tags, entry.mood]
                    .filter(Boolean)
                    .map((tag, index) => (
                      <span className="badge" key={index}>
                        {tag}
                      </span>
                    ))}
                </div>
              </div>
              <p>{entry.body}</p>
              <div className="entry-actions">
                <button className="text-btn" onClick={() => setEditor(entry)}>
                  Изменить
                </button>
                <button
                  className="text-btn negative"
                  onClick={() => setDeleting(entry)}
                >
                  Удалить
                </button>
              </div>
            </Card>
          ))}
          {!entries.length && (
            <Card>
              <Empty
                title="Записей пока нет"
                text="Сохраните первую мысль или причину сделки."
              >
                <Btn primary onClick={() => setEditor(null)}>
                  Добавить запись
                </Btn>
              </Empty>
            </Card>
          )}
        </div>
        <div className="stack">
          <Card>
            <h2>Активность</h2>
            <div className="heatmap">
              {Array.from({ length: 56 }, (_, i) => {
                const day = new Date();
                day.setDate(day.getDate() - 55 + i);
                const key = day.toISOString().slice(0, 10);
                const count = data.diary_entries.filter(
                  (n) => n.created_at.slice(0, 10) === key,
                ).length;
                return (
                  <span
                    title={`${day.toLocaleDateString("ru-RU")}: ${count} записей`}
                    key={key}
                    style={{
                      background: count
                        ? `rgba(114,67,240,${Math.min(0.25 + count * 0.2, 1)})`
                        : "var(--track)",
                    }}
                  />
                );
              })}
            </div>
            <small className="muted">
              Последние 56 дней · по сохранённым датам
            </small>
          </Card>
          <Card>
            <h2>Настроение при решениях</h2>
            <div className="stacked-bar">
              {moodCount.map((n, i) => (
                <span
                  key={i}
                  style={{
                    width: (total ? (n / total) * 100 : 0) + "%",
                    background: colors[i],
                  }}
                />
              ))}
            </div>
            {moods.map((m, i) => (
              <Definition
                key={m}
                label={m}
                value={total ? num((moodCount[i] / total) * 100) + " %" : "—"}
              />
            ))}
            <p className="small muted">
              Только явно выбранные настроения. Связь с доходностью не
              рассчитывается.
            </p>
          </Card>
          <Card className="notice-card">
            <p className="warning small">
              Записи дневника отправляются модели только по вашему запросу и
              после подтверждения. Это разрешение можно отключить в настройках.
            </p>
          </Card>
        </div>
      </div>
      {editor !== false && (
        <DiaryEditor
          entry={editor}
          secid={secid}
          onClose={() => {
            setEditor(false);
            if (params.get("new")) {
              params.delete("new");
              setParams(params, { replace: true });
            }
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="Удалить запись?"
          text="Запись исчезнет из личного дневника. Операция останется в журнале."
          onConfirm={() => deleteDiary(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
      {consent && (
        <Confirm
          title="Отправить записи ассистенту?"
          danger={false}
          text="Сервер передаст до 6 подходящих личных записей как контекст этого вопроса. Email и имя не отправляются. В ответе появятся ссылки только на реально переданные источники."
          onClose={() => setConsent(false)}
          onConfirm={async () => {
            navigate(
              `/assistant?includeDiary=1&question=${encodeURIComponent(question)}`,
            );
          }}
        />
      )}
    </>
  );
}
export function Notifications() {
  const { data, saveSection, readNotifications } = useApp();
  const [info, setInfo] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rules = [
    ["deviation", "Отклонение от цели", "больше 5 п.п. по классу"],
    ["drawdown", "Просадка бумаги", "ниже −10 % от средней цены"],
    [
      "payouts",
      "Купоны и дивиденды",
      "правило сохранено; календарь не подключён",
    ],
    ["weekly", "Еженедельный обзор", "правило сохранено; фонового сервера нет"],
  ];
  const unread = data.notifications.filter((n) => !n.read_at).length;
  async function toggle(key: string) {
    if (saving) return;
    setSaving(true);
    try {
      await saveSection("settings", {
        ...data.settings,
        notification_rules: {
          ...data.settings.notification_rules,
          [key]: !data.settings.notification_rules[key],
        },
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <Title
        title="Уведомления"
        eyebrow={`${unread} новых · проверка при открытии и обновлении цен`}
      >
        <Btn
          aria-label="Настройки уведомлений"
          title="Настройки уведомлений"
          className="icon-button"
          onClick={() => {
            setError("");
            setSettingsOpen(true);
          }}
        >
          <SettingsIcon size={19} />
        </Btn>
        <Btn
          onClick={() =>
            void readNotifications().catch((e) => setError(message(e)))
          }
        >
          Отметить всё прочитанным
        </Btn>
      </Title>
      <ErrorBox>{error}</ErrorBox>
      <div className="notifications-feed">
        <div className="stack">
          {data.notifications.map((n) => (
            <Card
              key={n.id}
              className={`notification ${n.read_at ? "read" : ""}`}
            >
              <div className="ticker">
                <Bell size={19} />
              </div>
              <div>
                <div className="section-heading">
                  <h2>{n.kind}</h2>
                  <small className="muted">
                    {new Date(n.created_at).toLocaleDateString("ru-RU")}
                  </small>
                </div>
                <p>{n.body}</p>
                <Go className="text-link" to={n.route}>
                  Открыть подробнее
                </Go>
                {!n.read_at && <span className="badge">Новое</span>}
              </div>
            </Card>
          ))}
          {!data.notifications.length && (
            <Card>
              <Empty
                title="Всё спокойно"
                text="Здесь появятся события по отклонениям структуры и просадкам после получения цен."
              />
            </Card>
          )}
        </div>
        {settingsOpen && (
          <Modal
            title="Настройки уведомлений"
            onClose={() => setSettingsOpen(false)}
          >
            <ErrorBox>{error}</ErrorBox>
            <Card>
              <h2>Когда уведомлять</h2>
              {rules.map(([key, label, desc]) => (
                <Toggle
                  key={key}
                  label={label}
                  description={desc}
                  checked={!!data.settings.notification_rules[key]}
                  onChange={() => void toggle(key)}
                  disabled={saving}
                />
              ))}
            </Card>
            <Card>
              <div className="section-heading">
                <h2>Telegram-бот</h2>
                <span className="muted small">Не подключён</span>
              </div>
              <div className="inset">
                <p>
                  События доступны внутри приложения. Внешние уведомления в этом
                  прототипе не отправляются.
                </p>
                <Btn
                  onClick={() => {
                    setSettingsOpen(false);
                    setInfo(true);
                  }}
                >
                  О подключении
                </Btn>
              </div>
            </Card>
            <Btn
              primary
              className="full"
              disabled={saving}
              onClick={() => setSettingsOpen(false)}
            >
              Готово
            </Btn>
          </Modal>
        )}
      </div>
      {info && (
        <Info
          title="Telegram-бот не подключён"
          text="Внешние уведомления и Telegram-бот не входят в этот прототип. Правила применяются внутри приложения при загрузке и обновлении цен."
          onClose={() => setInfo(false)}
        />
      )}
    </>
  );
}
export function SettingsPage() {
  const app = useApp();
  const { data } = app;
  const [error, setError] = useState("");
  async function save(value: Partial<Settings>) {
    try {
      await app.saveSection("settings", { ...data.settings, ...value });
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <>
      <Title title="Настройки" eyebrow="Внешний вид, приватность и данные">
        <Go to="/profile">Профиль</Go>
      </Title>
      <ErrorBox>{error}</ErrorBox>
      <div className="grid settings-layout">
        <div className="stack">
          <Card>
            <h2>Внешний вид</h2>
            <p className="muted small">
              Тема применяется сразу и запоминается на этом устройстве. «Как в
              системе» следует настройке вашей ОС.
            </p>
            <div className="grid three theme-options">
              {(
                [
                  ["light", "Светлая"],
                  ["dark", "Тёмная"],
                  ["system", "Как в системе"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={app.theme === value}
                  className={`theme-option ${app.theme === value ? "selected" : ""}`}
                  onClick={() => void save({ theme: value })}
                >
                  <div className={`theme-preview ${value}`}>
                    <i />
                    <span />
                    <b />
                  </div>
                  <div>
                    <b>{label}</b>
                    <span className="radio-dot" />
                  </div>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <h2>Приватность и ИИ</h2>
            <Toggle
              label="Записи дневника — в модель только по запросу"
              description="Вопрос по дневнику требует отдельного подтверждения"
              checked={data.settings.allow_diary_context}
              onChange={() =>
                void save({
                  allow_diary_context: !data.settings.allow_diary_context,
                })
              }
            />
            <Toggle
              label="Скрывать названия счетов"
              description="Перед отправкой сводки используются «Счёт 1», «Счёт 2»"
              checked={data.settings.mask_account_names}
              onChange={() =>
                void save({
                  mask_account_names: !data.settings.mask_account_names,
                })
              }
            />
            <Go to="/assistant">Выбрать модель на странице ассистента</Go>
            <p className="muted small">
              Названия счетов и личные данные не требуются модели и не
              передаются в этой версии.
            </p>
          </Card>
        </div>
        <div className="stack">
          <Card>
            <h2>Данные и цены</h2>
            <Definition
              label="Источник цен"
              value={app.preview ? "Демонстрационный" : "MOEX ISS"}
            />
            <QuoteStatus />
            <p className="muted small">Обновление цен</p>
            <div className="actions">
              <Btn
                primary={data.settings.quote_refresh === "manual"}
                onClick={() => void save({ quote_refresh: "manual" })}
              >
                Вручную
              </Btn>
              <Btn
                primary={data.settings.quote_refresh === "60"}
                onClick={() => void save({ quote_refresh: "60" })}
              >
                Каждые 60 секунд
              </Btn>
            </div>
            <Definition
              label="Сервер"
              value={app.preview ? "Не подключён" : "Supabase"}
            />
            <small className="muted">
              Автообновление работает в открытой видимой вкладке. MOEX может
              задерживать цены на 15 минут.
            </small>
          </Card>
          <Card>
            <h2>Уведомления</h2>
            <Definition label="Telegram" value="Не подключён" />
            <p className="muted small">
              События формируются при загрузке и обновлении цен.
            </p>
            <Go to="/notifications">Настроить уведомления</Go>
          </Card>
        </div>
      </div>
    </>
  );
}
export function Profile() {
  const { data, user, saveSection, logout, preview } = useApp();
  const [name, setName] = useState(data.profile.display_name);
  const [nick, setNick] = useState(data.profile.nickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();
  return (
    <>
      <Title title="Профиль" eyebrow="Личные данные и подписка" />
      <div className="grid profile-layout">
        <Card>
          <div className="profile-identity">
            <div className="avatar">
              {name
                .split(" ")
                .slice(0, 2)
                .map((n) => n[0])
                .join("")
                .toUpperCase()}
            </div>
            <div>
              <h2>{data.profile.display_name}</h2>
              <span className="muted">@{data.profile.nickname}</span>
            </div>
          </div>
          <h2>Личные данные</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await saveSection("profile", {
                  ...data.profile,
                  display_name: name.trim(),
                  nickname: nick.trim(),
                });
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="grid two">
              <Field label="Имя и фамилия">
                <input
                  required
                  minLength={1}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field label="Никнейм">
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Za-z0-9_]+"
                  title="Латинские буквы, цифры и подчёркивание"
                  value={nick}
                  onChange={(e) => setNick(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Электронная почта">
              <input
                aria-readonly="true"
                readOnly
                value={user?.email ?? "Локальный просмотр — без аккаунта"}
              />
            </Field>
            <ErrorBox>{error}</ErrorBox>
            <Btn primary type="submit" disabled={busy}>
              {busy ? "Сохраняем…" : "Сохранить изменения"}
            </Btn>
          </form>
        </Card>
        <div className="stack">
          <Card>
            <div className="section-heading">
              <h2>Подписка</h2>
              <span className="badge brand-text">Демонстрационная</span>
            </div>
            <p>
              <strong className="plan-price">
                {data.profile.demo_plan === "plus" ? "399" : "0"} ₽
              </strong>
              <span className="muted"> / месяц</span>
            </p>
            <p className="muted">
              Текущий тариф:{" "}
              {data.profile.demo_plan === "plus" ? "Плюс" : "Базовый"}
            </p>
            <Go to="/plans">Сменить тариф</Go>
          </Card>
          <Card>
            <h2>Сеанс</h2>
            <p className="muted">
              {preview
                ? "Данные просмотра сохраняются только в этом браузере."
                : "Завершите сеанс на этом устройстве."}
            </p>
            <Btn className="negative" onClick={() => setConfirm(true)}>
              Выйти из аккаунта
            </Btn>
          </Card>
        </div>
      </div>
      {confirm && (
        <Confirm
          danger={false}
          title="Завершить сеанс?"
          text="Для доступа к личному портфелю потребуется войти снова."
          onConfirm={async () => {
            await logout();
            navigate("/login");
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </>
  );
}
export function Plans() {
  const { data, saveSection } = useApp();
  const [selected, setSelected] = useState<"base" | "plus" | null>(null);
  return (
    <>
      <Title title="Тарифы" eyebrow="Управление подпиской" />
      <div className="grid two plans-layout">
        {(["base", "plus"] as const).map((plan) => (
          <Card
            key={plan}
            className={`plan ${plan === "plus" ? "featured" : ""}`}
          >
            <div className="section-heading">
              <h2>{plan === "base" ? "Базовый" : "Плюс"}</h2>
              {data.profile.demo_plan === plan && (
                <span className="badge">Текущий</span>
              )}
            </div>
            <p>
              <strong className="plan-price">
                {plan === "base" ? "0" : "399"} ₽
              </strong>
              <span className="muted"> / месяц</span>
            </p>
            <p className="muted">
              {plan === "base"
                ? "Для самостоятельного учёта портфеля."
                : "Для регулярного анализа и контроля рисков."}
            </p>
            <ul className="feature-list">
              {(plan === "base"
                ? [
                    "Учёт счетов и операций",
                    "Структура и результат портфеля",
                    "10 вопросов AI-ассистенту в месяц",
                  ]
                : [
                    "Всё из тарифа «Базовый»",
                    "100 вопросов AI-ассистенту в месяц",
                    "Планы ребалансировки и уведомления об отклонениях",
                  ]
              ).map((t) => (
                <li key={t}>
                  <Check size={14} />
                  {t}
                </li>
              ))}
            </ul>
            <Btn
              primary={data.profile.demo_plan !== plan}
              className="full"
              disabled={data.profile.demo_plan === plan}
              onClick={() => setSelected(plan)}
            >
              {data.profile.demo_plan === plan
                ? "Текущий тариф"
                : `Выбрать «${plan === "plus" ? "Плюс" : "Базовый"}»`}
            </Btn>
          </Card>
        ))}
      </div>
      <p className="muted">
        Демонстрационный выбор, без оплаты. Цены и месячные лимиты приведены для
        демонстрации.
      </p>
      <p className="muted small">
        Реальный дневной лимит API настраивается на сервере и не зависит от
        тарифа.
      </p>
      {selected && (
        <Confirm
          title="Изменить демотариф?"
          danger={false}
          text={`Выбран «${selected === "plus" ? "Плюс" : "Базовый"}». Это демонстрационный выбор: банковские данные не запрашиваются, деньги не списываются.`}
          onClose={() => setSelected(null)}
          onConfirm={() =>
            saveSection("profile", { ...data.profile, demo_plan: selected })
          }
        />
      )}
    </>
  );
}
