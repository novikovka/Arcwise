import { goalClasses, readGoalDraft } from "../lib/goal-settings";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApp, message } from "../store";
import { num, rebalance, riskResult, rub } from "../lib/finance";
import {
  Btn,
  Card,
  classes,
  classColors,
  classNames,
  Definition,
  ErrorBox,
  Go,
  Progress,
  Title,
} from "../components/ui";
import { usePortfolio } from "./portfolio";
import type { Targets } from "../types";
export function Goals() {
  const { data, saveGoalPreferences } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const draft = readGoalDraft(
    (location.state as { goalDraft?: unknown })?.goalDraft,
    data.targets,
  );
  const selected = draft?.selected ?? goalClasses(data.settings.goal_classes);
  const [targets, setTargets] = useState<Targets>(
    draft?.targets ??
      (location.state as { targets?: Targets })?.targets ??
      data.targets,
  );
  const [noSales, setNoSales] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const p = usePortfolio();
  const sum = Object.values(targets).reduce((a, b) => a + b, 0);
  const hiddenProposed = classes.some(
    (k) => !selected.includes(k) && targets[k] !== 0,
  );
  const plan = rebalance(p.classes, targets, noSales);
  const out = selected.filter(
    (k) =>
      p.total.gt(0) &&
      p.classes[k].div(p.total).times(100).minus(data.targets[k]).abs().gt(5),
  ).length;
  return (
    <>
      <Title
        title="Цели и ребалансировка"
        eyebrow={`Порог предупреждения: 5 п.п. · стоимость ${rub(p.total)}`}
      >
        <span className="badge warning">{out} класса за порогом</span>
      </Title>
      <p className="muted small">
        План показывает распределение по классам. ПДС и ЦФА могут иметь
        ограничения ликвидности; суммы продаж не означают возможность
        немедленной сделки. При неполной оценке сначала задайте цены активов.
      </p>
      {draft && (
        <div className="goal-draft-notice" role="status">
          Черновик выбора классов. Доведите доли до 100 % и сохраните — классы и
          цели обновятся вместе.{" "}
          <Btn
            onClick={() => {
              setTargets(data.targets);
              navigate("/goals", { replace: true, state: null });
            }}
          >
            Отменить изменения
          </Btn>
        </div>
      )}
      {classes.some((k) => !selected.includes(k) && p.classes[k].gt(0)) && (
        <p className="warning">
          В портфеле есть активы вне выбранной целевой структуры. Их стоимость
          включена в общую оценку и фактические доли.
        </p>
      )}
      <div className="grid goals-top">
        <Card>
          <h2>Факт ↔ цель</h2>
          <div className="target-rows">
            {selected.map((k) => {
              const share = p.total.gt(0)
                ? p.classes[k].div(p.total).times(100).toNumber()
                : 0;
              return (
                <div className="target-row" key={k}>
                  <div>
                    <h3>{classNames[k]}</h3>
                    <small className="muted">{rub(p.classes[k])}</small>
                  </div>
                  <Progress
                    value={share}
                    target={targets[k]}
                    color={classColors[k]}
                  />
                  <div className="align-right">
                    <b>
                      {num(share)}% → {targets[k]}%
                    </b>
                    <small
                      className={
                        Math.abs(share - targets[k]) > 5 ? "warning" : "muted"
                      }
                    >
                      {num(share - targets[k])} п.п.
                    </small>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card>
          <h2>Целевая структура</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (sum !== 100)
                  throw new Error("Сумма долей должна быть 100 %");
                await saveGoalPreferences(selected, targets);
                navigate("/goals", { replace: true, state: null });
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {selected.map((k) => (
              <label className="slider-field" key={k}>
                <span>
                  {classNames[k]}
                  <b style={{ color: classColors[k] }}>{targets[k]}%</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={targets[k]}
                  style={{
                    background: `linear-gradient(90deg,#733ef0 0%,#4d78ff ${targets[k]}%,var(--track) ${targets[k]}%,var(--track) 100%)`,
                  }}
                  onChange={(e) =>
                    setTargets({ ...targets, [k]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
            <div className="inset compact-inset section-heading">
              <span>Сумма долей</span>
              <b className={sum === 100 ? "positive" : "negative"}>
                {sum} % {sum === 100 ? "✓" : ""}
              </b>
            </div>
            <ErrorBox>{error}</ErrorBox>
            {hiddenProposed && (
              <ErrorBox>
                Предложение содержит ненулевые цели скрытых классов. Включите
                эти классы в настройках или отмените предложение.
              </ErrorBox>
            )}
            <Btn
              type="submit"
              primary
              className="full"
              disabled={busy || sum !== 100 || hiddenProposed}
            >
              {busy ? "Сохраняем…" : "Сохранить цели"}
            </Btn>
          </form>
        </Card>
      </div>
      <Card className="rebalance-plan">
        <div className="section-heading">
          <h2>✦ План пополнения</h2>
          <div className="actions">
            <Btn primary={noSales} onClick={() => setNoSales(true)}>
              Без продаж
            </Btn>
            <Btn primary={!noSales} onClick={() => setNoSales(false)}>
              Сразу к цели
            </Btn>
          </div>
        </div>
        <p>
          {noSales
            ? "Направляем новые деньги в недостающие классы. Расчёт достигает заданных долей без продажи текущих активов."
            : "Разница между целевой и текущей стоимостью каждого класса. Положительная сумма — добавить, отрицательная — сократить."}
        </p>
        {sum !== 100 ? (
          <ErrorBox>Сначала доведите сумму целевых долей до 100 %.</ErrorBox>
        ) : p.partial ? (
          <ErrorBox>
            План недоступен: не все позиции оценены. Обновите котировки.
          </ErrorBox>
        ) : plan.error ? (
          <ErrorBox>{plan.error}</ErrorBox>
        ) : (
          <>
            <div className="grid four plan-cards">
              {classes.map((k) => (
                <div className="inset" key={k}>
                  <span
                    className="class-dot"
                    style={{ background: classColors[k] }}
                  />
                  <h3>{classNames[k]}</h3>
                  <p className="small muted">
                    {noSales
                      ? "Направить при пополнении"
                      : plan.deltas[k].gte(0)
                        ? "Увеличить стоимость класса"
                        : "Сократить стоимость класса"}
                  </p>
                  <strong style={{ color: classColors[k] }}>
                    {plan.deltas[k].gt(0) ? "+" : ""}
                    {rub(plan.deltas[k])}
                  </strong>
                </div>
              ))}
            </div>
            <Definition
              label={
                noSales ? "Всего потребуется пополнить" : "Стоимость портфеля"
              }
              value={rub(noSales ? plan.add : p.total)}
            />
            <small className="muted">
              Детерминированный расчёт классов активов. Подбор конкретных бумаг
              не выполняется.{" "}
              {p.accruedUnknown ? "Расчёт без неизвестного НКД." : ""}
            </small>
            <div className="actions">
              <Go to="/operations/new?type=DEPOSIT" primary>
                Добавить пополнение
              </Go>
              <Go to="/assistant?question=Объясни%20план%20ребалансировки">
                Обсудить с ассистентом
              </Go>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
const questions = [
  {
    title: "Горизонт инвестиций",
    answers: [
      ["1–3 года", "деньги скоро понадобятся"],
      ["3–10 лет", "средний срок"],
      ["10+ лет", "капитал на пассивный доход"],
    ],
  },
  {
    title: "Главная цель",
    answers: [
      ["Сохранить", "защитить от инфляции"],
      ["Пассивный доход", "купоны и дивиденды"],
      ["Рост капитала", "готов к колебаниям"],
    ],
  },
  {
    title: "Портфель упал на 20 %. Что сделаете?",
    answers: [
      ["Продам всё", "не хочу терять больше"],
      ["Подожду", "это временно"],
      ["Докуплю", "хорошие цены"],
    ],
  },
  {
    title: "Какую просадку выдержите спокойно?",
    answers: [
      ["до 5 %", "почти без риска"],
      ["до 15 %", "умеренно"],
      ["до 30 %", "высокий риск"],
    ],
  },
];
export function RiskProfile() {
  const { data, saveSection } = useApp();
  const [answers, setAnswers] = useState(data.risk.answers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(true);
  const result = riskResult(answers);
  const navigate = useNavigate();
  async function save() {
    setBusy(true);
    setError("");
    try {
      await saveSection("risk", {
        answers,
        score: result.score,
        horizon: questions[0].answers[answers[0]][0],
        drawdown: questions[3].answers[answers[3]][0],
      });
      setSaved(true);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Title
        title="Риск-профиль"
        eyebrow="4 вопроса · ассистент учитывает ответы в объяснениях"
      />
      <div className="grid risk-layout">
        <div className="stack risk-questions">
          {questions.map((q, i) => (
            <Card key={q.title}>
              <h2>
                <span className="number-badge">{i + 1}</span>
                {q.title}
              </h2>
              <div className="grid three">
                {q.answers.map(([title, subtitle], index) => (
                  <button
                    key={title}
                    aria-pressed={answers[i] === index}
                    className={`answer ${answers[i] === index ? "selected" : ""}`}
                    onClick={() => {
                      setAnswers(answers.map((a, n) => (n === i ? index : a)));
                      setSaved(false);
                    }}
                  >
                    <b>{title}</b>
                    <small>{subtitle}</small>
                  </button>
                ))}
              </div>
            </Card>
          ))}
          <div className="actions">
            <Btn primary disabled={busy || saved} onClick={() => void save()}>
              {busy
                ? "Сохраняем…"
                : saved
                  ? "Ответы сохранены"
                  : "Сохранить ответы"}
            </Btn>
            <small className="muted">Демонстрационная оценка</small>
          </div>
          <ErrorBox>{error}</ErrorBox>
        </div>
        <div className="stack">
          <Card className="risk-result">
            <small className="muted">Ваш профиль</small>
            <svg
              className="gauge"
              viewBox="0 0 280 165"
              role="img"
              aria-label={`${result.score} баллов из 8`}
            >
              <path d="M35 137 A105 105 0 0 1 64 64" stroke="#4d78ff" />
              <path d="M73 55 A105 105 0 0 1 131 32" stroke="#0b966f" />
              <path d="M148 32 A105 105 0 0 1 210 59" stroke="#dc8b00" />
              <path d="M220 70 A105 105 0 0 1 245 137" stroke="#d82a55" />
              <g
                className="risk-needle"
                style={{ transform: `rotate(${-80 + result.score * 20}deg)` }}
              >
                <path d="M140 137V46" stroke="var(--text)" strokeWidth="5" />
                <circle cx="140" cy="137" r="9" fill="var(--text)" />
              </g>
            </svg>
            <h2 className="positive">{result.label}</h2>
            <small className="muted">баллов: {result.score} из 8</small>
          </Card>
          <Card>
            <h2>✦ Подходящая структура</h2>
            <div className="stacked-bar">
              {classes.map((k) => (
                <span
                  key={k}
                  style={{
                    width: result.targets[k] + "%",
                    background: classColors[k],
                  }}
                />
              ))}
            </div>
            <p className="muted small">
              {classes
                .map((k) => `${classNames[k]} ${result.targets[k]} %`)
                .join(" · ")}
            </p>
            <p>
              Структура зависит от ответов анкеты. Перенесите её в цели и явно
              сохраните после проверки.
            </p>
            <Btn
              primary
              className="full"
              disabled={busy}
              onClick={async () => {
                if (await save())
                  navigate("/goals", { state: { targets: result.targets } });
              }}
            >
              Сделать целью
            </Btn>
          </Card>
        </div>
      </div>
    </>
  );
}
