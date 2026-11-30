import { describe, it, expect } from "vitest";
import { Decimal } from "decimal.js";
import {
  resolveAssistantModel,
  assistantModel,
} from "../src/lib/assistant-models";
import { assessOperationRisk, nationalRating } from "../src/lib/operation-risk";
import type { Instrument, Operation, Quote, Risk } from "../src/types";
const now = Date.parse("2026-11-30T12:00:00Z");
const profile: Risk = {
  answers: [2, 1, 1, 1],
  score: 5,
  horizon: "10+ лет",
  drawdown: "до 15 %",
};
const instrument: Instrument = {
  secid: "TESTBOND",
  title: "Тестовый выпуск — синтетический",
  asset_class: "bonds",
  engine: "stock",
  market: "bonds",
  board: "TQCB",
  currency: "RUB",
  price_kind: "rub",
  face_value: "1000",
  risk_facts: {
    issuer_id: "test-issuer",
    issuer_name: "Тестовый эмитент",
    source_url: "https://example.com/fixture",
    as_of: "2026-11-01",
    credit_rating: "BB(RU)",
    rating_scale: "ru_national",
    rating_agency: "Тестовое агентство",
    rating_source_url: "https://example.com/rating-fixture",
    rating_as_of: "2026-11-01",
    maturity_date: "2028-11-01",
  },
};
const deposit: Operation = {
  id: "deposit",
  user_id: "a",
  account_id: "acc",
  type: "DEPOSIT",
  secid: null,
  occurred_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  quantity: null,
  price_rub: null,
  amount_rub: "100000",
  fee_rub: "0",
  note: "",
  client_request_id: "deposit",
};
const buy: Operation = {
  ...deposit,
  id: "buy",
  client_request_id: "buy",
  type: "BUY",
  secid: instrument.secid,
  amount_rub: null,
  price_rub: "1000",
  quantity: 1,
  occurred_at: "2026-01-02T00:00:00Z",
};
const quote: Quote = {
  secid: instrument.secid,
  priceRub: "1000",
  rawPrice: "1000",
  priceKind: "rub",
  quoteTime: "2026-11-30T12:00:00Z",
  fetchedAt: "2026-11-30T12:00:00Z",
  source: "synthetic_demo",
  stale: false,
  priceStatus: "demo",
};
const assess = (
  changes: Partial<Parameters<typeof assessOperationRisk>[0]> = {},
) =>
  assessOperationRisk({
    operation: buy,
    operations: [deposit],
    instruments: [instrument],
    quotes: { [instrument.secid]: quote },
    profile,
    now,
    ...changes,
  });
