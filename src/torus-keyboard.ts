import {
  DAGESH,
  LETTERS,
  TIMING,
  VOWELS,
  SHIN_DOT,
  SIN_DOT,
} from "./ivrit-torus";

export const TORUS_KEY_LETTERS = [...LETTERS, ..."ךםןףץ"];
const vowelMarks = VOWELS.map((v) => v.mark).filter(Boolean);
const timingMarks = TIMING.map((t) => t.mark).filter(Boolean);
const group = (ch: string) =>
  vowelMarks.includes(ch as (typeof vowelMarks)[number])
    ? "vowel"
    : timingMarks.includes(ch as (typeof timingMarks)[number])
      ? "timing"
      : ch === DAGESH
        ? "dagesh"
        : ch === SHIN_DOT || ch === SIN_DOT
          ? "shin-sin"
          : null;
export type KeyboardEdit = { value: string; caret: number; message?: string };
const segments = (s: string) =>
  [...new Intl.Segmenter("he", { granularity: "grapheme" }).segment(s)].map(
    (x) => ({
      text: x.segment,
      start: x.index,
      end: x.index + x.segment.length,
    }),
  );
/** Edit one grapheme at a time. Never attach a supported mark to whitespace. */
export function editTorusKeyboard(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  key: string,
): KeyboardEdit {
  const parts = segments(value);
  let start = Math.max(0, Math.min(value.length, selectionStart));
  let end = Math.max(start, Math.min(value.length, selectionEnd));
  const insideStart = parts.find((p) => p.start < start && start < p.end);
  const insideEnd = parts.find((p) => p.start < end && end < p.end);
  if (start === end) {
    if (insideStart) start = end = insideStart.end;
  } else {
    if (insideStart) start = insideStart.start;
    if (insideEnd) end = insideEnd.end;
  }
  const unchanged = (message: string): KeyboardEdit => ({
    value,
    caret: selectionEnd,
    message,
  });
  const replace = (from: number, to: number, content: string): KeyboardEdit => {
    const next = value.slice(0, from) + content + value.slice(to);
    if (next.length > 1024)
      return unchanged("The sequence is limited to 1,024 characters.");
    return { value: next, caret: from + content.length };
  };
  if (key === "clear") return { value: "", caret: 0 };
  if (key === "backspace") {
    if (start !== end) return replace(start, end, "");
    const prev = parts.find((p) => p.end === start);
    return prev ? replace(prev.start, prev.end, "") : { value, caret: start };
  }
  if (key === "space") return replace(start, end, " ");
  if (
    TORUS_KEY_LETTERS.includes(key) ||
    key === "ש" + SHIN_DOT ||
    key === "ש" + SIN_DOT
  )
    return replace(start, end, key);
  const category = group(key);
  if (!category && key !== "remove-mark")
    return unchanged("This key is not supported by the optical profile.");
  const part =
    start === end
      ? parts.find((p) => p.end === start)
      : parts.find((p) => p.start === start && p.end === end);
  if (!part)
    return unchanged(
      "Place the cursor after a Hebrew letter, or select one letter first.",
    );
  const [base, ...marks] = Array.from(part.text.normalize("NFD"));
  if (!base || !TORUS_KEY_LETTERS.includes(base))
    return unchanged(
      "Choose a Hebrew letter before adding or removing a mark.",
    );
  if (category === "shin-sin" && base !== "ש")
    return unchanged("Shin and Sin dots apply only to ש.");
  if (key === "remove-mark") {
    if (!marks.length)
      return unchanged("This letter has no combining mark to remove.");
    marks.pop();
    return replace(
      part.start,
      part.end,
      (base + marks.join("")).normalize("NFD"),
    );
  }
  return replace(
    part.start,
    part.end,
    (
      base +
      marks.filter((m) => group(m) !== category).join("") +
      key
    ).normalize("NFD"),
  );
}
