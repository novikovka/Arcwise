import { Decimal } from "decimal.js";
import { decimal, portfolio, sorted } from "./finance.ts";
import {
  availableAssetOperations,
  isSecurityAccount,
  METALS,
  nativeUnit,
} from "./account-types.ts";
import { ASSET_CLASSES } from "./asset-classes.ts";
import type {
  Account,
  AssetClass,
  AssetOperation,
  Instrument,
  Operation,
  PrivateAsset,
  Quote,
  ReferenceQuote,
} from "../types.ts";
export interface AssetHolding {
  quantity: Decimal;
  costBasis: Decimal | null;
}
export interface AssetLedger {
  cashRub: Decimal;
  holdings: Map<string, AssetHolding>;
  realizedRub: Decimal | null;
  pds: {
    personal: Decimal;
    initial: Decimal;
    state: Decimal;
    pension: Decimal;
    investment: Decimal;
    withdrawals: Decimal;
  };
}
function unitNumber(value: unknown) {
  const n = decimal(value as string);
  if (!n.gt(0) || n.decimalPlaces() > 8 || n.gt("1000000000000"))
    throw new Error(
      "Количество должно быть положительным, до 8 знаков после запятой",
    );
  return n;
}
export function assetLedger(
  account: Account,
  operations: AssetOperation[],
  assets: PrivateAsset[],
): AssetLedger {
  const state: AssetLedger = {
    cashRub: new Decimal(0),
    holdings: new Map(),
    realizedRub: new Decimal(0),
    pds: {
      personal: new Decimal(0),
      initial: new Decimal(0),
      state: new Decimal(0),
      pension: new Decimal(0),
      investment: new Decimal(0),
      withdrawals: new Decimal(0),
    },
  };
  let initials = 0;
  for (const op of sorted(
    operations.filter((o) => o.account_id === account.id),
  )) {
    if (!availableAssetOperations(account.account_type).includes(op.type))
      throw new Error("Этот тип операции недоступен для данного счёта");
    const fee = decimal(op.fee_rub);
    if (fee.lt(0) || fee.gt("1000000000000000"))
      throw new Error("Некорректная комиссия");
    if (!Number.isFinite(Date.parse(op.occurred_at)))
      throw new Error("Некорректная дата операции");
    if (account.account_type === "pds") {
      if (op.type === "INITIAL_BALANCE" && ++initials > 1)
        throw new Error("Начальный остаток ПДС уже задан");
      const amount = decimal(op.amount_rub);
      if (
        (op.type === "INVESTMENT_RESULT" ? amount.eq(0) : !amount.gt(0)) ||
        amount.abs().gt("1000000000000000") ||
        !fee.eq(0) ||
        op.quantity !== null ||
        op.price_rub !== null ||
        op.private_asset_id !== null
      )
        throw new Error(
          "Укажите сумму ПДС; инвестиционный результат может быть отрицательным, комиссия включается в фактический результат",
        );
      state.cashRub =
        op.type === "WITHDRAWAL"
          ? state.cashRub.minus(amount)
          : state.cashRub.plus(amount);
      const key = (
        {
          DEPOSIT: "personal",
          INITIAL_BALANCE: "initial",
          COFINANCING: "state",
          PENSION_TRANSFER: "pension",
          INVESTMENT_RESULT: "investment",
          WITHDRAWAL: "withdrawals",
        } as const
      )[op.type as "DEPOSIT"];
      state.pds[key] = state.pds[key].plus(amount);
    } else if (
      account.account_type === "smart" &&
      (op.type === "DEPOSIT" ||
        op.type === "WITHDRAWAL" ||
        op.type === "INCOME")
    ) {
      const amount = decimal(op.amount_rub);
      if (
        !amount.gt(0) ||
        amount.gt("1000000000000000") ||
        op.quantity !== null ||
        op.price_rub !== null
      )
        throw new Error("Укажите положительную сумму в рублях");
      if (
        op.type === "INCOME" &&
        !assets.some(
          (a) => a.id === op.private_asset_id && a.account_id === account.id,
        )
      )
        throw new Error("Выберите выпуск ЦФА этого счёта");
      if (op.type !== "INCOME" && (op.private_asset_id !== null || !fee.eq(0)))
        throw new Error("Пополнение и вывод: без выпуска и комиссии");
      state.cashRub =
        op.type === "WITHDRAWAL"
          ? state.cashRub.minus(amount)
          : state.cashRub.plus(amount.minus(fee));
    } else {
      const smart = account.account_type === "smart",
        key = smart ? op.private_asset_id : account.id;
      if (
        !key ||
        (smart &&
          !assets.some((a) => a.id === key && a.account_id === account.id)) ||
        (!smart && op.private_asset_id !== null)
      )
        throw new Error("Выпуск ЦФА недоступен на этом счёте");
      const quantity = unitNumber(op.quantity),
        position = state.holdings.get(key) ?? {
          quantity: new Decimal(0),
          costBasis: new Decimal(0),
        };
      const outgoing = ["SELL", "WITHDRAWAL", "REDEMPTION"].includes(op.type);
      const price = op.price_rub === null ? null : decimal(op.price_rub);
      if (price !== null && (!price.gt(0) || price.gt("1000000000000000")))
        throw new Error("Цена за единицу должна быть больше нуля");
      if (["BUY", "SELL"].includes(op.type) && price === null)
        throw new Error("Укажите фактическую цену сделки в рублях за единицу");
      if (op.type === "REDEMPTION" && !smart)
        throw new Error("Погашение доступно только для ЦФА");
      if (op.type !== "REDEMPTION" && op.amount_rub !== null)
        throw new Error("Сумма рассчитывается из количества и цены");
      if (!["BUY", "SELL", "REDEMPTION"].includes(op.type) && !fee.eq(0))
        throw new Error(
          "Комиссию укажите в цене фактической покупки или продажи",
        );
      if (outgoing) {
        if (quantity.gt(position.quantity))
          throw new Error(
            "Недостаточно единиц актива к дате операции; проверьте последующие операции",
          );
        const removed =
          position.costBasis === null
            ? null
            : position.costBasis.div(position.quantity).times(quantity);
        let proceeds: Decimal | null =
          price === null ? null : quantity.times(price).minus(fee);
        if (op.type === "REDEMPTION") {
          proceeds = decimal(op.amount_rub);
          if (
            !proceeds.gt(0) ||
            proceeds.gt("1000000000000000") ||
            price !== null
          )
            throw new Error("Укажите фактически полученную сумму погашения");
          proceeds = proceeds.minus(fee);
        }
        if (smart && proceeds !== null)
          state.cashRub = state.cashRub.plus(proceeds);
        if (op.type !== "WITHDRAWAL")
          state.realizedRub =
            removed === null || proceeds === null || state.realizedRub === null
              ? null
              : state.realizedRub.plus(proceeds.minus(removed));
        position.quantity = position.quantity.minus(quantity);
        position.costBasis =
          removed === null || position.costBasis === null
            ? null
            : position.costBasis.minus(removed);
        if (position.quantity.eq(0)) position.costBasis = new Decimal(0);
      } else {
        const cost =
          op.type === "INCOME"
            ? new Decimal(0)
            : price === null
              ? null
              : quantity.times(price).plus(fee);
        if (smart) {
          if (price === null) throw new Error("Укажите цену покупки ЦФА");
          state.cashRub = state.cashRub.minus(quantity.times(price).plus(fee));
        }
        position.quantity = position.quantity.plus(quantity);
        position.costBasis =
          position.costBasis === null || cost === null
            ? null
            : position.costBasis.plus(cost);
      }
      state.holdings.set(key, position);
    }
    if (state.cashRub.lt(0))
      throw new Error(
        "Недостаточно средств на счёте к дате операции; проверьте последующие операции",
      );
  }
  return state;
}
export interface ExtraPosition {
  id: string;
  account: Account;
  assetClass: AssetClass;
  title: string;
  quantity: Decimal;
  unit: string;
  priceRub: Decimal | null;
  value: Decimal | null;
  costBasis: Decimal | null;
  unrealized: Decimal | null;
  source: string;
  asOf: string | null;
  stale: boolean;
  privateAsset?: PrivateAsset;
}
export function extraPortfolio(
  accounts: Account[],
  operations: AssetOperation[],
  assets: PrivateAsset[],
  referenceQuotes: Record<string, ReferenceQuote>,
  now = Date.now(),
) {
  const classes = Object.fromEntries(
    ASSET_CLASSES.map((k) => [k, new Decimal(0)]),
  ) as Record<AssetClass, Decimal>;
  const positions: ExtraPosition[] = [];
  let partial = false,
    realizedRub: Decimal | null = new Decimal(0);
  const pdsDetails = new Map<string, AssetLedger["pds"]>();
  for (const account of accounts.filter((a) => !isSecurityAccount(a))) {
    const state = assetLedger(account, operations, assets);
    realizedRub =
      state.realizedRub === null || realizedRub === null
        ? null
        : realizedRub.plus(state.realizedRub);
    if (account.account_type === "pds") {
      pdsDetails.set(account.id, state.pds);
      if (!state.cashRub.eq(0))
        positions.push({
          id: account.id,
          account,
          assetClass: "pds",
          title: account.name,
          quantity: state.cashRub,
          unit: "₽",
          priceRub: new Decimal(1),
          value: state.cashRub,
          costBasis: null,
          unrealized: null,
          source: "Фактические операции ПДС",
          asOf:
            sorted(operations.filter((o) => o.account_id === account.id)).at(-1)
              ?.occurred_at ?? null,
          stale: false,
        });
      classes.pds = classes.pds.plus(state.cashRub);
      continue;
    }
    if (account.account_type === "smart")
      classes.cash = classes.cash.plus(state.cashRub);
    for (const [key, position] of state.holdings) {
      if (!position.quantity.gt(0)) continue;
      const asset =
        account.account_type === "smart"
          ? assets.find((a) => a.id === key)
          : undefined;
      const code: string =
        account.account_type === "metal"
          ? (account.metal_code ?? "XAU")
          : (account.currency ?? "USD");
      const manual = account.account_type === "smart" ? asset : account;
      const reference =
        account.account_type === "smart" ? undefined : referenceQuotes[code];
      const fixedRub = account.account_type === "currency" && code === "RUB";
      const hasManual =
        !fixedRub &&
        manual?.valuation_price_rub != null &&
        manual.valuation_as_of &&
        manual.valuation_source?.trim();
      const raw = hasManual
        ? manual.valuation_price_rub
        : fixedRub
          ? "1"
          : (reference?.priceRub ?? null);
      const price = raw == null ? null : decimal(raw);
      const value = price === null ? null : position.quantity.times(price);
      if (value === null) partial = true;
      const assetClass: AssetClass =
        account.account_type === "smart"
          ? "dfa"
          : account.account_type === "metal"
            ? "metals"
            : code === "RUB"
              ? "cash"
              : "currency";
      if (value !== null) classes[assetClass] = classes[assetClass].plus(value);
      const asOf = hasManual
        ? manual.valuation_as_of!
        : fixedRub
          ? null
          : (reference?.asOf ?? null);
      positions.push({
        id: key,
        account,
        assetClass,
        title:
          asset?.title ??
          (account.account_type === "metal"
            ? METALS[code as keyof typeof METALS]
            : code),
        quantity: position.quantity,
        unit: account.account_type === "smart" ? "ед." : nativeUnit(account),
        priceRub: price,
        value,
        costBasis: position.costBasis,
        unrealized:
          value === null || position.costBasis === null
            ? null
            : value.minus(position.costBasis),
        source: hasManual
          ? `Ручная оценка · ${manual.valuation_source}`
          : fixedRub
            ? "Рублёвый остаток"
            : reference?.source === "synthetic_demo"
              ? "Демонстрационная цена"
              : reference
                ? "ЦБ РФ · справочная оценка"
                : "Нет цены",
        asOf,
        stale: hasManual
          ? Date.parse(asOf!) > now || now - Date.parse(asOf!) > 7 * 86400000
          : !!reference &&
            (reference.stale ||
              Date.parse(reference.asOf) > now ||
              now - Date.parse(reference.asOf) > 7 * 86400000),
        privateAsset: asset,
      });
    }
  }
  const total = Object.values(classes).reduce(
    (s, v) => s.plus(v),
    new Decimal(0),
  );
  return {
    positions,
    classes,
    total,
    partial,
    cash: classes.cash,
    realizedRub,
    pdsDetails,
  };
}
export function combinedPortfolio(
  operations: Operation[],
  instruments: Instrument[],
  quotes: Record<string, Quote>,
  accounts: Account[],
  assetOperations: AssetOperation[],
  assets: PrivateAsset[],
  referenceQuotes: Record<string, ReferenceQuote>,
  asOf = Date.now(),
) {
  const core = portfolio(
      operations.filter((o) => Date.parse(o.occurred_at) <= asOf),
      instruments,
      quotes,
    ),
    extra = extraPortfolio(
      accounts,
      assetOperations.filter((o) => Date.parse(o.occurred_at) <= asOf),
      assets,
      referenceQuotes,
      asOf,
    );
  const classes = Object.fromEntries(
    ASSET_CLASSES.map((k) => [k, core.classes[k].plus(extra.classes[k])]),
  ) as Record<AssetClass, Decimal>;
  const extraUnrealized = extra.positions.reduce(
    (sum, pos) => (pos.unrealized === null ? sum : sum.plus(pos.unrealized)),
    new Decimal(0),
  );
  return {
    ...core,
    classes,
    total: core.total.plus(extra.total),
    cash: core.cash.plus(extra.cash),
    partial: core.partial || extra.partial,
    unrealized: core.unrealized.plus(extraUnrealized),
    unrealizedPartial:
      core.partial ||
      extra.positions.some(
        (pos) => pos.assetClass !== "pds" && pos.unrealized === null,
      ),
    extraPositions: extra.positions,
    extra,
    positionCount: core.positions.length + extra.positions.length,
  };
}
