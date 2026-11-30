import { Decimal } from "decimal.js";
import { completeTargets } from "./asset-classes.ts";
import type {
  AssetClass,
  Instrument,
  Operation,
  Quote,
  Targets,
} from "../types.ts";
Decimal.set({
  precision: 36,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -100,
  toExpPos: 100,
});
export function decimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || String(value).trim() === "")
    throw new Error("Введите число");
  const normalized = String(value).trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized))
    throw new Error("Введите корректное число");
  const n = new Decimal(normalized);
  if (!n.isFinite()) throw new Error("Число должно быть конечным");
  return n;
}
function compareTime(a: string, b: string) {
  const milliseconds = Date.parse(a) - Date.parse(b);
  if (milliseconds !== 0) return milliseconds;
  const fractional = (value: string) =>
    (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").slice(3, 6);
  return fractional(a).localeCompare(fractional(b));
}
export const sorted = <
  T extends { occurred_at: string; created_at: string; id: string },
>(
  ops: T[],
) =>
  [...ops].sort(
    (a, b) =>
      compareTime(a.occurred_at, b.occurred_at) ||
      compareTime(a.created_at, b.created_at) ||
      a.id.localeCompare(b.id),
  );
export interface Ledger {
  cash: Decimal;
  holdings: Map<string, { quantity: Decimal; costBasis: Decimal }>;
}
export function ledger(operations: Operation[]): Ledger {
  const cashByAccount = new Map<string, Decimal>();
  const holdingsByAccount = new Map<
    string,
    { quantity: Decimal; costBasis: Decimal }
  >();
  for (const op of sorted(operations)) {
    const fee = decimal(op.fee_rub);
    if (fee.isNegative())
      throw new Error("Комиссия не может быть отрицательной");
    let cash = cashByAccount.get(op.account_id) ?? new Decimal(0);
    const key = `${op.account_id}:${op.secid}`;
    const pos = holdingsByAccount.get(key) ?? {
      quantity: new Decimal(0),
      costBasis: new Decimal(0),
    };
    if (op.type === "BUY" || op.type === "SELL") {
      if (!op.secid) throw new Error("Выберите бумагу");
      const qty = decimal(op.quantity),
        price = decimal(op.price_rub);
      if (
        !qty.isInteger() ||
        !qty.gt(0) ||
        qty.gt(Number.MAX_SAFE_INTEGER) ||
        !price.gt(0)
      )
        throw new Error("Количество — целое положительное, цена больше нуля");
      if (op.type === "BUY") {
        cash = cash.minus(qty.times(price).plus(fee));
        pos.costBasis = pos.costBasis.plus(qty.times(price).plus(fee));
        pos.quantity = pos.quantity.plus(qty);
      } else {
        if (qty.gt(pos.quantity))
          throw new Error("Недостаточно бумаг на счёте к дате операции");
        cash = cash.plus(qty.times(price).minus(fee));
        pos.costBasis = pos.costBasis.minus(
          pos.costBasis.div(pos.quantity).times(qty),
        );
        pos.quantity = pos.quantity.minus(qty);
        if (pos.quantity.isZero()) pos.costBasis = new Decimal(0);
      }
      holdingsByAccount.set(key, pos);
    } else {
      const amount = decimal(op.amount_rub);
      if (!amount.gt(0)) throw new Error("Сумма должна быть больше нуля");
      if (["COUPON", "DIVIDEND"].includes(op.type) && !op.secid)
        throw new Error("Выберите бумагу для выплаты");
      if (["DEPOSIT", "WITHDRAWAL"].includes(op.type) && !fee.isZero())
        throw new Error("Пополнение и вывод: комиссия должна быть нулевой");
      cash =
        op.type === "WITHDRAWAL"
          ? cash.minus(amount)
          : op.type === "DEPOSIT"
            ? cash.plus(amount)
            : cash.plus(amount.minus(fee));
    }
    if (cash.lt(0))
      throw new Error(
        "Недостаточно денег на счёте. Сначала добавьте пополнение. Проверьте также последующие операции.",
      );
    cashByAccount.set(op.account_id, cash);
  }
  const holdings: Ledger["holdings"] = new Map();
  for (const [key, pos] of holdingsByAccount) {
    const secid = key.slice(key.indexOf(":") + 1),
      previous = holdings.get(secid) ?? {
        quantity: new Decimal(0),
        costBasis: new Decimal(0),
      };
    holdings.set(secid, {
      quantity: previous.quantity.plus(pos.quantity),
      costBasis: previous.costBasis.plus(pos.costBasis),
    });
  }
  return {
    cash: [...cashByAccount.values()].reduce(
      (s, x) => s.plus(x),
      new Decimal(0),
    ),
    holdings,
  };
}
export function portfolio(
  operations: Operation[],
  instruments: Instrument[],
  quotes: Record<string, Quote>,
) {
  const state = ledger(operations);
  const classes: Record<AssetClass, Decimal> = {
    stocks: new Decimal(0),
    bonds: new Decimal(0),
    funds: new Decimal(0),
    cash: state.cash,
    currency: new Decimal(0),
    metals: new Decimal(0),
    pds: new Decimal(0),
    dfa: new Decimal(0),
  };
  const positions = [...state.holdings]
    .filter(([, p]) => p.quantity.gt(0))
    .map(([secid, p]) => {
      const instrument = instruments.find((i) => i.secid === secid);
      const quote = quotes[secid];
      const price = quote?.priceRub == null ? null : decimal(quote.priceRub);
      const value = price === null ? null : p.quantity.times(price);
      if (value && instrument)
        classes[instrument.asset_class] =
          classes[instrument.asset_class].plus(value);
      const unrealized = value === null ? null : value.minus(p.costBasis);
      return {
        secid,
        ...p,
        instrument,
        quote,
        price,
        value,
        average: p.costBasis.div(p.quantity),
        unrealized,
        percent:
          unrealized === null || p.costBasis.isZero()
            ? null
            : unrealized.div(p.costBasis).times(100),
      };
    });
  const total = Object.values(classes).reduce(
    (s, x) => s.plus(x),
    new Decimal(0),
  );
  const partial = positions.some((p) => p.value === null);
  const accruedUnknown = positions.some(
    (p) =>
      p.instrument?.asset_class === "bonds" &&
      p.quote?.source === "MOEX" &&
      p.quote.accruedInterestRub == null,
  );
  const unrealized = positions.reduce(
    (s, p) => (p.unrealized ? s.plus(p.unrealized) : s),
    new Decimal(0),
  );
  return {
    positions,
    classes,
    total,
    cash: state.cash,
    unrealized,
    partial,
    accruedUnknown,
  };
}
export function rebalance(
  inputValues: Partial<Record<AssetClass, Decimal>>,
  inputTargets: Partial<Targets>,
  noSales: boolean,
) {
  const values = Object.fromEntries(
    Object.keys(completeTargets({})).map((k) => [
      k,
      inputValues[k as AssetClass] ?? new Decimal(0),
    ]),
  ) as Record<AssetClass, Decimal>;
  const targets = completeTargets(inputTargets);
  const total = Object.values(values).reduce(
    (s, v) => s.plus(v),
    new Decimal(0),
  );
  const keys = Object.keys(values) as AssetClass[];
  if (noSales && keys.some((k) => targets[k] === 0 && values[k].gt(0)))
    return {
      error:
        "При ненулевой позиции с целью 0% точная структура без продаж недостижима.",
      add: new Decimal(0),
      deltas: values,
    };
  const future = noSales
    ? Decimal.max(
        total,
        ...keys
          .filter((k) => targets[k] > 0)
          .map((k) => values[k].div(decimal(targets[k]).div(100))),
      )
    : total;
  return {
    error: null,
    add: future.minus(total),
    deltas: Object.fromEntries(
      keys.map((k) => [k, future.times(targets[k]).div(100).minus(values[k])]),
    ) as Record<AssetClass, Decimal>,
  };
}
export function riskResult(answers: number[]) {
  const score = answers.reduce((s, a) => s + a, 0);
  const targets: Targets = completeTargets(
    score <= 2
      ? { bonds: 70, funds: 15, stocks: 10, cash: 5 }
      : score <= 5
        ? { bonds: 60, funds: 20, stocks: 15, cash: 5 }
        : { bonds: 25, funds: 20, stocks: 50, cash: 5 },
  );
  return {
    score,
    targets,
    label:
      score <= 2
        ? "Консервативный"
        : score <= 5
          ? "Умеренно-консервативный"
          : "Умеренно-агрессивный",
  };
}
export const rub = (value: Decimal.Value | null | undefined, digits = 0) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      }).format(Number(value)) + " ₽";
export const num = (value: Decimal.Value | null | undefined, digits = 1) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits }).format(
        Number(value),
      );
