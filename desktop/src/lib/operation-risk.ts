import Decimal from "decimal.js";
import { portfolio, riskResult } from "./finance.ts";
import type {
  Instrument,
  InstrumentRiskFacts,
  Operation,
  Quote,
  Risk,
} from "../types.ts";

export interface RiskFactor {
  key: string;
  title: string;
  level: "attention" | "info" | "unknown";
  detail: string;
  before?: string;
  after?: string;
  source?: string;
}
const ratings = [
  "AAA",
  "AA+",
  "AA",
  "AA-",
  "A+",
  "A",
  "A-",
  "BBB+",
  "BBB",
  "BBB-",
  "BB+",
  "BB",
  "BB-",
  "B+",
  "B",
  "B-",
  "CCC",
  "CC",
  "C",
  "D",
];
export function nationalRating(value: unknown) {
  if (typeof value !== "string") return null;
  const rating = value
    .toUpperCase()
    .replace(/^RU/, "")
    .replace(/\(RU\)|\|RU\|/g, "")
    .trim();
  return ratings.includes(rating) ? rating : null;
}
function datedSource(url: unknown, date: unknown, now: number) {
  if (typeof url !== "string" || typeof date !== "string") return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      return false;
  } catch {
    return false;
  }
  const age = now - Date.parse(date);
  return Number.isFinite(age) && age >= 0 && age <= 365 * 86400000;
}
export function riskPolicy(profile: Risk) {
  const score = riskResult(profile.answers).score;
  return score <= 2
    ? { minRating: "AA-", issuerCap: 5 }
    : score <= 5
      ? { minRating: "BBB-", issuerCap: 10 }
      : { minRating: "BB-", issuerCap: 20 };
}
export function assessOperationRisk({
  operation,
  operations,
  instruments,
  quotes,
  profile,
  now = Date.now(),
  otherValue = new Decimal(0),
  otherPartial = false,
}: {
  operation: Operation;
  operations: Operation[];
  instruments: Instrument[];
  quotes: Record<string, Quote>;
  profile: Risk;
  now?: number;
  otherValue?: Decimal;
  otherPartial?: boolean;
}) {
  const factors: RiskFactor[] = [];
  const label = riskResult(profile.answers).label;
  const policy = riskPolicy(profile);
  if (operation.type !== "BUY" && operation.type !== "SELL")
    return {
      label,
      policy,
      factors: [
        {
          key: "cash",
          title: "Денежная операция",
          level: "info",
          detail:
            "Операция не добавляет бумаги. Кредитный риск нового эмитента не возникает; денежный остаток пересчитывается выше.",
        },
      ] as RiskFactor[],
      status: "info" as const,
      synthetic: false,
    };
  const instrument = instruments.find((i) => i.secid === operation.secid);
  const facts: InstrumentRiskFacts = instrument?.risk_facts ?? {};
  const verified = datedSource(facts.source_url, facts.as_of, now);
  const buying = operation.type === "BUY";
  const before = portfolio(operations, instruments, quotes);
  const after = portfolio(
    [...operations.filter((o) => o.id !== operation.id), operation],
    instruments,
    quotes,
  );
  // An issuer key is used only when accompanied by recent, attributable metadata.
  const issuer = verified && facts.issuer_id ? facts.issuer_id : null;
  const matches = (item: Instrument | undefined) =>
    issuer
      ? !!item &&
        datedSource(item.risk_facts?.source_url, item.risk_facts?.as_of, now) &&
        item.risk_facts?.issuer_id === issuer
      : item?.secid === operation.secid;
  const share = (p: ReturnType<typeof portfolio>) =>
    p.partial || otherPartial || !p.total.plus(otherValue).gt(0)
      ? null
      : p.positions
          .reduce(
            (sum, pos) =>
              matches(pos.instrument) && pos.value ? sum.plus(pos.value) : sum,
            new Decimal(0),
          )
          .div(p.total.plus(otherValue))
          .times(100);
  const previousShare = share(before),
    nextShare = share(after);
  const overCap = nextShare !== null && nextShare.gt(policy.issuerCap);
  const increased =
    nextShare !== null &&
    (previousShare === null || nextShare.gt(previousShare));
  factors.push({
    key: "concentration",
    title: issuer ? "Концентрация на эмитенте" : "Концентрация на бумаге",
    level:
      buying && overCap && increased
        ? "attention"
        : nextShare === null
          ? "unknown"
          : "info",
    before:
      previousShare === null ? undefined : previousShare.toFixed(1) + " %",
    after: nextShare === null ? undefined : nextShare.toFixed(1) + " %",
    detail:
      nextShare === null
        ? "Полная оценка портфеля недоступна: нужны цены всех открытых позиций."
        : `${issuer ? (facts.issuer_name ?? "Этот эмитент") : operation.secid}: ${buying && increased ? "экспозиция растёт" : !increased ? "экспозиция не увеличивается" : "экспозиция меняется"}. Ориентир предварительной проверки для вашего профиля — ${policy.issuerCap} % на эмитента.${!issuer ? " Связь с другими бумагами того же эмитента не подтверждена; показана только эта бумага." : ""}`,
  });
  // Unknown ratings must never produce a green compatibility verdict.
  if (instrument?.asset_class === "bonds") {
    const rating = nationalRating(facts.credit_rating);
    const ratingKnown =
      !!rating &&
      facts.rating_scale === "ru_national" &&
      !!facts.rating_agency &&
      datedSource(facts.rating_source_url, facts.rating_as_of, now);
    factors.push({
      key: "credit",
      title: "Кредитный риск эмитента / выпуска",
      level: !ratingKnown
        ? "unknown"
        : buying && ratings.indexOf(rating!) > ratings.indexOf(policy.minRating)
          ? "attention"
          : "info",
      detail: !ratingKnown
        ? "Нет актуального подтверждённого рейтинга в российской национальной шкале. Соответствие эмитента вашему риск-профилю не подтверждено."
        : `${facts.rating_agency}: ${facts.credit_rating}, дата ${facts.rating_as_of}. Ориентир приложения для вашего профиля — не ниже ${policy.minRating}.${!buying ? " Продажа не увеличивает вложения в этого эмитента." : ratings.indexOf(rating!) > ratings.indexOf(policy.minRating) ? " Рейтинг ниже ориентира профиля, даже если доля облигаций соответствует цели." : " Рейтинг проходит эту отдельную проверку; это не гарантия надёжности."}`,
      source: ratingKnown ? facts.rating_source_url : undefined,
    });
    if (verified && facts.subordinated === true)
      factors.push({
        key: "subordinated",
        title: "Субординированный выпуск",
        level: buying ? "attention" : "info",
        detail:
          "Выпуск имеет дополнительные условия погашения и списания. Такой риск нужно оценить отдельно от доли облигаций.",
      });
    const years = profile.horizon.includes("10+")
      ? Infinity
      : profile.horizon.includes("10")
        ? 10
        : profile.horizon.includes("3")
          ? 3
          : Infinity;
    const maturity =
      verified && facts.maturity_date ? Date.parse(facts.maturity_date) : NaN;
    factors.push({
      key: "horizon",
      title: "Срок и инвестиционный горизонт",
      level: Number.isFinite(maturity)
        ? buying && maturity > now + years * 365.25 * 86400000
          ? "attention"
          : "info"
        : "unknown",
      detail: Number.isFinite(maturity)
        ? `Погашение ${facts.maturity_date}; ваш горизонт — ${profile.horizon}. Длительный срок добавляет чувствительность к процентным ставкам.`
        : "Дата погашения не подтверждена. Процентный риск и соответствие срока вашему горизонту пока не оценены.",
    });
  } else
    factors.push({
      key: "market",
      title: "Рыночный риск",
      level: "info",
      detail:
        instrument?.asset_class === "stocks"
          ? "Акции подвержены колебаниям цены. Допустимая просадка из анкеты не является прогнозом будущего убытка."
          : "Риск фонда зависит от его состава. Надёжность отдельных активов фонда по одному названию не определяется.",
    });
  if (
    instrument &&
    instrument.currency !== "RUB" &&
    instrument.currency !== "SUR"
  )
    factors.push({
      key: "currency",
      title: "Валютный риск",
      level: buying ? "attention" : "info",
      detail: `Валюта инструмента — ${instrument.currency}. Валютный риск рассматривается отдельно от класса актива.`,
    });
  factors.push({
    key: "liquidity",
    title: "Ликвидность и полнота данных",
    level: "unknown",
    detail:
      "Нет подтверждённых данных о спреде, глубине рынка и финансовом состоянии эмитента. Эти факторы не оценены.",
  });
  const synthetic = Object.values(quotes).some(
    (q) => q.source === "synthetic_demo",
  );
  return {
    label,
    policy,
    factors,
    status: factors.some((f) => f.level === "attention")
      ? ("attention" as const)
      : ("partial" as const),
    synthetic,
  };
}
