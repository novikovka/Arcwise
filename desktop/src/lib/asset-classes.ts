import type { AssetClass, Targets } from "../types.ts";
export const ASSET_CLASSES: AssetClass[] = [
  "bonds",
  "stocks",
  "funds",
  "cash",
  "currency",
  "metals",
  "pds",
  "dfa",
];
export const CLASS_NAMES: Record<AssetClass, string> = {
  bonds: "Облигации",
  stocks: "Акции",
  funds: "Фонды",
  cash: "Деньги · RUB",
  currency: "Валюта",
  metals: "Металлы",
  pds: "ПДС",
  dfa: "ЦФА",
};
export const CLASS_COLORS: Record<AssetClass, string> = {
  bonds: "#4d78ff",
  stocks: "#dc8b00",
  funds: "#9055ff",
  cash: "#ed407b",
  currency: "#0d9d9a",
  metals: "#be922a",
  pds: "#49986a",
  dfa: "#b85ad0",
};
export function completeTargets(value: Partial<Targets>): Targets {
  return Object.fromEntries(
    ASSET_CLASSES.map((key) => [key, Number(value[key] ?? 0)]),
  ) as Targets;
}
