export function profileDraft(name: string, nickname: string) {
  const display_name = name.trim(),
    nick = nickname.trim();
  if (!display_name || display_name.length > 80)
    throw new Error("Укажите имя длиной от 1 до 80 символов");
  if (!/^[A-Za-z0-9_]{2,40}$/.test(nick))
    throw new Error(
      "Никнейм: от 2 до 40 латинских букв, цифр или подчёркиваний",
    );
  return { display_name, nickname: nick };
}