describe("Серверный выбор моделей", () => {
  it("разрешает обе модели и только серверный allowlist", () => {
    expect(resolveAssistantModel(undefined)).toBe("deepseek-flash");
    expect(resolveAssistantModel("deepseek-v4-pro")).toBe("deepseek-v4-pro");
    expect(() => resolveAssistantModel("https://evil.example")).toThrow();
    expect(() =>
      resolveAssistantModel(
        "deepseek-v4-pro",
        "deepseek-flash",
        "deepseek-flash",
      ),
    ).toThrow("отключена");
    expect(() => resolveAssistantModel(null, "old-retired-model")).toThrow();
    expect(assistantModel(null).id).toBe("deepseek-flash");
  });
});
describe("Риск операции, отдельно от целевых долей", () => {
  it("концентрация учитывает новые активы, при неизвестных ценах точный вывод недоступен", () => {
    expect(
      assess({ otherValue: new Decimal(100000) }).factors.find(
        (f) => f.key === "concentration",
      )?.after,
    ).toBe("0.5 %");
    const incomplete = assess({ otherPartial: true }).factors.find(
      (f) => f.key === "concentration",
    );
    expect(incomplete?.after).toBeUndefined();
    expect(incomplete?.level).toBe("unknown");
  });
  it("покупка облигации с небольшой долей всё равно предупреждает о рейтинге эмитента", () => {
    const result = assess();
    expect(result.factors.find((f) => f.key === "credit")?.level).toBe(
      "attention",
    );
    expect(result.factors.find((f) => f.key === "concentration")?.level).toBe(
      "info",
    );
    expect(result.factors.find((f) => f.key === "concentration")?.after).toBe(
      "1.0 %",
    );
    expect(result.synthetic).toBe(true);
    expect(profile.answers).toEqual([2, 1, 1, 1]);
  });
  it("не подтверждает соответствие без рейтинга, источника, даты или с другой шкалой", () => {
    for (const facts of [
      {},
      { ...instrument.risk_facts, rating_source_url: undefined },
      { ...instrument.risk_facts, rating_as_of: "2020-01-01" },
      { ...instrument.risk_facts, rating_as_of: "2027-01-01" },
      { ...instrument.risk_facts, rating_scale: undefined },
      { ...instrument.risk_facts, rating_agency: undefined },
    ]) {
      const result = assess({
        instruments: [{ ...instrument, risk_facts: facts }],
      });
      expect(result.factors.find((f) => f.key === "credit")?.level).toBe(
        "unknown",
      );
      expect(result.status).toBe("partial");
    }
  });
  it("нормализует только известные ступени российской национальной шкалы", () => {
    expect(nationalRating("ruBBB-")).toBe("BBB-");
    expect(nationalRating("AA(RU)")).toBe("AA");
    expect(nationalRating("AAA|ru|")).toBe("AAA");
    expect(nationalRating("лучший")).toBeNull();
  });
  it("агрегирует разные бумаги подтверждённого эмитента, а не только один тикер", () => {
    const second = { ...instrument, secid: "TEST2" };
    const otherBuy = {
      ...buy,
      id: "other",
      client_request_id: "other",
      quantity: 9,
      secid: "TEST2",
    };
    const result = assess({
      operation: { ...buy, quantity: 2 },
      operations: [deposit, otherBuy],
      instruments: [instrument, second],
      quotes: { TESTBOND: quote, TEST2: { ...quote, secid: "TEST2" } },
    });
    expect(result.factors.find((f) => f.key === "concentration")?.before).toBe(
      "9.0 %",
    );
    expect(result.factors.find((f) => f.key === "concentration")?.after).toBe(
      "11.0 %",
    );
    expect(result.factors.find((f) => f.key === "concentration")?.level).toBe(
      "attention",
    );
  });
  it("продажа низкорейтинговой бумаги не объявляется увеличением кредитного риска", () => {
    const result = assess({
      operation: {
        ...buy,
        id: "sell",
        client_request_id: "sell",
        type: "SELL",
        occurred_at: "2026-01-03T00:00:00Z",
      },
      operations: [deposit, buy],
    });
    expect(result.factors.find((f) => f.key === "credit")?.level).toBe("info");
    expect(result.factors.find((f) => f.key === "concentration")?.after).toBe(
      "0.0 %",
    );
    expect(result.status).toBe("partial");
  });
  it("при отсутствии цен не подставляет нулевую концентрацию и не выдумывает ликвидность", () => {
    const result = assess({ quotes: {} });
    expect(
      result.factors.find((f) => f.key === "concentration")?.after,
    ).toBeUndefined();
    expect(result.factors.find((f) => f.key === "liquidity")?.level).toBe(
      "unknown",
    );
  });
  it("погашение за горизонтом и субординация проверяются по датированному источнику", () => {
    const result = assess({
      profile: { ...profile, horizon: "1–3 года" },
      instruments: [
        {
          ...instrument,
          risk_facts: {
            ...instrument.risk_facts,
            maturity_date: "2050-01-01",
            subordinated: true,
          },
        },
      ],
    });
    expect(result.factors.find((f) => f.key === "subordinated")?.level).toBe(
      "attention",
    );
    expect(result.factors.find((f) => f.key === "horizon")?.level).toBe(
      "attention",
    );
    expect(
      assess({
        instruments: [
          {
            ...instrument,
            risk_facts: {
              ...instrument.risk_facts,
              maturity_date: "2050-01-01",
            },
          },
        ],
      }).factors.find((f) => f.key === "horizon")?.level,
    ).toBe("info");
  });
});
