import { extraPortfolio } from "../lib/asset-finance";
import { Sparkles, ShieldAlert, HelpCircle } from "lucide-react";
import { useApp } from "../store";
import { assessOperationRisk } from "../lib/operation-risk";
import type { Operation } from "../types";
import { Card, Go } from "./ui";
export function OperationRiskPanel({
  operation,
}: {
  operation: Operation | null;
}) {
  const { data, quotes, referenceQuotes } = useApp();
  let assessment: ReturnType<typeof assessOperationRisk> | null = null;
  if (operation) {
    try {
      assessment = assessOperationRisk({
        operation,
        operations: data.operations,
        instruments: data.instruments,
        quotes,
        profile: data.risk,
        otherValue: extraPortfolio(
          data.accounts,
          data.asset_operations,
          data.private_assets,
          referenceQuotes,
        ).total,
        otherPartial: extraPortfolio(
          data.accounts,
          data.asset_operations,
          data.private_assets,
          referenceQuotes,
        ).partial,
      });
    } catch {
      /* The form shows ledger validation beside the save action. */
    }
  }
  return (
    <Card
      className={`operation-risk ${assessment?.status === "attention" ? "has-risk" : ""}`}
      aria-label="Влияние операции на риск-профиль"
    >
      <div className="section-heading">
        <h2>
          <Sparkles size={18} /> Ассистент: влияние на риск
        </h2>
      </div>
      <span className="badge">Расчёт приложения</span>
      {!assessment ? (
        <p className="muted">
          Заполните корректную операцию — здесь появится предварительная
          проверка риска.
        </p>
      ) : (
        <>
          <p className="risk-profile-caption">
            Ваш профиль: <b>{assessment.label}</b>
          </p>
          <div className={`risk-verdict ${assessment.status}`} role="status">
            {assessment.status === "attention" ? (
              <>
                <ShieldAlert size={18} /> Есть факторы риска
              </>
            ) : assessment.status === "info" ? (
              "Кредитный риск нового эмитента не добавляется"
            ) : (
              <>
                <HelpCircle size={18} /> Оценка риска неполная
              </>
            )}
          </div>
          <div className="risk-factors">
            {assessment.factors.map((factor) => (
              <details
                key={factor.key}
                className={`risk-factor ${factor.level}`}
                open={
                  factor.level === "attention" ||
                  factor.key === "credit" ||
                  factor.key === "concentration"
                }
              >
                <summary>
                  {factor.title}
                  {factor.before && factor.after && (
                    <b>
                      {factor.before} → {factor.after}
                    </b>
                  )}
                </summary>
                <p>{factor.detail}</p>
                {factor.source && (
                  <a
                    className="text-link small"
                    href={factor.source}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Источник рейтинга
                  </a>
                )}
              </details>
            ))}
          </div>
          {assessment.synthetic && (
            <p className="small warning">
              Концентрация рассчитана по демонстрационным ценам.
            </p>
          )}
          <details className="risk-method">
            <summary>Как устроена проверка</summary>
            <p>
              Предварительные правила Arcwise: ориентир рейтинга{" "}
              {assessment.policy.minRating} и концентрации{" "}
              {assessment.policy.issuerCap} % для этого профиля. Это эвристика
              приложения, а не рейтинг, прогноз просадки или индивидуальная
              рекомендация. Рейтинг используется только с источником и датой не
              старше года. Анкета пользователя не меняется.
            </p>
          </details>
          {operation?.secid && (
            <Go
              to={`/assistant?secid=${encodeURIComponent(operation.secid)}&question=${encodeURIComponent(`Какие риски ${operation.secid} стоит проверить с учётом моего риск-профиля?`)}`}
            >
              Обсудить риск бумаги с AI
            </Go>
          )}
        </>
      )}
      <p className="muted small">
        Все сделки учитываются вручную. Поручения брокеру не отправляются.
      </p>
    </Card>
  );
}
