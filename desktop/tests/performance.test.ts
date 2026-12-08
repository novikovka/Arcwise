import { describe, it, expect } from "vitest";
import { emptyData, demoData, demoQuotes } from "../src/lib/demo";
import { moscowDayStart, portfolioPerformance } from "../src/lib/performance";
import type {
  Account,
  AppData,
  AssetOperation,
  Operation,
  Quote,
} from "../src/types";
const now = Date.parse("2026-12-08T12:00:00Z"),
  start = "2026-12-07T21:00:00.000Z";
const account: Account = {
  id: "a",
  user_id: "u",
  name: "A",
  broker_label: "Банк",
  account_type: "broker",
  cover_id: "sky",
  is_demo: false,
  created_at: "2026-01-01",
};
const quote = (price: string): Quote => ({
  secid: "SBER",
  priceRub: price,
  rawPrice: price,
  priceKind: "rub",
  quoteTime: "2026-12-08T12:00:00Z",
  fetchedAt: "2026-12-08T12:00:00Z",
  source: "synthetic_demo",
  stale: false,
  priceStatus: "demo",
});
function fixture() {
  const d = emptyData("u");
  d.accounts = [account];
  return d;
}
let seq = 0;
function operation(
  type: Operation["type"],
  values: Partial<Operation> = {},
): Operation {
  return {
    id: String(++seq),
    user_id: "u",
    account_id: "a",
    type,
    secid: ["BUY", "SELL", "DIVIDEND", "COUPON"].includes(type) ? "SBER" : null,
    quantity: null,
    price_rub: null,
    amount_rub: null,
    fee_rub: "0",
    note: "",
    created_at: new Date(
      Date.parse("2026-12-08T10:00:00Z") + seq * 1000,
    ).toISOString(),
    occurred_at: "2026-12-08T10:00:00Z",
    client_request_id: String(seq),
    ...values,
  };
}
function native(
  type: AssetOperation["type"],
  values: Partial<AssetOperation> = {},
): AssetOperation {
  return {
    ...operation("DEPOSIT"),
    type,
    private_asset_id: null,
    quantity: null,
    price_rub: null,
    amount_rub: null,
    mood: null,
    ...values,
  };
}
const metrics = (d: AppData, price = "110") =>
  portfolioPerformance(d, { SBER: quote(price) }, {}, now);
