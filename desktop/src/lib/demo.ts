import { ASSET_CLASSES } from "./asset-classes";
import seed from "../../data/demo-account.json";
import type { AppData, Instrument, Operation, Quote } from "../types";
import { DEFAULT_COVER_ID } from "./account-covers";
import { completeTargets } from "./asset-classes";
export const uid = () => crypto.randomUUID();
export const instruments: Instrument[] = seed.instruments.map((i) => ({
  secid: i.secid,
  title: i.title,
  asset_class: i.assetClass as Instrument["asset_class"],
  engine: i.engine,
  market: i.market,
  board: i.board,
  currency: i.currency,
  price_kind: i.priceKind as Instrument["price_kind"],
  face_value: i.faceValue,
}));
export const defaults: AppData["settings"] = {
  goal_classes: [...ASSET_CLASSES],
  theme: "light",
  quote_refresh: "60",
  assistant_model: "deepseek-flash",
  allow_diary_context: true,
  mask_account_names: true,
  notification_rules: {
    deviation: true,
    drawdown: true,
    payouts: true,
    weekly: false,
  },
};
export function emptyData(id = "preview"): AppData {
  return {
    profile: {
      id,
      display_name: "Гость",
      nickname: "investor",
      demo_plan: "base",
    },
    accounts: [],
    operations: [],
    instruments,
    targets: completeTargets(seed.targets),
    asset_operations: [],
    private_assets: [],
    settings: defaults,
    risk: {
      answers: [2, 1, 1, 1],
      score: 5,
      horizon: "10+ лет",
      drawdown: "до 15 %",
    },
    diary_entries: [],
    conversations: [],
    messages: [],
    notifications: [],
  };
}
export function demoData(): AppData {
  const data = emptyData();
  const id = uid();
  const now = new Date().toISOString();
  data.accounts = [
    {
      id,
      user_id: "preview",
      name: seed.account.name,
      broker_label: seed.account.brokerLabel,
      account_type: "broker",
      is_demo: true,
      cover_id: DEFAULT_COVER_ID,
      created_at: now,
    },
  ];
  data.operations = seed.operations.map((o) => {
    const day = new Date();
    day.setUTCDate(day.getUTCDate() + o.daysFromSignup);
    const time = day.toISOString().slice(0, 10) + "T09:00:00.000Z";
    return {
      id: uid(),
      user_id: "preview",
      account_id: id,
      type: o.type as Operation["type"],
      secid: o.secid ?? null,
      occurred_at: time,
      quantity: o.quantity ?? null,
      price_rub: o.priceRub ?? null,
      amount_rub: o.amountRub ?? null,
      fee_rub: o.feeRub,
      note: o.note,
      created_at: time,
      client_request_id: uid(),
    };
  });
  data.diary_entries = data.operations
    .filter((o) => o.type === "BUY")
    .map((o) => ({
      id: uid(),
      user_id: "preview",
      operation_id: o.id,
      secid: o.secid,
      body: o.note,
      tags: ["учебная операция"],
      mood: null,
      created_at: o.occurred_at,
      updated_at: o.occurred_at,
    }));
  return data;
}
export const demoQuotes = (): Record<string, Quote> =>
  Object.fromEntries(
    seed.instruments.map((i) => [
      i.secid,
      {
        secid: i.secid,
        priceRub: i.demoQuoteRub,
        rawPrice: i.demoQuoteRub,
        priceKind: i.priceKind as Quote["priceKind"],
        quoteTime: null,
        fetchedAt: new Date().toISOString(),
        source: "synthetic_demo",
        stale: false,
        priceStatus: "demo",
      },
    ]),
  );
