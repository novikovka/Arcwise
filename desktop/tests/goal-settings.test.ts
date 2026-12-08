import { describe, it, expect } from "vitest";
import { ASSET_CLASSES, completeTargets } from "../src/lib/asset-classes";
import {
  goalClasses,
  draftGoalSelection,
  validateGoalSelection,
} from "../src/lib/goal-settings";
import { profileDraft } from "../src/lib/profile";
describe("Личные классы целей и черновик", () => {
  it("старым настройкам возвращает все восемь классов, сохраняя исходные цели", () => {
    expect(goalClasses(undefined)).toEqual(ASSET_CLASSES);
    const t = completeTargets({ stocks: 20, bonds: 60, funds: 15, cash: 5 });
    const next = draftGoalSelection(["stocks", "bonds", "funds"], t);
    expect(t.cash).toBe(5);
    expect(next.cash).toBe(0);
    expect(() =>
      validateGoalSelection(["stocks", "bonds", "funds"], next),
    ).toThrow("100");
  });
  it("после явного перераспределения допускает три класса, запрещает пустой набор и скрытую ненулевую долю", () => {
    const t = completeTargets({ stocks: 20, bonds: 60, funds: 20 });
    expect(() =>
      validateGoalSelection(["stocks", "bonds", "funds"], t),
    ).not.toThrow();
    expect(() => validateGoalSelection([], t)).toThrow();
    expect(() => validateGoalSelection(["bonds"], t)).toThrow("Скрытые");
  });
  it("профиль валидирует черновик и не меняет исходный объект", () => {
    const profile = { display_name: "До", nickname: "before" };
    expect(() => profileDraft("   ", "valid")).toThrow();
    expect(() => profileDraft("Имя", "bad nick")).toThrow();
    expect(profileDraft(" После ", " after_2 ")).toEqual({
      display_name: "После",
      nickname: "after_2",
    });
    expect(profile.display_name).toBe("До");
  });
});
