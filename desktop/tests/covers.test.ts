import { describe, it, expect } from "vitest";
import {
  ACCOUNT_COVERS,
  DEFAULT_COVER_ID,
  normalizeCoverId,
  accountCover,
} from "../src/lib/account-covers";
const luminance = (hex: string) => {
  const rgb = hex.match(/[a-f\d]{2}/gi)!.map((s) => {
    const v = parseInt(s, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
};
describe("Обложки счетов", () => {
  it("шесть стабильных идентификаторов и неизменный default для старых записей", () => {
    expect(ACCOUNT_COVERS).toHaveLength(6);
    expect(new Set(ACCOUNT_COVERS.map((c) => c.id)).size).toBe(6);
    for (const value of [undefined, null, "", "старое-значение"])
      expect(normalizeCoverId(value)).toBe(DEFAULT_COVER_ID);
  });
  it("каждый вариант сохраняется независимо от места в списке", () => {
    for (const cover of [...ACCOUNT_COVERS].reverse())
      expect(accountCover(cover.id)).toEqual(cover);
  });
  it("белый текст имеет контраст не ниже 4.5:1 на обоих концах всех градиентов", () => {
    for (const c of ACCOUNT_COVERS) {
      const colors = c.gradient.match(/#[0-9a-f]{6}/gi)!;
      for (const hex of colors)
        expect(
          1.05 / (luminance(hex) + 0.05),
          `${c.id} ${hex}`,
        ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
