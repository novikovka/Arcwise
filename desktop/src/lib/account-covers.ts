import type { AccountCoverId } from "../types";
export const DEFAULT_COVER_ID: AccountCoverId = "teal-blue";
export const ACCOUNT_COVERS: readonly {
  id: AccountCoverId;
  label: string;
  gradient: string;
  text?: string;
}[] = [
  {
    id: "teal-blue",
    label: "Бирюзово-синяя",
    gradient: "linear-gradient(130deg, #087f73, #2258d5)",
  },
  {
    id: "violet",
    label: "Фиолетовая",
    gradient: "linear-gradient(130deg, #6022df, #9c1cc0)",
  },
  {
    id: "sky",
    label: "Сине-голубая",
    gradient: "linear-gradient(130deg, #1742b4, #087b9c)",
  },
  {
    id: "emerald",
    label: "Изумрудная",
    gradient: "linear-gradient(130deg, #075c49, #098365)",
  },
  {
    id: "rose",
    label: "Розово-лиловая",
    gradient: "linear-gradient(130deg, #9b2865, #7237ae)",
  },
  {
    id: "graphite",
    label: "Графитовая",
    gradient: "linear-gradient(130deg, #303644, #535c72)",
  },
  {
    id: "sunshine",
    label: "Солнечная",
    gradient: "linear-gradient(130deg, #ffe278, #f2b93a)",
    text: "#342408",
  },
  {
    id: "coral",
    label: "Красно-коралловая",
    gradient: "linear-gradient(130deg, #b52638, #92224f)",
  },
  {
    id: "leaf",
    label: "Зелёная",
    gradient: "linear-gradient(130deg, #b6e794, #76c895)",
    text: "#173d2a",
  },
];
export function normalizeCoverId(value: unknown): AccountCoverId {
  return ACCOUNT_COVERS.some((c) => c.id === value)
    ? (value as AccountCoverId)
    : DEFAULT_COVER_ID;
}
export function accountCover(value: unknown) {
  return ACCOUNT_COVERS.find((c) => c.id === normalizeCoverId(value))!;
}
