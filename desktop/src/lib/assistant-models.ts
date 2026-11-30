import type { AssistantModelId } from "../types.ts";
export const DEFAULT_ASSISTANT_MODEL: AssistantModelId = "deepseek-flash";
export const ASSISTANT_MODELS = [
  {
    id: "deepseek-flash",
    name: "DeepSeek Flash",
    tag: "На каждый день",
    description: "Термины, короткие сводки и повседневные вопросы",
    cost: "Экономичнее",
  },
  {
    id: "deepseek-v4-pro",
    name: "DeepSeek V4 Pro",
    tag: "Второе мнение",
    description: "Другой взгляд на вопрос и сравнение аргументов",
    cost: "Выше стоимость",
  },
] as const;
export function isAssistantModel(value: unknown): value is AssistantModelId {
  return ASSISTANT_MODELS.some((model) => model.id === value);
}
export function assistantModel(value: unknown) {
  return (
    ASSISTANT_MODELS.find((model) => model.id === value) ?? ASSISTANT_MODELS[0]
  );
}
// Shared server allowlist. An arbitrary model name or URL from the client is never forwarded.
export function resolveAssistantModel(
  requested: unknown,
  defaultModel = DEFAULT_ASSISTANT_MODEL as string,
  allowed = ASSISTANT_MODELS.map((m) => m.id).join(","),
): AssistantModelId {
  const value = requested ?? defaultModel;
  if (!isAssistantModel(value))
    throw new Error("Неизвестная модель ассистента");
  if (
    !allowed
      .split(",")
      .map((v) => v.trim())
      .includes(value)
  )
    throw new Error("Эта модель отключена владельцем приложения");
  return value;
}
