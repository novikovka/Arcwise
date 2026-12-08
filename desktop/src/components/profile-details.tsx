import { useState, type FormEvent } from "react";
import { useApp, message } from "../store";
import { profileDraft } from "../lib/profile";
import { Btn, Definition, ErrorBox, Field } from "./ui";
export function ProfileDetails() {
  const { data, user, preview, saveSection } = useApp();
  const [editing, setEditing] = useState(false),
    [name, setName] = useState(""),
    [nick, setNick] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const email = preview
    ? "Деморежим — аккаунт не создан"
    : (user?.email ?? "Не указано");
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const draft = profileDraft(name, nick);
      await saveSection("profile", { ...data.profile, ...draft });
      setEditing(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="section-heading">
        <h2>Личные данные</h2>
        {!editing && (
          <Btn
            onClick={() => {
              setName(data.profile.display_name);
              setNick(data.profile.nickname);
              setError("");
              setEditing(true);
            }}
          >
            Изменить
          </Btn>
        )}
      </div>
      {editing ? (
        <form onSubmit={save} className="profile-editor">
          <div className="grid two">
            <Field label="Имя и фамилия">
              <input
                required
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Никнейм">
              <input
                required
                minLength={2}
                maxLength={40}
                pattern="[A-Za-z0-9_]+"
                title="Латинские буквы, цифры и подчёркивание"
                value={nick}
                onChange={(e) => setNick(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Электронная почта">
            <input readOnly aria-readonly value={email} />
          </Field>
          <ErrorBox>{error}</ErrorBox>
          <div className="actions">
            <Btn primary disabled={busy}>
              {busy ? "Сохраняем…" : "Сохранить изменения"}
            </Btn>
            <Btn
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setName("");
                setNick("");
                setError("");
              }}
            >
              Отмена
            </Btn>
          </div>
        </form>
      ) : (
        <div className="profile-values">
          <Definition
            label="Имя и фамилия"
            value={data.profile.display_name || "Не указано"}
          />
          <Definition
            label="Никнейм"
            value={
              data.profile.nickname ? "@" + data.profile.nickname : "Не указано"
            }
          />
          <Definition label="Электронная почта" value={email} />
        </div>
      )}
    </>
  );
}
