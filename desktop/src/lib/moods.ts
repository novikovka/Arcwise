import type { DecisionMood } from "../types";
export const DECISION_MOODS: readonly DecisionMood[] = [
  "по плану",
  "сомневаюсь",
  "тревожно",
];
export function validMood(
  value: unknown,
): value is DecisionMood | null | undefined {
  return value == null || DECISION_MOODS.includes(value as DecisionMood);
}
