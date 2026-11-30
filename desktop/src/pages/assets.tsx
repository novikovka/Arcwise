import { useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useApp, message } from "../store";
import { assetLedger, type ExtraPosition } from "../lib/asset-finance";
import {
  assetOperationNames,
  availableAssetOperations,
  nativeUnit,
  ACCOUNT_TYPES,
} from "../lib/account-types";
import { decimal, num, rub } from "../lib/finance";
import { uid } from "../lib/demo";
import { DECISION_MOODS } from "../lib/moods";
import {
  Btn,
  Card,
  Definition,
  ErrorBox,
  Field,
  Go,
  Modal,
  Title,
} from "../components/ui";
import type {
  Account,
  AssetOperation,
  AssetOperationType,
  DecisionMood,
  PrivateAsset,
} from "../types";
export function ValuationFields({
  price,
  date,
  source,
  setPrice,
  setDate,
  setSource,
}: {
  price: string;
  date: string;
  source: string;
  setPrice: (v: string) => void;
  setDate: (v: string) => void;
  setSource: (v: string) => void;
}) {
  return (
    <>
      <Field label="Оценка за единицу, ₽">
        <input
          inputMode="decimal"
          type="number"
          min="0"
          step="any"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Не задана"
        />
      </Field>
      {price !== "" && (
        <>
          <Field label="Дата оценки">
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Источник оценки">
            <input
              required
              maxLength={300}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Например, выписка банка / платформа ЦФА"
            />
          </Field>
        </>
      )}
    </>
  );
}
function AssetEditor({
  account,
  asset,
  onClose,
}: {
  account: Account;
  asset?: PrivateAsset;
  onClose: () => void;
}) {
  const app = useApp();
  const [title, setTitle] = useState(asset?.title ?? ""),
    [issuer, setIssuer] = useState(asset?.issuer_name ?? ""),
    [identifier, setIdentifier] = useState(asset?.identifier ?? ""),
    [maturity, setMaturity] = useState(asset?.maturity_date ?? ""),
    [price, setPrice] = useState(asset?.valuation_price_rub ?? ""),
    [date, setDate] = useState(
      asset?.valuation_as_of ?? new Date().toISOString().slice(0, 10),
    ),
    [source, setSource] = useState(asset?.valuation_source ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title={asset ? "Изменить выпуск ЦФА" : "Новый выпуск ЦФА"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await app.savePrivateAsset({
              id: asset?.id ?? uid(),
              user_id: app.user?.id ?? "preview",
              account_id: account.id,
              title,
              issuer_name: issuer,
              identifier,
              maturity_date: maturity || null,
              valuation_price_rub:
                price === "" ? null : decimal(price).toString(),
              valuation_as_of: price === "" ? null : date,
              valuation_source: source,
              created_at: asset?.created_at ?? new Date().toISOString(),
            });
            onClose();
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Название выпуска">
          <input
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Эмитент">
          <input
            required
            maxLength={160}
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
          />
        </Field>
        <Field label="Идентификатор выпуска">
          <input
            maxLength={120}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </Field>
        <Field label="Дата погашения">
          <input
            type="date"
            value={maturity}
            onChange={(e) => setMaturity(e.target.value)}
          />
        </Field>
        <ValuationFields
          {...{ price, date, source, setPrice, setDate, setSource }}
        />
        <p className="small muted">
          Оценка вводится вручную по данным платформы. ЦФА без цены остаются в
          портфеле с пометкой «Нет цены». Сведения об эмитенте введены
          пользователем и не являются проверенным рейтингом.
        </p>
        <ErrorBox>{error}</ErrorBox>
        <div className="actions modal-actions">
          <Btn primary disabled={busy}>
            Сохранить выпуск
          </Btn>
          {asset && (
            <Btn
              type="button"
              disabled={
                busy ||
                app.data.asset_operations.some(
                  (o) => o.private_asset_id === asset.id,
                )
              }
              title="Удаление доступно, пока у выпуска нет операций"
              onClick={async () => {
                setBusy(true);
                try {
                  await app.deletePrivateAsset(asset.id);
                  onClose();
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Удалить выпуск
            </Btn>
          )}
        </div>
      </form>
    </Modal>
  );
}
export function PrivateAssets({ account }: { account: Account }) {
  const { data } = useApp();
  const [edit, setEdit] = useState<PrivateAsset | null | undefined>(undefined);
  return (
    <Card className="native-section">
      <div className="section-heading">
        <h2>Выпуски ЦФА · {account.name}</h2>
        <Btn onClick={() => setEdit(null)}>Добавить выпуск ЦФА</Btn>
      </div>
      {data.private_assets
        .filter((a) => a.account_id === account.id)
        .map((a) => (
          <div className="definition" key={a.id}>
            <span>
              <b>{a.title}</b>
              <small className="muted">
                {" "}
                {a.issuer_name} · {a.identifier || "без идентификатора"}
              </small>
            </span>
            <Btn onClick={() => setEdit(a)}>Оценка и реквизиты</Btn>
          </div>
        ))}
      <p className="small muted">
        Смарт-счёт Т-Инвестиций предназначен для ЦФА. Покупки, погашения и доход
        учитываются по фактическим данным платформы.
      </p>
      {edit !== undefined && (
        <AssetEditor
          account={account}
          asset={edit ?? undefined}
          onClose={() => setEdit(undefined)}
        />
      )}
    </Card>
  );
}
export function ExtraPositions({ positions }: { positions: ExtraPosition[] }) {
  const [edit, setEdit] = useState<ExtraPosition | null>(null);
  const app = useApp();
  const [price, setPrice] = useState(""),
    [date, setDate] = useState(""),
    [source, setSource] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      {positions.length > 0 && (
        <Card className="native-section native-assets">
          <div className="section-heading">
            <h2>Валюта, металлы, ЦФА и ПДС</h2>
            <Btn
              disabled={app.refreshing}
              onClick={() => void app.refreshQuotes()}
            >
              {app.refreshing ? "Обновляем…" : "Обновить цены"}
            </Btn>
          </div>
          <ErrorBox>{app.quoteError}</ErrorBox>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>АКТИВ / СЧЁТ</th>
                  <th>ОСТАТОК</th>
                  <th>ОЦЕНКА, ₽ / ЕД.</th>
                  <th>СТОИМОСТЬ</th>
                  <th>РЕЗУЛЬТАТ</th>
                  <th>ИСТОЧНИК</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.account.id + p.id}>
                    <td>
                      <b className="native-title">{p.title}</b>
                      <small className="muted"> {p.account.name}</small>
                      <div className="actions">
                        <Go to={"/operations/new?account=" + p.account.id}>
                          Операция
                        </Go>
                        {p.assetClass !== "pds" &&
                          !(
                            p.account.account_type === "currency" &&
                            p.account.currency === "RUB"
                          ) && (
                            <Btn
                              onClick={() => {
                                setEdit(p);
                                const v = p.privateAsset ?? p.account;
                                setPrice(v.valuation_price_rub ?? "");
                                setDate(
                                  v.valuation_as_of ??
                                    new Date().toISOString().slice(0, 10),
                                );
                                setSource(v.valuation_source ?? "");
                                setError("");
                              }}
                            >
                              Оценка
                            </Btn>
                          )}
                      </div>
                    </td>
                    <td>
                      {num(p.quantity, 8)} {p.unit}
                    </td>
                    <td>{rub(p.priceRub, 4)}</td>
                    <td>
                      <b>{rub(p.value)}</b>
                    </td>
                    <td>
                      {p.assetClass === "pds"
                        ? "По фактическим начислениям"
                        : rub(p.unrealized)}
                    </td>
                    <td className="small">
                      {p.source}
                      {p.asOf && (
                        <small>
                          {" "}
                          · {new Date(p.asOf).toLocaleDateString("ru-RU")}
                        </small>
                      )}
                      {p.stale && (
                        <small className="warning">
                          {" "}
                          · Устарела / проверьте дату
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            Курсы ЦБ РФ — справочные рубли за единицу валюты / грамм металла.
            Они могут отличаться от цены банка. Ручная оценка имеет приоритет;
            очистите её, чтобы использовать ЦБ РФ. Нереализованный результат
            требует известной себестоимости. ПДС не включается в этот
            показатель.
          </p>
        </Card>
      )}
      {edit &&
        (edit.privateAsset ? (
          <AssetEditor
            account={edit.account}
            asset={edit.privateAsset}
            onClose={() => setEdit(null)}
          />
        ) : (
          <Modal title="Ручная оценка актива" onClose={() => setEdit(null)}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await app.saveAccount({
                    ...edit.account,
                    valuation_price_rub:
                      price === "" ? null : decimal(price).toString(),
                    valuation_as_of: price === "" ? null : date,
                    valuation_source: source,
                  });
                  setEdit(null);
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <p>
                {edit.title} · цена за {edit.unit === "г" ? "грамм" : edit.unit}
              </p>
              <ValuationFields
                {...{ price, date, source, setPrice, setDate, setSource }}
              />
              <ErrorBox>{error}</ErrorBox>
              <Btn primary disabled={busy}>
                Сохранить оценку
              </Btn>
            </form>
          </Modal>
        ))}
    </>
  );
}
export function NativeOperationForm({
  account,
  existing,
  onAccountChange,
}: {
  account: Account;
  existing?: AssetOperation;
  onAccountChange: (id: string) => void;
}) {
  const app = useApp(),
    navigate = useNavigate();
  const { data } = app;
  const available = availableAssetOperations(account.account_type),
    unit = nativeUnit(account);
  const [type, setType] = useState<AssetOperationType>(
    existing?.type ?? available[0],
  );
  const [asset, setAsset] = useState(
    existing?.private_asset_id ??
      data.private_assets.find((a) => a.account_id === account.id)?.id ??
      "",
  );
  const local = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };
  const [when, setWhen] = useState(
    local(existing?.occurred_at ?? new Date().toISOString()),
  );
  const [quantity, setQuantity] = useState(existing?.quantity ?? ""),
    [price, setPrice] = useState(existing?.price_rub ?? ""),
    [amount, setAmount] = useState(existing?.amount_rub ?? ""),
    [fee, setFee] = useState(existing?.fee_rub ?? "0"),
    [note, setNote] = useState(existing?.note ?? ""),
    [mood, setMood] = useState<DecisionMood | "">(existing?.mood ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const request = useRef<{ signature: string; op: AssetOperation } | null>(
    null,
  );
  const smart = account.account_type === "smart",
    pds = account.account_type === "pds",
    cash = pds || (smart && ["DEPOSIT", "WITHDRAWAL", "INCOME"].includes(type)),
    trade = ["BUY", "SELL"].includes(type),
    redemption = type === "REDEMPTION",
    linked = smart && !["DEPOSIT", "WITHDRAWAL"].includes(type);
  const make = (): AssetOperation => ({
    id: existing?.id ?? uid(),
    user_id: app.user?.id ?? "preview",
    account_id: account.id,
    type,
    private_asset_id: linked ? asset : null,
    occurred_at: new Date(when).toISOString(),
    created_at: existing?.created_at ?? new Date().toISOString(),
    client_request_id: existing?.client_request_id ?? uid(),
    quantity: cash ? null : decimal(quantity).toString(),
    price_rub:
      !cash && !redemption && type !== "INCOME" && price !== ""
        ? decimal(price).toString()
        : null,
    amount_rub: cash || redemption ? decimal(amount).toString() : null,
    fee_rub:
      trade || redemption || (smart && type === "INCOME")
        ? decimal(fee).toString()
        : "0",
    note: note.trim(),
    mood: mood || null,
  });
  let before: ReturnType<typeof assetLedger> | null = null,
    after: ReturnType<typeof assetLedger> | null = null,
    previewError = "";
  try {
    before = assetLedger(account, data.asset_operations, data.private_assets);
    after = assetLedger(
      account,
      [...data.asset_operations.filter((o) => o.id !== existing?.id), make()],
      data.private_assets,
    );
  } catch (e) {
    previewError = message(e);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const op = make(),
        signature = JSON.stringify({
          ...op,
          id: "",
          created_at: "",
          client_request_id: "",
        });
      if (request.current?.signature !== signature)
        request.current = { signature, op };
      await app.saveAssetOperation(request.current.op, !!existing);
      navigate("/operations?account=" + account.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const key = smart ? asset : account.id;
  return (
    <>
      <Go className="back" to="/operations">
        ‹ Журнал операций
      </Go>
      <Title
        title={existing ? "Изменить операцию" : "Новая операция"}
        eyebrow={ACCOUNT_TYPES[account.account_type].description}
      />
      <div className="grid form-layout">
        <Card>
          <form onSubmit={submit}>
            <Field label="Счёт">
              <select
                aria-label="Счёт"
                disabled={!!existing}
                value={account.id}
                onChange={(e) => onAccountChange(e.target.value)}
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Тип операции">
              <select
                aria-label="Тип операции"
                value={type}
                onChange={(e) => setType(e.target.value as AssetOperationType)}
              >
                {available.map((t) => (
                  <option key={t} value={t}>
                    {assetOperationNames[t]}
                    {t === "INCOME" && !smart ? " · в валюте счёта" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Дата и время">
              <input
                required
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
            </Field>
            {linked && (
              <Field label="Выпуск ЦФА">
                <select
                  required
                  value={asset}
                  onChange={(e) => setAsset(e.target.value)}
                >
                  <option value="" disabled>
                    Выберите выпуск
                  </option>
                  {data.private_assets
                    .filter((a) => a.account_id === account.id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                </select>
                <Go to={"/portfolio?account=" + account.id}>
                  Добавить / изменить выпуск
                </Go>
              </Field>
            )}
            {!cash && (
              <Field label={"Количество, " + (smart ? "ед. ЦФА" : unit)}>
                <input
                  required
                  type="number"
                  min="0.00000001"
                  max="1000000000000"
                  step="0.00000001"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
            )}
            {!cash && !redemption && type !== "INCOME" && (
              <Field
                label={
                  (trade ? "Фактическая цена, ₽ за " : "Себестоимость, ₽ за ") +
                  (account.account_type === "metal"
                    ? "грамм"
                    : smart
                      ? "ед. ЦФА"
                      : unit)
                }
              >
                <input
                  required={trade}
                  type="number"
                  min="0.00000001"
                  step="any"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="Неизвестна"
                />
              </Field>
            )}
            {(cash || redemption) && (
              <Field
                label={
                  type === "INVESTMENT_RESULT"
                    ? "Фактический инвестиционный результат, ₽"
                    : "Сумма, ₽"
                }
              >
                <input
                  required
                  type="number"
                  min={type === "INVESTMENT_RESULT" ? undefined : "0.01"}
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Field>
            )}
            {(trade || redemption || (smart && type === "INCOME")) && (
              <Field label="Комиссия, ₽">
                <input
                  required
                  type="number"
                  min="0"
                  step="any"
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                />
              </Field>
            )}
            <Field label="Заметка">
              <textarea
                maxLength={4000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <Field label="Настроение">
              <select
                aria-label="Настроение"
                value={mood}
                onChange={(e) => setMood(e.target.value as DecisionMood | "")}
              >
                <option value="">Не указывать</option>
                {DECISION_MOODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <ErrorBox>{error}</ErrorBox>
            <Btn primary disabled={busy || !!previewError}>
              {busy ? "Сохраняем…" : "Сохранить операцию"}
            </Btn>
          </form>
        </Card>
        <div className="stack">
          <Card>
            <h2>После сохранения</h2>
            {pds || smart ? (
              <Definition
                label={pds ? "Остаток ПДС" : "Деньги смарт-счёта"}
                value={`${rub(before?.cashRub)} → ${rub(after?.cashRub)}`}
              />
            ) : null}
            {!pds && (
              <Definition
                label={"Остаток, " + (smart ? "ед." : unit)}
                value={`${num(before?.holdings.get(key)?.quantity ?? 0, 8)} → ${num(after?.holdings.get(key)?.quantity ?? 0, 8)}`}
              />
            )}
            <p className="warning small">{previewError}</p>
            <p className="small muted">
              {pds
                ? "Вносите только фактически зачисленные суммы. Софинансирование и льготы автоматически не начисляются. Результат может быть отрицательным и уже включает удержанные расходы. Начальный остаток задаётся один раз."
                : smart
                  ? "Покупка списывает рубли, продажа и погашение возвращают рубли на этот смарт-счёт. Доход указывается отдельно по выпуску."
                  : "Покупка и продажа меняют количество актива. Рубли расчётов находятся вне этого счёта; при необходимости отдельно внесите денежную операцию на другом счёте."}
            </p>
          </Card>
          <Card className="operation-risk">
            <div className="eyebrow">СООТВЕТСТВИЕ РИСК-ПРОФИЛЮ</div>
            <h2>
              {smart
                ? "Кредитный риск эмитента ЦФА"
                : pds
                  ? "Долгосрочные ограничения ПДС"
                  : account.account_type === "metal"
                    ? "Ценовой риск металла"
                    : "Валютный риск"}
            </h2>
            <p>
              {smart
                ? "Соответствие классу активов не подтверждает надёжность выпуска. Проверенного рейтинга эмитента и условий выпуска в системе нет — соответствие риск-профилю не установлено."
                : pds
                  ? "Учитывайте срок договора, условия выплат и досрочного расторжения. Начисленный результат не гарантирует будущую доходность."
                  : "Рублёвая оценка может снижаться. Курс ЦБ РФ не отражает банковский спред; обезличенный металл также несёт риск банка."}
            </p>
            <p className="small muted">
              Профиль:{" "}
              {data.risk.score <= 2
                ? "консервативный"
                : data.risk.score <= 5
                  ? "умеренный"
                  : "агрессивный"}
              .{" "}
              {smart
                ? "Проверьте условия обязательств эмитента и ограничения обращения."
                : "Проверьте, соответствует ли риск и срок владения вашим ответам в анкете."}
            </p>
            <Go to="/risk-profile">Мой риск-профиль</Go>
          </Card>
        </div>
      </div>
    </>
  );
}
