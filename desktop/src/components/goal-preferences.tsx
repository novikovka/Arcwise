import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp, message } from "../store";
import { ASSET_CLASSES, CLASS_NAMES } from "../lib/asset-classes";
import { goalClasses, draftGoalSelection } from "../lib/goal-settings";
import type { AssetClass } from "../types";
import { Card, Btn, ErrorBox, Modal } from "./ui";
export function GoalPreferences() {
  const { data, saveGoalPreferences } = useApp(),
    navigate = useNavigate();
  const [pending, setPending] = useState<AssetClass[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const selected = goalClasses(data.settings.goal_classes);
  async function toggle(k: AssetClass) {
    setError("");
    const next = selected.includes(k)
      ? selected.filter((v) => v !== k)
      : [...selected, k];
    if (!next.length) {
      setError("Оставьте хотя бы один класс активов");
      return;
    }
    if (selected.includes(k) && data.targets[k] > 0) {
      setPending(next);
      return;
    }
    setBusy(true);
    try {
      await saveGoalPreferences(next, data.targets);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="goal-preferences">
      <h2>Классы активов в целях</h2>
      <p className="muted small">
        Выберите строки блока «Целевая структура». Счета, активы и общая
        стоимость портфеля сохраняются.
      </p>
      <div role="group" aria-label="Классы активов в целях">
        {ASSET_CLASSES.map((k) => (
          <label key={k} className="goal-class-option">
            <input
              type="checkbox"
              checked={selected.includes(k)}
              disabled={busy}
              onChange={() => void toggle(k)}
            />
            <span>{CLASS_NAMES[k]}</span>
          </label>
        ))}
      </div>
      <ErrorBox>{error}</ErrorBox>
      {pending && (
        <Modal
          title="Изменить целевую структуру?"
          onClose={() => setPending(null)}
        >
          <p>
            У скрываемого класса есть ненулевая цель. После подтверждения её
            значение в черновике станет 0 %. На странице «Цели» нужно заново
            довести сумму до 100 %.
          </p>
          <p className="small muted">
            Классы и цели сохранятся вместе после настройки долей. До этого
            сохранённые значения останутся прежними.
          </p>
          <div className="actions modal-actions">
            <Btn onClick={() => setPending(null)}>Отмена</Btn>
            <Btn
              primary
              onClick={() =>
                navigate("/goals", {
                  state: {
                    goalDraft: {
                      selected: pending,
                      targets: draftGoalSelection(pending, data.targets),
                    },
                  },
                })
              }
            >
              Обнулить в черновике и настроить цели
            </Btn>
          </div>
        </Modal>
      )}
    </Card>
  );
}
