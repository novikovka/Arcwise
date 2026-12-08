import { ASSET_CLASSES, completeTargets } from "./asset-classes.ts";
import type { AssetClass, Targets } from "../types.ts";
export const goalClasses = (value: unknown): AssetClass[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((k) => ASSET_CLASSES.includes(k))
    ? [...new Set(value)]
    : [...ASSET_CLASSES];
export function validateGoalSelection(
  selected: AssetClass[],
  targets: Targets,
) {
  if (
    !selected.length ||
    selected.some((k) => !ASSET_CLASSES.includes(k)) ||
    new Set(selected).size !== selected.length
  )
    throw new Error("Выберите хотя бы один класс активов");
  if (
    ASSET_CLASSES.some(
      (k) =>
        !Number.isFinite(targets[k]) ||
        targets[k] < 0 ||
        targets[k] > 100 ||
        (!selected.includes(k) && targets[k] !== 0),
    )
  )
    throw new Error("Скрытые классы должны иметь нулевую цель");
  if (ASSET_CLASSES.reduce((s, k) => s + targets[k], 0) !== 100)
    throw new Error("Доведите сумму выбранных целей до 100 %");
}
export function draftGoalSelection(selected: AssetClass[], targets: Targets) {
  return Object.fromEntries(
    ASSET_CLASSES.map((k) => [k, selected.includes(k) ? targets[k] : 0]),
  ) as Targets;
}
export function readGoalDraft(value: unknown, targets: Targets) {
  if (
    !value ||
    typeof value !== "object" ||
    !("selected" in value) ||
    !("targets" in value)
  )
    return null;
  const v = value as { selected: unknown; targets: Partial<Targets> };
  const selected = goalClasses(v.selected);
  return {
    selected,
    targets: draftGoalSelection(
      selected,
      completeTargets(v.targets ?? targets),
    ),
  };
}
