import { Decimal } from "decimal.js";
import type { Instrument, Quote } from "../types.ts";
export interface IssBlock {
  columns: string[];
  data: unknown[][];
}
export type IssResponse = Record<string, IssBlock>;
export function rows(block?: IssBlock): Record<string, unknown>[] {
  return (
    block?.data?.map((row) =>
      Object.fromEntries(block.columns.map((col, i) => [col, row[i]])),
    ) ?? []
  );
}
const valid = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  try {
    const n = new Decimal(String(v));
    return n.isFinite() && n.gt(0) ? n.toString() : null;
  } catch {
    return null;
  }
};
export function normalizeQuote(
  instrument: Instrument,
  payload: IssResponse,
  fetchedAt = new Date().toISOString(),
): Quote {
  const market =
    rows(payload.marketdata).find((r) => r.SECID === instrument.secid) ?? {};
  const security =
    rows(payload.securities).find((r) => r.SECID === instrument.secid) ?? {};
  const last = valid(market.LAST),
    mkt = valid(market.MARKETPRICE),
    prev = valid(security.PREVPRICE);
  const rawPrice = last ?? mkt ?? prev;
  const priceStatus = last
    ? "last"
    : mkt
      ? "market"
      : prev
        ? "previous_close"
        : "unavailable";
  let quoteTime: string | null = null;
  if (priceStatus === "previous_close")
    quoteTime =
      typeof security.PREVDATE === "string" ? security.PREVDATE : null;
  else {
    const system = typeof market.SYSTIME === "string" ? market.SYSTIME : null;
    const time =
      typeof market.UPDATETIME === "string"
        ? market.UPDATETIME
        : typeof market.TIME === "string"
          ? market.TIME
          : null;
    if (system) {
      const local = system.replace(" ", "T");
      quoteTime = time
        ? local.slice(0, 10) + "T" + time + "+03:00"
        : local +
          (local.endsWith("Z") || /[+-]\d\d:\d\d$/.test(local) ? "" : "+03:00");
    }
  }
  let accruedInterestRub: string | null = null;
  let priceRub: string | null = rawPrice;
  if (instrument.price_kind === "percent") {
    const face = valid(security.FACEVALUE) ?? valid(instrument.face_value);
    const accrued = security.ACCRUEDINT ?? market.ACCRUEDINT;
    if (accrued !== null && accrued !== undefined && accrued !== "") {
      try {
        const n = new Decimal(String(accrued));
        if (n.isFinite() && n.gte(0)) accruedInterestRub = n.toString();
      } catch {
        /* Unknown accrued interest remains null. */
      }
    }
    priceRub =
      rawPrice && face
        ? new Decimal(rawPrice)
            .times(face)
            .div(100)
            .plus(accruedInterestRub ?? 0)
            .toString()
        : null;
  }
  const stale =
    !quoteTime ||
    priceStatus === "previous_close" ||
    Date.parse(fetchedAt) - Date.parse(quoteTime) > 20 * 60 * 1000;
  return {
    secid: instrument.secid,
    priceRub,
    rawPrice,
    priceKind: instrument.price_kind,
    accruedInterestRub,
    quoteTime,
    fetchedAt,
    source: "MOEX",
    stale,
    priceStatus: priceRub ? priceStatus : "unavailable",
  };
}