describe("Четыре KPI: денежный результат без смешения с пополнениями", () => {
  it("одно пополнение и вывод дают нулевой результат, даже в день операции", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", { amount_rub: "1000" }),
      operation("WITHDRAWAL", { amount_rub: "100" }),
    ];
    expect(metrics(d).allTime?.toString()).toBe("0");
    expect(metrics(d).day?.toString()).toBe("0");
  });
  it("покупка при неизменной цене не создаёт прибыль; комиссия уменьшает результат", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", { amount_rub: "1000" }),
      operation("BUY", { quantity: 5, price_rub: "100" }),
    ];
    expect(metrics(d, "100").allTime?.toString()).toBe("0");
    d.operations[1].fee_rub = "2";
    expect(metrics(d, "100").allTime?.toString()).toBe("-2");
  });
  it("рост, частичная продажа, выплаты и комиссии учтены ровно один раз", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", { amount_rub: "1000" }),
      operation("BUY", { quantity: 5, price_rub: "100", fee_rub: "2" }),
      operation("SELL", { quantity: 2, price_rub: "120", fee_rub: "1" }),
      operation("DIVIDEND", { amount_rub: "10", fee_rub: "1" }),
      operation("COUPON", { amount_rub: "5" }),
      operation("WITHDRAWAL", { amount_rub: "100" }),
    ];
    expect(metrics(d).allTime?.toString()).toBe("81");
    expect(metrics(d).day?.toString()).toBe("81");
  });
  it("дневная оценка учитывает начальный портфель и сегодняшние денежные потоки", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", {
        amount_rub: "500",
        occurred_at: "2026-12-07T10:00:00Z",
      }),
      operation("BUY", { quantity: 1, price_rub: "100", fee_rub: "1" }),
      operation("DEPOSIT", { amount_rub: "200" }),
      operation("DIVIDEND", { amount_rub: "10" }),
      operation("WITHDRAWAL", { amount_rub: "50" }),
    ];
    expect(metrics(d).day?.toString()).toBe("19");
  });
  it("при старой позиции без начальной цены день неизвестен; датированная база даёт результат", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", {
        amount_rub: "1000",
        occurred_at: "2026-12-06T10:00:00Z",
      }),
      operation("BUY", {
        quantity: 5,
        price_rub: "100",
        occurred_at: "2026-12-07T10:00:00Z",
      }),
      operation("DEPOSIT", { amount_rub: "100" }),
    ];
    expect(metrics(d).day).toBeNull();
    expect(metrics(d).dayReason).toContain("на начало");
    expect(
      portfolioPerformance(d, { SBER: quote("110") }, {}, now, {
        at: start,
        quotes: { SBER: quote("100") },
        referenceQuotes: {},
      }).day?.toString(),
    ).toBe("50");
    expect(
      portfolioPerformance(d, { SBER: quote("110") }, {}, now, {
        at: "2026-12-06T21:00:00Z",
        quotes: { SBER: quote("100") },
        referenceQuotes: {},
      }).day,
    ).toBeNull();
  });
  it("ПДС: софинансирование отдельно, перевод накоплений и начальный остаток — не прибыль", () => {
    const d = fixture();
    d.accounts = [{ ...account, account_type: "pds" }];
    d.asset_operations = [
      native("INITIAL_BALANCE", { amount_rub: "100" }),
      native("PENSION_TRANSFER", { amount_rub: "100" }),
      native("COFINANCING", { amount_rub: "50" }),
      native("INVESTMENT_RESULT", { amount_rub: "10" }),
      native("WITHDRAWAL", { amount_rub: "20" }),
    ];
    const p = metrics(d);
    expect(p.allTime?.toString()).toBe("10");
    expect(p.day?.toString()).toBe("10");
    expect(p.cofinancing.toString()).toBe("50");
  });
  it("валюта: внешние покупки / продажи, комиссия и курсовая оценка", () => {
    const d = fixture();
    d.accounts = [{ ...account, account_type: "currency", currency: "USD" }];
    d.asset_operations = [
      native("BUY", { quantity: "10", price_rub: "100", fee_rub: "1" }),
      native("SELL", { quantity: "4", price_rub: "120", fee_rub: "1" }),
    ];
    const p = portfolioPerformance(
      d,
      {},
      {
        USD: {
          code: "USD",
          priceRub: "110",
          asOf: "2026-12-08",
          fetchedAt: "2026-12-08T12:00:00Z",
          source: "CBR",
          stale: false,
          unit: "currency",
        },
      },
      now,
    );
    expect(p.allTime?.toString()).toBe("138");
    d.asset_operations[0] = {
      ...d.asset_operations[0],
      type: "DEPOSIT",
      price_rub: null,
      fee_rub: "0",
    };
    expect(portfolioPerformance(d, {}, {}, now).allTime).toBeNull();
  });
  it("неизвестная текущая цена не превращается в ноль и не окрашивается как прибыль", () => {
    const d = fixture();
    d.operations = [
      operation("DEPOSIT", { amount_rub: "1000" }),
      operation("BUY", { quantity: 1, price_rub: "100" }),
    ];
    expect(portfolioPerformance(d, {}, {}, now).allTime).toBeNull();
    expect(portfolioPerformance(d, {}, {}, now).day).toBeNull();
  });
  it("граница дня — Москва, включая полночь и переход месяца", () => {
    expect(moscowDayStart(now)).toBe(Date.parse(start));
    expect(moscowDayStart(Date.parse("2026-12-31T21:01:00Z"))).toBe(
      Date.parse("2026-12-31T21:00:00Z"),
    );
  });
  it("исходное демо: результат выведен из операций, не из суммы на PNG", () => {
    const d = demoData(),
      p = portfolioPerformance(d, demoQuotes(), {});
    expect(p.allTime?.toFixed(2)).toBe("9742.00");
    expect(p.day).toBeNull();
  });
});
