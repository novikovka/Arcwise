import { describe, it, expect } from "vitest";
import {
  assetLedger,
  combinedPortfolio,
  extraPortfolio,
} from "../src/lib/asset-finance";
import { parseCurrencies, parseMetals } from "../src/lib/reference-quotes";
import { rebalance } from "../src/lib/finance";
import type { Account, AssetOperation, PrivateAsset } from "../src/types";
const account = (type: Account["account_type"], id = type): Account => ({
  id,
  user_id: "a",
  name: type,
  broker_label: "Тест",
  account_type: type,
  currency: type === "currency" ? "USD" : "RUB",
  metal_code: type === "metal" ? "XAU" : null,
  cover_id: "violet",
  is_demo: false,
  created_at: "2026-01-01T00:00:00Z",
});
let seq = 0;
const op = (
  a: Account,
  type: AssetOperation["type"],
  fields: Partial<AssetOperation> = {},
): AssetOperation => ({
  id: `op-${++seq}`,
  user_id: "a",
  account_id: a.id,
  type,
  private_asset_id: null,
  occurred_at: `2026-01-${String(seq).padStart(2, "0")}T12:00:00Z`,
  created_at: "2026-01-01T00:00:00Z",
  client_request_id: `key-${seq}`,
  quantity: null,
  price_rub: null,
  amount_rub: null,
  fee_rub: "0",
  note: "",
  mood: null,
  ...fields,
});
const issue = (a: Account): PrivateAsset => ({
  id: "issue",
  account_id: a.id,
  user_id: "a",
  title: "Выпуск",
  identifier: "T1",
  issuer_name: "Эмитент",
  maturity_date: null,
  valuation_price_rub: null,
  valuation_as_of: null,
  valuation_source: "",
  created_at: a.created_at,
});
describe("Мультиактивный учёт — точные количества и фактические потоки", () => {
  it("валюта: дробный остаток, внешние рубли, средняя себестоимость и комиссия", () => {
    const a = account("currency"),
      ops = [
        op(a, "BUY", {
          quantity: "10.00000001",
          price_rub: "90",
          fee_rub: "1",
        }),
        op(a, "SELL", {
          quantity: "0.00000001",
          price_rub: "100",
          fee_rub: "0",
        }),
      ];
    const p = assetLedger(a, ops, []);
    expect(p.cashRub.toString()).toBe("0");
    expect(p.holdings.get(a.id)?.quantity.toString()).toBe("10");
    expect(p.realizedRub!.gt(0)).toBe(true);
  });
  it("металлы: граммы, продажа и защита последующих остатков при удалении / правке", () => {
    const a = account("metal"),
      buy = op(a, "BUY", { quantity: "2.12345678", price_rub: "8000" }),
      sell = op(a, "SELL", { quantity: "2", price_rub: "9000" });
    expect(
      assetLedger(a, [sell, buy], []).holdings.get(a.id)?.quantity.toString(),
    ).toBe("0.12345678");
    expect(() => assetLedger(a, [sell], [])).toThrow("Недостаточно единиц");
    expect(() => assetLedger(a, [{ ...buy, quantity: "1" }, sell], [])).toThrow(
      "Недостаточно единиц",
    );
    expect(() =>
      assetLedger(a, [{ ...buy, quantity: "0.000000001" }], []),
    ).toThrow("8 знаков");
  });
  it("неизвестная себестоимость не заменяется рыночной ценой", () => {
    const a = account("currency");
    const ops = [op(a, "DEPOSIT", { quantity: "5" })];
    const p = extraPortfolio([a], ops, [], {
      USD: {
        code: "USD",
        priceRub: "100",
        asOf: "2026-11-30",
        fetchedAt: "2026-11-30T12:00:00Z",
        unit: "currency",
        source: "CBR",
        stale: false,
      },
    });
    expect(p.total.toString()).toBe("500");
    expect(p.positions[0].unrealized).toBeNull();
    expect(p.positions[0].costBasis).toBeNull();
    expect(p.partial).toBe(false);
  });
  it("ЦФА: собственные выпуски, рубли, доход и частичное погашение", () => {
    const a = account("smart"),
      asset = issue(a);
    const ops = [
      op(a, "DEPOSIT", { amount_rub: "5000" }),
      op(a, "BUY", {
        private_asset_id: asset.id,
        quantity: "3.5",
        price_rub: "1000",
        fee_rub: "5",
      }),
      op(a, "INCOME", { private_asset_id: asset.id, amount_rub: "100" }),
      op(a, "REDEMPTION", {
        private_asset_id: asset.id,
        quantity: "1.5",
        amount_rub: "1600",
        fee_rub: "1",
      }),
    ];
    const p = assetLedger(a, ops, [asset]);
    expect(p.cashRub.toString()).toBe("3194");
    expect(p.holdings.get(asset.id)?.quantity.toString()).toBe("2");
    const v = extraPortfolio([a], ops, [asset], {
      RUB: {
        code: "RUB",
        priceRub: "1",
        source: "CBR",
        unit: "currency",
        stale: false,
        asOf: "2026-11-30",
        fetchedAt: "2026-11-30",
      },
    });
    expect(v.partial).toBe(true);
    expect(v.positions[0].value).toBeNull();
    expect(v.total.toString()).toBe("3194");
    const zero = extraPortfolio(
      [a],
      ops,
      [
        {
          ...asset,
          valuation_price_rub: "0",
          valuation_as_of: "2026-11-30",
          valuation_source: "Платформа",
        },
      ],
      {},
    );
    expect(zero.partial).toBe(false);
    expect(zero.positions[0].value?.toString()).toBe("0");
    expect(() =>
      assetLedger(
        a,
        [ops[0], { ...ops[1], private_asset_id: "other" }],
        [asset],
      ),
    ).toThrow("недоступен");
  });
  it("ПДС: взносы, фактическая господдержка, перевод, убыток и выплата — раздельно", () => {
    const a = account("pds"),
      ops = [
        op(a, "INITIAL_BALANCE", { amount_rub: "100" }),
        op(a, "DEPOSIT", { amount_rub: "36000" }),
        op(a, "COFINANCING", { amount_rub: "12000" }),
        op(a, "PENSION_TRANSFER", { amount_rub: "1000" }),
        op(a, "INVESTMENT_RESULT", { amount_rub: "-100" }),
        op(a, "WITHDRAWAL", { amount_rub: "2000" }),
      ];
    const p = assetLedger(a, ops, []);
    expect(p.cashRub.toString()).toBe("47000");
    expect(p.pds.state.toString()).toBe("12000");
    expect(p.pds.investment.toString()).toBe("-100");
    expect(p.pds.personal.toString()).toBe("36000");
    expect(() =>
      assetLedger(
        a,
        [...ops, op(a, "INITIAL_BALANCE", { amount_rub: "1" })],
        [],
      ),
    ).toThrow("уже задан");
    expect(() =>
      assetLedger(a, [op(a, "INVESTMENT_RESULT", { amount_rub: "-1" })], []),
    ).toThrow("Недостаточно средств");
  });
  it("консолидация 8 классов, ручная оценка приоритетна, общая сумма и цели", () => {
    const a = {
        ...account("currency"),
        valuation_price_rub: "110",
        valuation_as_of: "2026-11-30",
        valuation_source: "Банк",
      },
      b = account("pds"),
      ops = [
        op(a, "DEPOSIT", { quantity: "10" }),
        op(b, "DEPOSIT", { amount_rub: "900" }),
      ];
    const p = combinedPortfolio([], [], {}, [a, b], ops, [], {});
    expect(p.total.toString()).toBe("2000");
    expect(p.classes.currency.toString()).toBe("1100");
    expect(p.classes.pds.toString()).toBe("900");
    expect(p.cash.toString()).toBe("0");
    expect(p.unrealizedPartial).toBe(true);
    const plan = rebalance(p.classes, { currency: 50, pds: 50 }, false);
    expect(plan.deltas.currency.toString()).toBe("-100");
    expect(plan.deltas.pds.toString()).toBe("100");
  });
  it("ЦБ: номинал валюты, граммы металла, последняя дата и пустые ответы", () => {
    const fx = parseCurrencies(
      '<ValCurs Date="30.11.2026"><Valute ID="X"><CharCode>JPY</CharCode><Nominal>100</Nominal><Value>59,1234</Value></Valute></ValCurs>',
      "2026-11-30T12:00:00Z",
    );
    expect(fx[0].priceRub).toBe("0.591234");
    const m = parseMetals(
      '<Metall><Record Date="29.11.2026" Code="1"><Buy>8 000,50</Buy></Record><Record Date="30.11.2026" Code="1"><Buy>8100,75</Buy></Record></Metall>',
      "2026-11-30T12:00:00Z",
    );
    expect(m[0].priceRub).toBe("8100.75");
    expect(m[0].unit).toBe("gram");
    expect(() => parseCurrencies("<error/>")).toThrow();
    expect(() => parseMetals("<error/>")).toThrow();
  });
});
