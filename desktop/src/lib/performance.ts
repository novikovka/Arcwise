import { Decimal } from "decimal.js";
import { decimal } from "./finance.ts";
import { combinedPortfolio } from "./asset-finance.ts";
import type { AppData, Quote, ReferenceQuote } from "../types.ts";

export function moscowDayStart(now: number) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return Date.parse(date + "T00:00:00+03:00");
}
export interface OpeningPrices {
  at: string;
  quotes: Record<string, Quote>;
  referenceQuotes: Record<string, ReferenceQuote>;
}
/** P/L = valuation minus net external funding; subsidies are separate, never investment profit. */
export function portfolioPerformance(
  data: Pick<
    AppData,
    | "operations"
    | "asset_operations"
    | "accounts"
    | "instruments"
    | "private_assets"
  >,
  quotes: Record<string, Quote>,
  references: Record<string, ReferenceQuote>,
  now = Date.now(),
  opening?: OpeningPrices,
) {
  const start = moscowDayStart(now);
  const currentOps = data.operations.filter(
    (o) => Date.parse(o.occurred_at) <= now,
  );
  const currentAssets = data.asset_operations.filter(
    (o) => Date.parse(o.occurred_at) <= now,
  );
  const value = combinedPortfolio(
    currentOps,
    data.instruments,
    quotes,
    data.accounts,
    currentAssets,
    data.private_assets,
    references,
    now,
  );
  function flows(since: number) {
    let net = new Decimal(0),
      support = new Decimal(0),
      known = true;
    for (const op of currentOps.filter(
      (o) => Date.parse(o.occurred_at) >= since,
    ))
      if (op.type === "DEPOSIT" || op.type === "WITHDRAWAL")
        net = net.plus(
          decimal(op.amount_rub).times(op.type === "WITHDRAWAL" ? -1 : 1),
        );
    for (const op of currentAssets.filter(
      (o) => Date.parse(o.occurred_at) >= since,
    )) {
      const account = data.accounts.find((a) => a.id === op.account_id);
      if (!account) {
        known = false;
        continue;
      }
      if (account.account_type === "pds") {
        if (op.type === "COFINANCING") support = support.plus(op.amount_rub!);
        else if (op.type !== "INVESTMENT_RESULT")
          net = net.plus(
            decimal(op.amount_rub).times(op.type === "WITHDRAWAL" ? -1 : 1),
          );
      } else if (account.account_type === "smart") {
        if (op.type === "DEPOSIT" || op.type === "WITHDRAWAL")
          net = net.plus(
            decimal(op.amount_rub).times(op.type === "WITHDRAWAL" ? -1 : 1),
          );
      } else if (["BUY", "SELL", "DEPOSIT", "WITHDRAWAL"].includes(op.type)) {
        const rub =
          account.account_type === "currency" && account.currency === "RUB";
        if (!rub && op.price_rub === null) {
          known = false;
          continue;
        }
        const out = op.type === "SELL" || op.type === "WITHDRAWAL";
        const amount = decimal(op.quantity)
          .times(rub ? "1" : op.price_rub!)
          .plus(decimal(op.fee_rub).times(out ? -1 : 1));
        net = net.plus(amount.times(out ? -1 : 1));
      }
    }
    return { net, support, known };
  }
  const all = flows(-Infinity),
    today = flows(start);
  const totalReason =
    value.partial || value.accruedUnknown
      ? "Для части активов нет полной текущей оценки."
      : !all.known
        ? "Неизвестна рублёвая стоимость зачисления или списания актива."
        : "";
  // Current manual prices cannot establish yesterday's value. Only a dated opening basis can.
  const hasOpening = opening && Date.parse(opening.at) === start;
  const before = combinedPortfolio(
    data.operations.filter((o) => Date.parse(o.occurred_at) < start),
    data.instruments,
    hasOpening ? opening.quotes : {},
    data.accounts.map((a) => ({ ...a, valuation_price_rub: null })),
    data.asset_operations.filter((o) => Date.parse(o.occurred_at) < start),
    data.private_assets.map((a) => ({ ...a, valuation_price_rub: null })),
    hasOpening ? opening.referenceQuotes : {},
    now,
  );
  const dayReason =
    value.partial || value.accruedUnknown
      ? "Нет полной текущей оценки портфеля."
      : before.partial || before.accruedUnknown
        ? "Нет полной оценки на начало сегодняшнего дня по Москве."
        : !today.known
          ? "Неизвестна рублёвая стоимость сегодняшнего поступления или списания."
          : "";
  return {
    allTime: totalReason ? null : value.total.minus(all.net).minus(all.support),
    allTimeReason: totalReason,
    day: dayReason
      ? null
      : value.total.minus(before.total).minus(today.net).minus(today.support),
    dayReason,
    cofinancing: all.support,
    dayStart: new Date(start).toISOString(),
    value,
  };
}
