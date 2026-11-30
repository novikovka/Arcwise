import { ACCOUNT_TYPES } from "../lib/account-types";
import { useId } from "react";
import { Check } from "lucide-react";
import { ACCOUNT_COVERS, accountCover } from "../lib/account-covers";
import type { Account, AccountCoverId } from "../types";

export function AccountCover({
  name,
  accountType,
  broker,
  coverId,
  value,
  isDemo = false,
  preview = false,
}: {
  name: string;
  accountType: Account["account_type"];
  broker: string;
  coverId: AccountCoverId;
  value: string;
  isDemo?: boolean;
  preview?: boolean;
}) {
  const cover = accountCover(coverId);
  return (
    <div
      className={`account-cover cover-${cover.id} ${preview ? "account-cover-preview" : ""}`}
      data-cover-id={cover.id}
      style={
        {
          background: cover.gradient,
          color: cover.text ?? "#fff",
          "--cover-ink": cover.text ?? "#fff",
        } as React.CSSProperties
      }
      aria-label={preview ? "Предварительный вид счёта" : undefined}
    >
      <div className="section-heading">
        <h2>{name.trim() || "Новый счёт"}</h2>
        <span className="badge">{ACCOUNT_TYPES[accountType].short}</span>
      </div>
      <small>{preview ? "Предварительный вид" : "Стоимость"}</small>
      <strong>{value}</strong>
      <small>
        {isDemo ? "Персональный учебный счёт" : broker.trim() || "Ваш брокер"}
      </small>
    </div>
  );
}
export function CoverPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: AccountCoverId;
  onChange: (value: AccountCoverId) => void;
  disabled?: boolean;
}) {
  const group = useId();
  return (
    <fieldset className="cover-picker" disabled={disabled}>
      <legend>Обложка счёта</legend>
      <div className="cover-options">
        {ACCOUNT_COVERS.map((cover) => (
          <label
            key={cover.id}
            className={`cover-option ${value === cover.id ? "is-selected" : ""}`}
          >
            <input
              type="radio"
              name={group}
              value={cover.id}
              checked={value === cover.id}
              onChange={() => onChange(cover.id)}
            />
            <span
              className="cover-thumbnail"
              style={
                {
                  background: cover.gradient,
                  "--cover-ink": cover.text ?? "#fff",
                } as React.CSSProperties
              }
            >
              <span className="cover-mini-lines" />
              <span className="cover-selected-mark" aria-hidden="true">
                {value === cover.id && <Check size={16} />}
              </span>
            </span>
            <span>{cover.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
