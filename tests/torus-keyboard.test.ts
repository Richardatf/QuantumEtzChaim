import { describe, expect, it } from "vitest";
import { editTorusKeyboard, TORUS_KEY_LETTERS } from "../src/torus-keyboard";
import { defaultOptions, parse } from "../src/ivrit-torus";
describe("RTL Torus keyboard", () => {
  it("contains 22 letters plus five finals", () =>
    expect(new Set(TORUS_KEY_LETTERS).size).toBe(27));
  it("inserts at caret, respects selection and deletes entire pointed graphemes", () => {
    expect(editTorusKeyboard("אב", 1, 1, "ג")).toEqual({
      value: "אגב",
      caret: 2,
    });
    expect(editTorusKeyboard("אֶב", 0, 1, "ג")).toEqual({
      value: "גב",
      caret: 1,
    });
    expect(editTorusKeyboard("אֶב", 2, 2, "backspace")).toEqual({
      value: "ב",
      caret: 0,
    });
  });
  it("attaches a vowel to its preceding letter and swaps only the vowel category", () => {
    const a = editTorusKeyboard("אּ֑ ב", 1, 1, "\u05B6");
    const b = editTorusKeyboard(a.value, a.caret, a.caret, "\u05B4");
    expect(parse(b.value, defaultOptions().addresses)[0]).toMatchObject({
      phase: Math.PI / 2,
      coupling: 0.5,
      tap: 0,
    });
    expect(b.value.includes("\u05B6")).toBe(false);
  });
  it("switches cantillation and retains vowel and dagesh without duplicates", () => {
    const a = "בֶּ֑";
    const b = editTorusKeyboard(a, a.length, a.length, "\u0596");
    expect(parse(b.value, defaultOptions().addresses)[0]).toMatchObject({
      phase: Math.PI,
      coupling: 0.5,
      tap: 1,
    });
    const c = editTorusKeyboard(b.value, b.caret, b.caret, "\u05BC");
    expect(c.value).toBe(b.value);
  });
  it("rejects marks without a letter and unsupported keys", () => {
    expect(editTorusKeyboard("א ", 2, 2, "\u05B6")).toMatchObject({
      value: "א ",
      message: expect.any(String),
    });
    expect(editTorusKeyboard("", 0, 0, "\u0591")).toMatchObject({
      value: "",
      message: expect.any(String),
    });
    expect(editTorusKeyboard("א", 1, 1, "\u05C1")).toMatchObject({
      value: "א",
      message: expect.any(String),
    });
  });
  it("supports removing one mark, inserting spaces and clearing", () => {
    const a = "בֶ";
    expect(editTorusKeyboard(a, a.length, a.length, "remove-mark")).toEqual({
      value: "ב",
      caret: 1,
    });
    expect(editTorusKeyboard(a, a.length, a.length, "space")).toEqual({
      value: "בֶ ",
      caret: 3,
    });
    expect(editTorusKeyboard(a, 0, 0, "clear")).toEqual({
      value: "",
      caret: 0,
    });
    const long = "א".repeat(1024);
    expect(
      editTorusKeyboard(long, long.length, long.length, "ב"),
    ).toMatchObject({ value: long, message: expect.any(String) });
  });
  it("inserts full pointed Shin/Sin or applies a dot to existing Shin, replacing the other dot", () => {
    expect(editTorusKeyboard("", 0, 0, "שׁ")).toEqual({
      value: "שׁ",
      caret: 2,
    });
    expect(editTorusKeyboard("", 0, 0, "שׂ")).toEqual({
      value: "שׂ",
      caret: 2,
    });
    const a = editTorusKeyboard("שֶּ", 3, 3, "ׁ");
    const b = editTorusKeyboard(a.value, a.caret, a.caret, "ׂ");
    expect(b.value).toBe("שֶּׂ".normalize("NFD"));
    expect(parse(b.value, defaultOptions().addresses)[0]).toMatchObject({
      letter: "ש",
      coupling: 0.5,
      phase: Math.PI,
    });
  });
});
