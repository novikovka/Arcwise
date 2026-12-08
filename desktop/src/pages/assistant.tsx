import { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Send, Sparkles } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useApp, message } from "../store";
import { num, riskResult } from "../lib/finance";
import { uid } from "../lib/demo";
import { ASSISTANT_MODELS, assistantModel } from "../lib/assistant-models";
import type { AssistantModelId } from "../types";
import {
  Btn,
  Card,
  classes,
  classNames,
  Definition,
  ErrorBox,
  Go,
  Title,
} from "../components/ui";
import { usePortfolio } from "./portfolio";
function SafeText({ text }: { text: string }) {
  const { data } = useApp();
  const content = text.replace(
    /\[источник:([a-f0-9-]{36})\]/g,
    (_match, id: string) =>
      data.diary_entries.some((n) => n.id === id)
        ? `[Запись дневника](/diary#entry-${id})`
        : "[источник недоступен]",
  );
  return (
    <div className="message-text">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) =>
            href?.startsWith("/diary#entry-") &&
            data.diary_entries.some((n) => href === "/diary#entry-" + n.id) ? (
              <Link to={href} className="badge">
                {children}
              </Link>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
export function Assistant() {
  const app = useApp();
  const { data } = app;
  const { id } = useParams();
  const [params] = useSearchParams();
  const selectedSecid = params.get("secid") ?? undefined;
  const includeDiary = params.get("includeDiary") === "1";
  const [text, setText] = useState(params.get("question") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [modelSaving, setModelSaving] = useState(false);
  const selectedModel = assistantModel(data.settings.assistant_model);
  const request = useRef<{
    id: string;
    text: string;
    conversation: string;
    model: AssistantModelId;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const stream = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const p = usePortfolio();
  const messages = data.messages
    .filter((m) => m.conversation_id === id)
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) ||
        b.role.localeCompare(a.role),
    );
  const risk = riskResult(data.risk.answers);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (stream.current) stream.current.scrollTop = stream.current.scrollHeight;
  }, [messages.length, busy]);
  async function send(local = false) {
    if (busy || modelSaving) return;
    const value = text.trim() || pending;
    if (!value) return;
    setBusy(true);
    setError("");
    setPending(value);
    controller.current = new AbortController();
    const timeout = setTimeout(() => controller.current?.abort(), 35000);
    try {
      let cid = id;
      if (!cid) cid = await app.newConversation(value);
      if (
        !request.current ||
        request.current.text !== value ||
        request.current.conversation !== cid ||
        request.current.model !== selectedModel.id
      )
        request.current = {
          id: uid(),
          text: value,
          conversation: cid,
          model: selectedModel.id,
        };
      if (cid !== id)
        navigate(
          `/assistant/${cid}${params.toString() ? "?" + params.toString() : ""}`,
          { replace: true },
        );
      await app.ask(
        cid,
        value,
        local ? uid() : request.current.id,
        selectedSecid,
        includeDiary,
        local,
        controller.current.signal,
        selectedModel.id,
      );
      request.current = null;
      setText("");
      setPending("");
    } catch (e) {
      setError(
        controller.current.signal.aborted
          ? "Запрос отменён. Можно повторить с тем же идентификатором."
          : message(e),
      );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  return (
    <>
      <Title
        title="AI-ассистент"
        eyebrow={
          app.preview
            ? "Локальный просмотр · AI ещё не подключён"
            : "Отвечает по фактам вашего портфеля · DeepSeek"
        }
      >
        <Btn
          disabled={busy}
          onClick={async () => {
            try {
              const cid = await app.newConversation();
              request.current = null;
              setError("");
              setText("");
              setPending("");
              navigate("/assistant/" + cid);
            } catch (e) {
              setError(message(e));
            }
          }}
        >
          Новый диалог
        </Btn>
      </Title>
      <div className="grid assistant-layout">
        <Card className="chat">
          <div className="chat-messages" ref={stream}>
            {!messages.length && (
              <div className="assistant-welcome">
                <div className="spark">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2>Давайте разберём ваш портфель</h2>
                  <p>
                    Обсудите отклонения от целей, позицию или причины решения.
                    Ассистент получает рассчитанную приложением сводку.
                  </p>
                  <div className="inset">
                    <small className="muted">
                      ФАКТ И ЦЕЛЬ · ПОСЧИТАНО ПРИЛОЖЕНИЕМ
                    </small>
                    {classes
                      .filter((k) => p.classes[k].gt(0) || data.targets[k] > 0)
                      .map((k) => (
                        <Definition
                          key={k}
                          label={classNames[k]}
                          value={`${p.total.gt(0) ? num(p.classes[k].div(p.total).times(100)) : 0} → ${data.targets[k]} %`}
                        />
                      ))}
                  </div>
                  <p className="small muted">
                    {app.preview
                      ? "AI ещё не подключён. Отправка вопроса объяснит, как подключиться; локальный демоответ доступен отдельной кнопкой."
                      : "Если серверный ключ не настроен, появится явная ошибка. Локальный демоответ можно запросить отдельно."}
                  </p>
                  <Go primary to="/goals">
                    Открыть план ребалансировки
                  </Go>
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`chat-message ${m.role}`}>
                <div
                  className={m.role === "assistant" ? "spark small-spark" : ""}
                >
                  {m.role === "assistant" && <Sparkles size={17} />}
                </div>
                <div className="message-bubble">
                  {m.status === "local_demo" && (
                    <span className="badge warning">Локальный демоответ</span>
                  )}
                  {m.role === "assistant" && m.status !== "local_demo" && (
                    <span className="badge message-model">
                      {m.model_id
                        ? assistantModel(m.model_id).name
                        : "Модель не записана"}
                    </span>
                  )}
                  <SafeText text={m.content} />
                  {m.role === "assistant" && (
                    <div className="actions">
                      <Btn
                        onClick={() =>
                          void app
                            .saveDiary({
                              body: m.content,
                              tags: [
                                "AI",
                                m.status === "local_demo"
                                  ? "локальный ответ"
                                  : "DeepSeek",
                              ],
                              mood: null,
                              secid: selectedSecid ?? null,
                            })
                            .catch((e) => setError(message(e)))
                        }
                      >
                        Записать в дневник
                      </Btn>
                      <Go to="/goals">Открыть план</Go>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <p role="status" className="muted">
                ✦ Готовим ответ…
              </p>
            )}
            <div ref={end} />
          </div>
          <div className="chat-composer">
            <ErrorBox>{error}</ErrorBox>
            {includeDiary && (
              <p className="small warning">
                Разрешён контекст дневника для этого вопроса.{" "}
                {data.settings.allow_diary_context
                  ? "Сервер выберет до 6 подходящих записей."
                  : "Передача дневника отключена в настройках."}
              </p>
            )}
            <div className="quick-questions">
              {[
                "Где мой главный риск?",
                "Почему упал Яндекс?",
                "Как вернуться к цели?",
              ].map((q) => (
                <button key={q} onClick={() => setText(q)} disabled={busy}>
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="chat-input"
            >
              <input
                maxLength={2000}
                aria-label="Сообщение ассистенту"
                placeholder="Спросите о портфеле…"
                value={text}
                disabled={busy}
                onChange={(e) => setText(e.target.value)}
              />
              <button
                className="send primary"
                type="submit"
                aria-label="Отправить сообщение"
                disabled={busy || modelSaving || !text.trim()}
              >
                <Send size={18} />
              </button>
            </form>
            <div className="selected-model-caption">
              Ответит: {selectedModel.name}
            </div>
            <p className="assistant-disclaimer">
              AI-ассистент использует искусственный интеллект и может ошибаться.
              Его ответы не являются индивидуальной инвестиционной
              рекомендацией.
            </p>
            <div className="section-heading chat-footer-actions">
              <small className="muted">{text.length}/2000</small>
              {busy ? (
                <button
                  className="text-btn negative"
                  onClick={() => controller.current?.abort()}
                >
                  Отменить
                </button>
              ) : (
                <button
                  className="text-btn"
                  disabled={modelSaving || (!text.trim() && !pending)}
                  onClick={() => void send(true)}
                >
                  Локальный демоответ
                </button>
              )}
            </div>
          </div>
        </Card>
        <aside className="stack chat-context">
          <Card className="model-picker-card">
            <h2>Модель ассистента</h2>
            <p className="small muted">
              Выберите модель для следующего ответа.
            </p>
            <fieldset className="model-options" disabled={busy || modelSaving}>
              <legend className="sr-only">Выбор модели ассистента</legend>
              {ASSISTANT_MODELS.map((model) => (
                <label
                  key={model.id}
                  className={`model-option ${selectedModel.id === model.id ? "selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="assistant-model"
                    value={model.id}
                    checked={selectedModel.id === model.id}
                    onChange={async () => {
                      setModelSaving(true);
                      setError("");
                      try {
                        await app.saveSection("settings", {
                          ...data.settings,
                          assistant_model: model.id,
                        });
                        request.current = null;
                      } catch (e) {
                        setError(message(e));
                      } finally {
                        setModelSaving(false);
                      }
                    }}
                  />
                  <span className="model-option-heading">
                    <b>{model.name}</b>
                    <span className="badge model-purpose">{model.tag}</span>
                    <span className="model-radio" aria-hidden="true" />
                  </span>
                  <span className="model-description">{model.description}</span>
                  <small className="model-cost">{model.cost}</small>
                </label>
              ))}
            </fieldset>
            <small className="muted model-picker-caption" role="status">
              {modelSaving
                ? "Сохраняем выбор…"
                : "Смена модели сохранит диалог."}
            </small>
          </Card>
          <Card>
            <h2>Контекст ответа</h2>
            <div className="tags">
              <span className="badge">{p.positionCount} позиций</span>
              <span className="badge">Цели и отклонения</span>
              <span className="badge">Риск-профиль</span>
              {selectedSecid && <span className="badge">{selectedSecid}</span>}
            </div>
            <p className="muted small">Дневник — только с вашего разрешения.</p>
          </Card>
          <Card>
            <h2>Ваш риск-профиль</h2>
            <p className="small">{risk.label}</p>
            <Link className="text-link" to="/risk-profile">
              Открыть профиль
            </Link>
          </Card>
          <Card>
            <h2>Недавние диалоги</h2>
            {data.conversations.length ? (
              data.conversations.slice(0, 6).map((c) => (
                <Link
                  className={`conversation-link ${c.id === id ? "brand-text" : ""}`}
                  key={c.id}
                  to={"/assistant/" + c.id}
                >
                  {c.title}
                </Link>
              ))
            ) : (
              <p className="small muted">
                Здесь сохранится история ваших бесед.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
