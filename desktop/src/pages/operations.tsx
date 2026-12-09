import { combinedPortfolio } from "../lib/asset-finance";
import {
  isSecurityAccount,
  assetOperationNames,
  nativeUnit,
} from "../lib/account-types";
import {
  AccountUnitFields,
  accountUnitInput,
} from "../components/account-units";
import { NativeOperationForm } from "./assets";
import type { MetalCode, AssetOperation } from "../types";
import { useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Decimal from "decimal.js";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useApp, message } from "../store";
import { decimal, ledger, num, rub, sorted } from "../lib/finance";
import { uid } from "../lib/demo";
import { DECISION_MOODS } from "../lib/moods";
import { OperationRiskPanel } from "../components/operation-risk";
import type { Account, DecisionMood, Operation, OperationType } from "../types";
import {
  Btn,
  Card,
  classes,
  classColors,
  Definition,
  Empty,
  ErrorBox,
  Field,
  Go,
  Modal,
  NewOperation,
  Stat,
  Title,
} from "../components/ui";
import { FlowChart } from "../components/charts";
import { AccountFilter, usePortfolio } from "./portfolio";
import { AccountCover, CoverPicker } from "../components/account-cover";
import { DEFAULT_COVER_ID, normalizeCoverId } from "../lib/account-covers";
import type { AccountCoverId } from "../types";
export const operationNames: Record<OperationType, string> = {
  BUY: "Покупка",
  SELL: "Продажа",
  DEPOSIT: "Пополнение",
  WITHDRAWAL: "Вывод",
  DIVIDEND: "Дивиденд",
  COUPON: "Купон",
};
export function Confirm({
  title,
  text,
  onConfirm,
  onClose,
  danger = true,
}: {
  title: string;
  text: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  danger?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p>{text}</p>
      <ErrorBox>{error}</ErrorBox>
      <div className="actions modal-actions">
        <Btn disabled={busy} onClick={onClose}>
          Отмена
        </Btn>
        <Btn
          primary
          className={danger ? "danger" : ""}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onConfirm();
              onClose();
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Сохраняем…" : "Подтвердить"}
        </Btn>
      </div>
    </Modal>
  );
}
function AccountEditor({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) {
  const { saveAccount, deleteAccount, data, quotes, referenceQuotes } =
    useApp();
  const [name, setName] = useState(account.name);
  const [broker, setBroker] = useState(account.broker_label);
  const [type, setType] = useState(account.account_type);
  const [currency, setCurrency] = useState(account.currency ?? "RUB");
  const [metal, setMetal] = useState<MetalCode>(account.metal_code ?? "XAU");
  const [coverId, setCoverId] = useState<AccountCoverId>(
    normalizeCoverId(account.cover_id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const operations = [...data.operations, ...data.asset_operations].filter(
    (o) => o.account_id === account.id,
  );
  const notes = data.diary_entries.filter((n) =>
    operations.some((o) => o.id === (n.operation_id ?? n.asset_operation_id)),
  );
  if (deleting)
    return (
      <Confirm
        title="Удалить счёт?"
        text={`«${account.name}»: будут удалены ${operations.length} операций и ${notes.length} связанных заметок. Остальные счета и независимые записи сохранятся. Тестовый счёт не появится заново.`}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          await deleteAccount(account.id);
          onClose();
        }}
      />
    );
  return (
    <Modal title="Изменить счёт" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await saveAccount({
              ...account,
              name,
              broker_label: broker,
              account_type: type,
              ...accountUnitInput(type, currency, metal),
              cover_id: coverId,
            });
            onClose();
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Название">
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Брокер / банк / НПФ">
          <input
            required
            maxLength={80}
            value={broker}
            onChange={(e) => setBroker(e.target.value)}
          />
        </Field>
        <AccountUnitFields
          type={type}
          currency={currency}
          metal={metal}
          onType={setType}
          onCurrency={setCurrency}
          onMetal={setMetal}
          disabled={
            operations.length > 0 ||
            data.private_assets.some((a) => a.account_id === account.id)
          }
        />
        <CoverPicker value={coverId} onChange={setCoverId} disabled={busy} />
        <AccountCover
          name={name}
          accountType={type}
          broker={broker}
          coverId={coverId}
          value={rub(
            combinedPortfolio(
              data.operations.filter((o) => o.account_id === account.id),
              data.instruments,
              quotes,
              [account],
              data.asset_operations,
              data.private_assets,
              referenceQuotes,
            ).total,
          )}
          preview
        />
        <ErrorBox>{error}</ErrorBox>
        <div className="actions modal-actions">
          <Btn disabled={busy} primary type="submit">
            {busy ? "Сохраняем…" : "Сохранить"}
          </Btn>
          <Btn
            type="button"
            className="negative"
            onClick={() => setDeleting(true)}
          >
            <Trash2 size={15} />
            Удалить счёт
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
function NewAccountDialog({ onClose }: { onClose: () => void }) {
  const { saveAccount } = useApp();
  const [name, setName] = useState("");
  const [broker, setBroker] = useState("");
  const [type, setType] = useState<Account["account_type"]>("broker");
  const [currency, setCurrency] = useState("USD");
  const [metal, setMetal] = useState<MetalCode>("XAU");
  const [coverId, setCoverId] = useState<AccountCoverId>(DEFAULT_COVER_ID);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal title="Новый счёт" onClose={onClose}>
      <div className="new-account">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await saveAccount({
                name: name.trim(),
                broker_label: broker.trim(),
                account_type: type,
                ...accountUnitInput(type, currency, metal),
                cover_id: coverId,
              });
              setName("");
              setBroker("");
              onClose();
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Название">
            <input
              autoFocus
              required
              maxLength={80}
              placeholder="Например, ВТБ брокерский"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Брокер / банк / НПФ">
            <input
              required
              maxLength={80}
              placeholder="Название брокера"
              value={broker}
              onChange={(e) => setBroker(e.target.value)}
            />
          </Field>
          <AccountUnitFields
            type={type}
            currency={currency}
            metal={metal}
            onType={setType}
            onCurrency={setCurrency}
            onMetal={setMetal}
          />
          <CoverPicker value={coverId} onChange={setCoverId} disabled={busy} />
          <AccountCover
            name={name}
            accountType={type}
            broker={broker}
            coverId={coverId}
            value="0 ₽"
            preview
          />
          <ErrorBox>{error}</ErrorBox>
          <Btn className="full" primary disabled={busy} type="submit">
            {busy ? "Сохраняем…" : "Создать счёт"}
          </Btn>
          <small className="muted">
            Новый счёт начинается с нулевого остатка.
          </small>
        </form>
      </div>
    </Modal>
  );
}
export function Accounts() {
  const { data, quotes, referenceQuotes } = useApp();
  const p = usePortfolio();
  const [edit, setEdit] = useState<Account | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Title
        title="Счета"
        eyebrow="Все активы собраны в один портфель · общая оценка в рублях"
      >
        <div className="account-header-actions">
          <div className="align-right">
            <small className="muted">
              Всего на счетах{p.partial ? " · частично" : ""}
            </small>
            <strong className="header-total">{rub(p.total)}</strong>
          </div>
          <Btn primary onClick={() => setCreating(true)}>
            <Plus size={17} />
            Добавить счёт
          </Btn>
        </div>
      </Title>
      <div className="accounts-page">
        <div className="grid accounts-grid">
          {!data.accounts.length && (
            <Card className="empty-accounts">
              <Empty
                title="Пока нет счетов"
                text="Нажмите «Добавить счёт», чтобы создать первый. Новый счёт начнётся с нулевого остатка."
              />
            </Card>
          )}
          {data.accounts.map((a) => {
            const v = combinedPortfolio(
              data.operations.filter((o) => o.account_id === a.id),
              data.instruments,
              quotes,
              [a],
              data.asset_operations,
              data.private_assets,
              referenceQuotes,
            );
            return (
              <Card key={a.id} className="account-card">
                <AccountCover
                  name={a.name}
                  accountType={a.account_type}
                  broker={a.broker_label}
                  coverId={normalizeCoverId(a.cover_id)}
                  value={rub(v.total)}
                  isDemo={a.is_demo}
                />
                {v.partial && (
                  <small className="warning">
                    Частичная оценка: есть позиции без цены
                  </small>
                )}
                <div className="stacked-bar">
                  {classes
                    .filter((k) => p.classes[k].gt(0) || data.targets[k] > 0)
                    .map((k) => (
                      <span
                        key={k}
                        style={{
                          width: `${v.total.gt(0) ? v.classes[k].div(v.total).times(100).toNumber() : 0}%`,
                          background: classColors[k],
                        }}
                      />
                    ))}
                </div>
                <p className="small">
                  {v.positionCount} позиций · деньги RUB {rub(v.cash)}
                  {v.extraPositions.map((p) => (
                    <small key={p.id}>
                      {" "}
                      · {num(p.quantity, 8)} {p.unit}
                    </small>
                  ))}
                </p>
                <p className="muted small">
                  {a.broker_label} · открыт{" "}
                  {new Date(a.created_at).toLocaleDateString("ru-RU")}
                  {a.is_demo ? " · синтетические учебные операции" : ""}
                </p>
                <div className="actions">
                  <Btn onClick={() => setEdit(a)}>Изменить</Btn>
                  <Go to={"/operations/new?account=" + a.id}>Операция</Go>
                  <Go primary to={"/portfolio?account=" + a.id}>
                    Позиции счёта
                  </Go>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
      {creating && <NewAccountDialog onClose={() => setCreating(false)} />}
      {edit && <AccountEditor account={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
export function OperationForm() {
  const { data } = useApp();
  const { id } = useParams();
  const [params] = useSearchParams();
  const existing = data.asset_operations.find((o) => o.id === id);
  const [selected, setSelected] = useState(
    existing?.account_id ??
      data.operations.find((o) => o.id === id)?.account_id ??
      params.get("account") ??
      data.accounts[0]?.id ??
      "",
  );
  const account = data.accounts.find((a) => a.id === selected);
  if (id && !existing && !data.operations.some((o) => o.id === id))
    return (
      <Card>
        <Empty title="Операция не найдена">
          <Go to="/operations">Открыть журнал</Go>
        </Empty>
      </Card>
    );
  return account && !isSecurityAccount(account) ? (
    <NativeOperationForm
      key={selected}
      account={account}
      existing={existing}
      onAccountChange={setSelected}
    />
  ) : (
    <SecurityOperationForm
      key={selected}
      selectedAccount={selected}
      onAccountChange={setSelected}
    />
  );
}
function SecurityOperationForm({
  selectedAccount,
  onAccountChange,
}: {
  selectedAccount: string;
  onAccountChange: (id: string) => void;
}) {
  const app = useApp();
  const { data } = app;
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const existing = data.operations.find((o) => o.id === id);
  const [type, setType] = useState<OperationType>(
    existing?.type ?? ((params.get("type") as OperationType) || "BUY"),
  );
  const [account] = useState(selectedAccount);
  const [secid, setSecid] = useState(
    existing?.secid ?? params.get("secid") ?? "SBER",
  );
  const localTime = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };
  const [when, setWhen] = useState(
    localTime(existing?.occurred_at ?? new Date().toISOString()),
  );
  const [quantity, setQuantity] = useState(String(existing?.quantity ?? 20));
  const [price, setPrice] = useState(
    existing?.price_rub ?? app.quotes[secid]?.priceRub ?? "",
  );
  const [amount, setAmount] = useState(existing?.amount_rub ?? "");
  const [fee, setFee] = useState(existing?.fee_rub ?? "0");
  const [note, setNote] = useState(existing?.note ?? "");
  const [mood, setMood] = useState<DecisionMood | "">(existing?.mood ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ signature: string; op: Operation } | null>(null);
  const trade = type === "BUY" || type === "SELL";
  const linked = trade || type === "DIVIDEND" || type === "COUPON";
  const makeOperation = (): Operation => ({
    id: existing?.id ?? uid(),
    user_id: app.user?.id ?? "preview",
    account_id: account,
    type,
    secid: linked ? secid : null,
    occurred_at: new Date(when).toISOString(),
    quantity: trade ? decimal(quantity).toNumber() : null,
    price_rub: trade ? decimal(price).toString() : null,
    amount_rub: trade ? null : decimal(amount).toString(),
    fee_rub: linked ? decimal(fee).toString() : "0",
    note: note.trim(),
    mood: mood || null,
    created_at: existing?.created_at ?? new Date().toISOString(),
    client_request_id: existing?.client_request_id ?? uid(),
  });
  let previewError = "";
  let before: ReturnType<typeof ledger> | null = null;
  let after: ReturnType<typeof ledger> | null = null;
  let total: Decimal | null = null;
  try {
    const op = makeOperation();
    before = ledger(data.operations.filter((o) => o.account_id === account));
    after = ledger([
      ...data.operations.filter((o) => o.account_id === account && o.id !== id),
      op,
    ]);
    total = trade
      ? decimal(quantity)
          .times(decimal(price))
          .plus(type === "BUY" ? decimal(fee) : decimal(fee).neg())
      : decimal(amount).minus(linked ? decimal(fee) : 0);
    if (["BUY", "WITHDRAWAL"].includes(type)) total = total.neg();
  } catch (e) {
    previewError = message(e);
  }
  async function submit(e: FormEvent, again = false) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const signature = JSON.stringify({
        type,
        account,
        secid,
        when,
        quantity,
        price,
        amount,
        fee,
        note,
        mood,
      });
      if (request.current?.signature !== signature)
        request.current = { signature, op: makeOperation() };
      await app.saveOperation(request.current.op, !!id);
      request.current = null;
      if (again && !id) {
        setQuantity("");
        setPrice("");
        setAmount("");
        setFee("0");
        setNote("");
        setMood("");
      } else navigate("/operations" + (account ? "?account=" + account : ""));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (id && !existing)
    return (
      <Card>
        <Empty title="Операция не найдена">
          <Go to="/operations">Открыть журнал</Go>
        </Empty>
      </Card>
    );
  return (
    <>
      <Go className="back" to="/operations">
        ‹ Журнал операций
      </Go>
      <Title
        title={id ? "Изменить операцию" : "Новая операция"}
        subtitle
        eyebrow="Внесите сделку у брокера — портфель и подсказки пересчитаются сразу."
      />
      <div className="grid form-layout">
        <Card className="operation-form">
          <form onSubmit={submit}>
            <Field label="Тип операции">
              <div className="actions type-tabs">
                {Object.entries(operationNames).map(([key, label]) => (
                  <Btn
                    key={key}
                    type="button"
                    primary={type === key}
                    onClick={() => setType(key as OperationType)}
                  >
                    {label}
                  </Btn>
                ))}
              </div>
            </Field>
            <div className="grid operation-date">
              <Field label="Счёт">
                <select
                  required
                  value={account}
                  disabled={!!id}
                  onChange={(e) => onAccountChange(e.target.value)}
                >
                  <option value="" disabled>
                    Выберите счёт
                  </option>
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Дата">
                <input
                  required
                  type="date"
                  value={when.slice(0, 10)}
                  onChange={(e) =>
                    setWhen(e.target.value + "T" + when.slice(11, 16))
                  }
                />
              </Field>
              <Field label="Время">
                <input
                  required
                  type="time"
                  value={when.slice(11, 16)}
                  onChange={(e) =>
                    setWhen(when.slice(0, 10) + "T" + e.target.value)
                  }
                />
              </Field>
            </div>
            {linked && (
              <>
                <Field label="Бумага">
                  <select
                    value={secid}
                    onChange={(e) => setSecid(e.target.value)}
                  >
                    {data.instruments.map((i) => (
                      <option key={i.secid} value={i.secid}>
                        {i.secid} — {i.title}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="section-heading quote-field">
                  <small className="muted">
                    {app.quotes[secid]?.source === "synthetic_demo"
                      ? "Демонстрационная цена"
                      : "Цена MOEX"}
                    : {rub(app.quotes[secid]?.priceRub, 2)}{" "}
                    {data.instruments.find((i) => i.secid === secid)
                      ?.asset_class === "bonds"
                      ? "· рубли за бумагу"
                      : ""}
                  </small>
                  {trade && (
                    <Btn
                      type="button"
                      disabled={!app.quotes[secid]?.priceRub}
                      onClick={() =>
                        setPrice(app.quotes[secid]?.priceRub ?? "")
                      }
                    >
                      Подставить текущую
                    </Btn>
                  )}
                </div>
              </>
            )}
            <div className={`grid ${trade ? "three" : linked ? "two" : "one"}`}>
              {trade ? (
                <>
                  <Field label="Количество, шт.">
                    <input
                      inputMode="numeric"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                    />
                  </Field>
                  <Field label="Цена за 1 шт., ₽">
                    <input
                      inputMode="decimal"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </Field>
                </>
              ) : (
                <Field label="Сумма, ₽">
                  <input
                    inputMode="decimal"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </Field>
              )}
              {linked && (
                <Field label="Комиссия, ₽">
                  <input
                    inputMode="decimal"
                    required
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                  />
                </Field>
              )}
            </div>
            <div className="operation-total inset">
              <div>
                <span className="muted">Сумма операции</span>
                <small>
                  {trade
                    ? `${quantity || "—"} × ${price || "—"} ₽ · комиссия ${fee || "—"} ₽`
                    : "С учётом комиссии"}
                </small>
              </div>
              <strong>{rub(total, 2)}</strong>
            </div>
            <Field label="Заметка — попадёт в дневник">
              <textarea
                rows={2}
                maxLength={4000}
                placeholder="Почему купили или продали — ассистент напомнит об этом позже"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <Field label="Настроение при решении">
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value as DecisionMood | "")}
              >
                <option value="">Не выбрано</option>
                {DECISION_MOODS.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <ErrorBox>{error}</ErrorBox>
            {!data.accounts.length && (
              <ErrorBox>
                Сначала <LinkToAccounts />.
              </ErrorBox>
            )}
            <div className="actions">
              <Btn primary disabled={busy || !after} type="submit">
                {busy ? "Сохраняем…" : "Сохранить операцию"}
              </Btn>
              {!id && (
                <Btn
                  disabled={busy || !after}
                  type="button"
                  onClick={(e) => void submit(e, true)}
                >
                  Сохранить и добавить ещё
                </Btn>
              )}
            </div>
          </form>
        </Card>
        <div className="stack">
          <Card>
            <h2>После сохранения</h2>
            <p className="muted small">
              {linked ? secid : "Денежная операция"} ·{" "}
              {data.accounts.find((a) => a.id === account)?.name ??
                "Выберите счёт"}
            </p>
            <Definition
              label="Количество"
              value={`${num(before?.holdings.get(secid)?.quantity ?? 0, 0)} → ${num(after?.holdings.get(secid)?.quantity ?? 0, 0)} шт.`}
            />
            <Definition
              label="Деньги на счёте"
              value={`${rub(before?.cash)} → ${rub(after?.cash)}`}
            />
            {after?.holdings.get(secid)?.quantity.gt(0) && (
              <Definition
                label="Средняя цена"
                value={rub(
                  after.holdings
                    .get(secid)!
                    .costBasis.div(after.holdings.get(secid)!.quantity),
                  2,
                )}
              />
            )}
            <p className="warning small">{previewError}</p>
          </Card>
          <OperationRiskPanel
            operation={after && !previewError ? makeOperation() : null}
          />
        </div>
      </div>
    </>
  );
}
function LinkToAccounts() {
  return <a href="/accounts">создайте счёт</a>;
}
export function Operations() {
  const { data, deleteOperation } = useApp();
  const [params, setParams] = useSearchParams();
  const account = params.get("account") ?? "";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("Все");
  const [menu, setMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Operation | AssetOperation | null>(
    null,
  );
  const operations = [
    ...data.operations,
    ...data.asset_operations.map((o) => ({ ...o, secid: null })),
  ].filter((o) => !account || o.account_id === account);
  const names = { ...operationNames, ...assetOperationNames };
  const native = (op: Operation | AssetOperation) => "private_asset_id" in op;
  const assetName = (op: Operation | AssetOperation) =>
    "private_asset_id" in op
      ? (data.private_assets.find((a) => a.id === op.private_asset_id)?.title ??
        "")
      : (data.instruments.find((i) => i.secid === op.secid)?.title ??
        op.secid ??
        "");

  const filtered = sorted(operations)
    .reverse()
    .filter(
      (o) =>
        `${o.secid ?? ""} ${assetName(o)} ${o.note} ${names[o.type]}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (filter === "Все" ||
          (filter === "Сделки" && ["BUY", "SELL"].includes(o.type)) ||
          (filter === "Деньги" && ["DEPOSIT", "WITHDRAWAL"].includes(o.type)) ||
          (filter === "Выплаты" &&
            [
              "COUPON",
              "DIVIDEND",
              "INCOME",
              "REDEMPTION",
              "INVESTMENT_RESULT",
              "COFINANCING",
            ].includes(o.type))),
    );
  const deposited = operations
    .filter((o) => o.type === "DEPOSIT")
    .reduce((s, o) => s.plus(o.amount_rub ?? 0), new Decimal(0));
  const payout = operations
    .filter((o) => ["COUPON", "DIVIDEND", "INCOME"].includes(o.type))
    .reduce(
      (s, o) => s.plus(o.amount_rub ?? 0).minus(o.fee_rub),
      new Decimal(0),
    );
  const navigate = useNavigate();
  return (
    <>
      <Title
        title="Журнал операций"
        eyebrow={`${operations.length} операций · ${data.accounts.length} счёт`}
      >
        <NewOperation />
      </Title>
      <div className="grid operations-top">
        <Card>
          <div className="section-heading">
            <h2>Деньги по месяцам</h2>
            <small className="muted">● пополнения · покупки · выплаты</small>
          </div>
          <FlowChart
            operations={operations.filter((o) => !native(o)) as Operation[]}
          />
          <p className="muted flow-caption">
            График — брокерские счета и ИИС. Журнал ниже включает все типы
            активов.
          </p>
        </Card>
        <div className="stack">
          <Stat
            label="Пополнения, записанные в рублях"
            value={rub(deposited)}
          />
          <Stat
            label="Фактические рублёвые выплаты"
            value={rub(payout)}
            positive={payout.gt(0)}
          />
        </div>
      </div>
      <Card className="journal">
        <div className="actions journal-filters">
          <input
            className="pill-input"
            placeholder="Тикер или слово из заметки"
            aria-label="Поиск операций"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {["Все", "Сделки", "Деньги", "Выплаты"].map((f) => (
            <Btn primary={filter === f} key={f} onClick={() => setFilter(f)}>
              {f}
            </Btn>
          ))}
          <AccountFilter
            value={account}
            onChange={(v) => setParams(v ? { account: v } : {})}
          />
        </div>
        {filtered.map((op, index) => {
          const month = new Date(op.occurred_at).toLocaleDateString("ru-RU", {
            month: "long",
            year: "numeric",
          });
          const prev = index
            ? new Date(filtered[index - 1].occurred_at).toLocaleDateString(
                "ru-RU",
                { month: "long", year: "numeric" },
              )
            : "";
          const value = ["BUY", "SELL"].includes(op.type)
            ? decimal(op.quantity!)
                .times(op.price_rub!)
                .plus(
                  op.type === "BUY"
                    ? decimal(op.fee_rub)
                    : decimal(op.fee_rub).neg(),
                )
            : op.amount_rub === null
              ? null
              : decimal(op.amount_rub).minus(
                  op.type === "WITHDRAWAL"
                    ? decimal(op.fee_rub).neg()
                    : decimal(op.fee_rub),
                );
          return (
            <div key={op.id}>
              {month !== prev && <h3 className="month-label">{month}</h3>}
              <div className="operation-row">
                <span className="ticker operation-icon">
                  {op.type === "BUY"
                    ? "↓"
                    : op.type === "SELL"
                      ? "↑"
                      : op.type === "DEPOSIT"
                        ? "+"
                        : "₽"}
                </span>
                <button
                  className="operation-info"
                  onClick={() => navigate(`/operations/${op.id}/edit`)}
                >
                  <b>
                    {names[op.type]}
                    {assetName(op) ? " · " + assetName(op) : ""}
                  </b>
                  <small>
                    {new Date(op.occurred_at).toLocaleDateString("ru-RU", {
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    · {data.accounts.find((a) => a.id === op.account_id)?.name}
                    {op.quantity
                      ? " · " +
                        num(op.quantity, 8) +
                        " " +
                        (native(op)
                          ? nativeUnit(
                              data.accounts.find(
                                (a) => a.id === op.account_id,
                              )!,
                            )
                          : "шт.")
                      : ""}
                  </small>
                </button>
                <em className="muted small operation-note">{op.note}</em>
                <b
                  className={
                    ["SELL", "DEPOSIT"].includes(op.type) ? "positive" : ""
                  }
                >
                  {value === null
                    ? ["SELL", "WITHDRAWAL"].includes(op.type)
                      ? "−"
                      : "+"
                    : value.lt(0)
                      ? ""
                      : ["BUY", "WITHDRAWAL"].includes(op.type)
                        ? "−"
                        : "+"}
                  {value === null && op.quantity
                    ? num(op.quantity, 8) +
                      " " +
                      nativeUnit(
                        data.accounts.find((a) => a.id === op.account_id)!,
                      )
                    : rub(value)}
                </b>
                <div className="row-menu">
                  <button
                    aria-label="Действия с операцией"
                    aria-expanded={menu === op.id}
                    className="icon-btn"
                    onClick={() => setMenu(menu === op.id ? null : op.id)}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {menu === op.id && (
                    <div className="dropdown">
                      <Go to={`/operations/${op.id}/edit`}>Изменить</Go>
                      <Btn
                        className="negative"
                        onClick={() => {
                          setMenu(null);
                          setDeleting(op);
                        }}
                      >
                        Удалить
                      </Btn>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {!filtered.length && (
          <Empty
            title="Нет операций"
            text="Добавьте операцию или измените фильтр."
          >
            <NewOperation />
          </Empty>
        )}
      </Card>
      {deleting && (
        <Confirm
          title="Удалить операцию?"
          text="Связанная заметка будет удалена. Все последующие остатки пересчитаются; при нехватке денег или бумаг удаление будет отклонено."
          onClose={() => setDeleting(null)}
          onConfirm={() => deleteOperation(deleting.id)}
        />
      )}
    </>
  );
}
