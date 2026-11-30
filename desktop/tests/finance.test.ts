import { describe, it, expect } from "vitest";
import {
  decimal,
  ledger,
  portfolio,
  rebalance,
  riskResult,
} from "../src/lib/finance";
import { demoData, demoQuotes, instruments } from "../src/lib/demo";
import type { Operation, Instrument } from "../src/types";
import Decimal from "decimal.js";
let n = 0;
const op = (
  account: string,
  type: Operation["type"],
  qty: number | null,
  price: string | null,
  amount: string | null,
  fee = "0",
  time?: string,
): Operation => ({
  id: String(++n).padStart(5, "0"),
  user_id: "u",
  account_id: account,
  type,
  secid: ["DEPOSIT", "WITHDRAWAL"].includes(type) ? null : "SBER",
  quantity: qty,
  price_rub: price,
  amount_rub: amount,
  fee_rub: fee,
  note: "",
  occurred_at: time ?? `2026-01-${String(n).padStart(2, "0")}T12:00:00Z`,
  created_at: "2026-01-01T00:00:00Z",
  client_request_id: String(n),
});
describe("Денежные расчёты", () => {
  it("нулевая цена / сумма и небезопасно большое количество отклоняются", () => {
    n = 0;
    const deposit = op("a", "DEPOSIT", null, null, "10000");
    expect(() => ledger([deposit, op("a", "BUY", 1, "0", null)])).toThrow();
    expect(() => ledger([op("a", "DEPOSIT", null, null, "0")])).toThrow();
    expect(() =>
      ledger([
        deposit,
        op("a", "BUY", Number.MAX_SAFE_INTEGER + 1, "0.00000001", null),
      ]),
    ).toThrow();
  });
  it("равные даты в разных ISO-форматах и микросекунды сохраняют SQL-порядок", () => {
    n = 0;
    const deposit = op(
      "a",
      "DEPOSIT",
      null,
      null,
      "1000",
      "0",
      "2026-01-01T12:00:00Z",
    );
    const buy = op(
      "a",
      "BUY",
      1,
      "900",
      null,
      "0",
      "2026-01-01T15:00:00+03:00",
    );
    deposit.id = "z";
    buy.id = "a";
    deposit.created_at = "2026-01-01T12:00:00.000001Z";
    buy.created_at = "2026-01-01T12:00:00.000002Z";
    expect(ledger([buy, deposit]).cash.toString()).toBe("100");
  });
  it("seed: 9 операций, 8 позиций, 220301 cash, 609742 value", () => {
    const data = demoData();
    const p = portfolio(data.operations, instruments, demoQuotes());
    expect(data.operations).toHaveLength(9);
    expect(p.positions).toHaveLength(8);
    expect(p.cash.toString()).toBe("220301");
    expect(p.total.toString()).toBe("609742");
  });
  it("взвешивает оставшийся costBasis после продажи по счетам", () => {
    n = 0;
    const ops = [
      op("a", "DEPOSIT", null, null, "10000"),
      op("b", "DEPOSIT", null, null, "10000"),
      op("a", "BUY", 2, "1000", null),
      op("b", "BUY", 3, "1100", null),
    ];
    let p = portfolio(ops, instruments, demoQuotes());
    expect(p.positions[0].average.toString()).toBe("1060");
    const sell = op("a", "SELL", 1, "1050", null);
    p = portfolio([...ops, sell], instruments, demoQuotes());
    expect(p.positions[0].quantity.toString()).toBe("4");
    expect(p.positions[0].average.toString()).toBe("1075");
    expect(() => ledger([...ops, { ...sell, quantity: 3 }])).toThrow(
      "Недостаточно бумаг",
    );
  });
  it("комиссии, полное закрытие и повторная покупка", () => {
    n = 0;
    const ops = [
      op("a", "DEPOSIT", null, null, "10000"),
      op("a", "BUY", 2, "1000", null, "10"),
    ];
    expect(ledger(ops).holdings.get("SBER")!.costBasis.toString()).toBe("2010");
    ops.push(op("a", "SELL", 2, "1200", null, "5"));
    expect(portfolio(ops, instruments, demoQuotes()).positions).toHaveLength(0);
    expect(ledger(ops).cash.toString()).toBe("10385");
    ops.push(op("a", "BUY", 1, "500", null));
    expect(ledger(ops).holdings.get("SBER")!.costBasis.toString()).toBe("500");
  });
  it("блокирует отрицательные будущие остатки после удаления и редактирования", () => {
    n = 0;
    const ops = [
      op("a", "DEPOSIT", null, null, "1000"),
      op("a", "BUY", 1, "900", null),
    ];
    expect(() => ledger(ops.slice(1))).toThrow("Недостаточно денег");
    expect(() => ledger([{ ...ops[0], amount_rub: "800" }, ops[1]])).toThrow(
      "Недостаточно денег",
    );
  });
  it("выплаты не меняют количество, вывод и комиссии уменьшают cash", () => {
    n = 0;
    const ops = [
      op("a", "DEPOSIT", null, null, "1000"),
      op("a", "BUY", 1, "500", null),
      op("a", "DIVIDEND", null, null, "100", "2"),
      op("a", "COUPON", null, null, "30", "1"),
      op("a", "WITHDRAWAL", null, null, "200"),
    ];
    const p = ledger(ops);
    expect(p.cash.toString()).toBe("427");
    expect(p.holdings.get("SBER")!.quantity.toString()).toBe("1");
  });
  it("отклоняет дробное количество, нули, NaN, Infinity и отрицательную комиссию", () => {
    n = 0;
    const deposit = op("a", "DEPOSIT", null, null, "10000");
    for (const qty of [1.2, 0, -1])
      expect(() =>
        ledger([deposit, op("a", "BUY", qty, "100", null)]),
      ).toThrow();
    expect(() =>
      ledger([deposit, op("a", "BUY", 1, "100", null, "-1")]),
    ).toThrow("Комиссия");
    for (const v of ["", NaN, Infinity, "1,2,3"])
      expect(() => decimal(v)).toThrow();
    expect(decimal("1,25").toString()).toBe("1.25");
  });
  it("сортирует одинаковые даты по created_at, id", () => {
    n = 0;
    const a = op(
      "a",
      "DEPOSIT",
      null,
      null,
      "1000",
      "0",
      "2026-01-01T12:00:00Z",
    );
    const b = op("a", "BUY", 1, "100", null, "0", a.occurred_at);
    expect(ledger([b, a]).cash.toString()).toBe("900");
  });
  it("нет котировки: частичная оценка без подстановки цены покупки", () => {
    const data = demoData();
    const p = portfolio(data.operations, instruments, {});
    expect(p.partial).toBe(true);
    expect(p.total.eq(p.cash)).toBe(true);
    expect(p.positions[0].value).toBeNull();
    expect(portfolio([], instruments, {}).total.toString()).toBe("0");
  });
  it("честный план пополнения, цель 0% и прямая ребалансировка", () => {
    const values = {
      stocks: new Decimal(50),
      bonds: new Decimal(30),
      funds: new Decimal(15),
      cash: new Decimal(5),
    };
    const targets = { stocks: 25, bonds: 50, funds: 20, cash: 5 };
    const plan = rebalance(values, targets, true);
    expect(plan.add.toString()).toBe("100");
    expect(plan.deltas.bonds.toString()).toBe("70");
    expect(
      rebalance(values, { ...targets, stocks: 0, bonds: 75 }, true).error,
    ).toBeTruthy();
    const direct = rebalance(values, targets, false);
    expect(direct.deltas.stocks.toString()).toBe("-25");
    expect(
      Object.values(direct.deltas)
        .reduce((s, v) => s.plus(v), new Decimal(0))
        .toString(),
    ).toBe("0");
  });
  it("границы риск-профиля", () => {
    expect(riskResult([0, 0, 0, 2]).targets.bonds).toBe(70);
    expect(riskResult([1, 1, 1, 0]).targets.bonds).toBe(60);
    expect(riskResult([2, 2, 1, 1]).targets.stocks).toBe(50);
  });
});
import { normalizeQuote } from "../src/lib/moex";
describe("Нормализация MOEX", () => {
  const stock = instruments[0];
  const bond = instruments.find((i) => i.asset_class === "bonds") as Instrument;
  const payload = (last: unknown, market: unknown, prev: unknown) => ({
    marketdata: {
      columns: ["LAST", "SECID", "MARKETPRICE", "SYSTIME", "UPDATETIME"],
      data: [[last, stock.secid, market, "2026-11-27 15:42:00", "15:40:00"]],
    },
    securities: {
      columns: ["SECID", "PREVPRICE", "PREVDATE"],
      data: [[stock.secid, prev, "2026-11-26"]],
    },
  });
  it("читает имена колонок, LAST и время цены отдельно от fetchedAt", () => {
    const q = normalizeQuote(
      stock,
      payload(285, null, 270),
      "2026-11-27T12:42:00Z",
    );
    expect(q.priceRub).toBe("285");
    expect(q.quoteTime).toBe("2026-11-27T15:40:00+03:00");
    expect(q.stale).toBe(false);
    expect(q.quoteTime).not.toBe(q.fetchedAt);
  });
  it("LAST null → MARKETPRICE → PREVPRICE, все null не превращаются в ноль", () => {
    expect(normalizeQuote(stock, payload(null, 280, 270)).priceStatus).toBe(
      "market",
    );
    const prev = normalizeQuote(stock, payload(null, null, 270));
    expect(prev.priceStatus).toBe("previous_close");
    expect(prev.quoteTime).toBe("2026-11-26");
    expect(
      normalizeQuote(stock, payload(null, null, null)).priceRub,
    ).toBeNull();
  });
  it("облигация: проценты номинала + достоверный НКД; неизвестный НКД null", () => {
    const data = {
      marketdata: { columns: ["SECID", "LAST"], data: [[bond.secid, 58.41]] },
      securities: {
        columns: ["SECID", "FACEVALUE", "ACCRUEDINT"],
        data: [[bond.secid, 1000, 12.34]],
      },
    };
    expect(normalizeQuote(bond, data).priceRub).toBe("596.44");
    data.securities.data[0][2] = null as unknown as number;
    expect(normalizeQuote(bond, data).priceRub).toBe("584.1");
    expect(normalizeQuote(bond, data).accruedInterestRub).toBeNull();
  });
});
