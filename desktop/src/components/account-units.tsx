import { Field } from "./ui";
import { ACCOUNT_TYPES, CURRENCIES, METALS } from "../lib/account-types";
import type { Account, AccountType, MetalCode } from "../types";
export function AccountUnitFields({
  type,
  currency,
  metal,
  onType,
  onCurrency,
  onMetal,
  disabled = false,
}: {
  type: AccountType;
  currency: string;
  metal: MetalCode;
  onType: (v: AccountType) => void;
  onCurrency: (v: string) => void;
  onMetal: (v: MetalCode) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <Field label="Тип счёта">
        <select
          aria-label="Тип счёта"
          value={type}
          disabled={disabled}
          onChange={(e) => onType(e.target.value as AccountType)}
        >
          {Object.entries(ACCOUNT_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </Field>
      <p className="small muted">
        {ACCOUNT_TYPES[type].description}
        {disabled
          ? " Тип и единицу нельзя менять после добавления истории."
          : ""}
      </p>
      {type === "currency" && (
        <Field label="Валюта счёта">
          <select
            aria-label="Валюта счёта"
            value={currency}
            disabled={disabled}
            onChange={(e) => onCurrency(e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      )}
      {type === "metal" && (
        <Field label="Металл">
          <select
            aria-label="Металл"
            value={metal}
            disabled={disabled}
            onChange={(e) => onMetal(e.target.value as MetalCode)}
          >
            {Object.entries(METALS).map(([k, v]) => (
              <option key={k} value={k}>
                {v} · {k} · граммы
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}
export const accountUnitInput = (
  type: Account["account_type"],
  currency: string,
  metal: MetalCode,
) => ({
  currency: type === "currency" ? currency : "RUB",
  metal_code: type === "metal" ? metal : null,
});
