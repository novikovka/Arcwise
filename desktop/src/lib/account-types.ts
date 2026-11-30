import type {
  Account,
  AccountType,
  AssetOperationType,
  MetalCode,
} from "../types.ts";
export const ACCOUNT_TYPES: Record<
  AccountType,
  { label: string; short: string; description: string }
> = {
  broker: {
    label: "Брокерский",
    short: "Брокерский",
    description: "Биржевые бумаги и рублёвый денежный остаток",
  },
  iis: {
    label: "ИИС",
    short: "ИИС",
    description: "Индивидуальный инвестиционный счёт",
  },
  smart: {
    label: "Смарт-счёт · ЦФА",
    short: "Смарт · ЦФА",
    description: "Выпуски ЦФА, покупки, доход и погашения",
  },
  currency: {
    label: "Валютный / денежный",
    short: "Валютный",
    description: "Остаток в выбранной валюте, поступления и списания",
  },
  metal: {
    label: "Металлический",
    short: "Металлы",
    description: "Золото, серебро, платина или палладий — в граммах",
  },
  pds: {
    label: "ПДС",
    short: "ПДС",
    description: "Договор с НПФ: взносы, переводы, доход и выплаты",
  },
};
export const METALS: Record<MetalCode, string> = {
  XAU: "Золото",
  XAG: "Серебро",
  XPT: "Платина",
  XPD: "Палладий",
};
export const CURRENCIES = [
  "RUB",
  "USD",
  "EUR",
  "CNY",
  "GBP",
  "CHF",
  "JPY",
  "HKD",
  "AED",
  "KZT",
  "INR",
  "TRY",
  "BYN",
  "AMD",
  "UZS",
  "KRW",
  "SGD",
  "CAD",
  "AUD",
];
export const isSecurityAccount = (account: Account) =>
  account.account_type === "broker" || account.account_type === "iis";
export const nativeUnit = (account: Account) =>
  account.account_type === "metal"
    ? "г"
    : account.account_type === "currency"
      ? (account.currency ?? "USD")
      : "ед.";
export const assetOperationNames: Record<AssetOperationType, string> = {
  DEPOSIT: "Пополнение",
  WITHDRAWAL: "Вывод / выплата",
  BUY: "Покупка",
  SELL: "Продажа",
  INCOME: "Выплата дохода",
  REDEMPTION: "Погашение ЦФА",
  INITIAL_BALANCE: "Начальный остаток",
  COFINANCING: "Софинансирование",
  PENSION_TRANSFER: "Перевод пенсионных накоплений",
  INVESTMENT_RESULT: "Инвестиционный результат",
};
export function availableAssetOperations(
  type: AccountType,
): AssetOperationType[] {
  return type === "smart"
    ? ["DEPOSIT", "WITHDRAWAL", "BUY", "SELL", "INCOME", "REDEMPTION"]
    : type === "pds"
      ? [
          "DEPOSIT",
          "INITIAL_BALANCE",
          "COFINANCING",
          "PENSION_TRANSFER",
          "INVESTMENT_RESULT",
          "WITHDRAWAL",
        ]
      : type === "currency"
        ? ["DEPOSIT", "WITHDRAWAL", "BUY", "SELL", "INCOME"]
        : ["BUY", "SELL", "DEPOSIT", "WITHDRAWAL"];
}
