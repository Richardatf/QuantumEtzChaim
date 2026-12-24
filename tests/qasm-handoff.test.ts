import { describe, expect, it } from "vitest";
import { createRunPassport } from "../src/passport.js";
import { runProgram } from "../src/machine.js";
import { parseHandoffRecord, readHandoffQuery } from "../src/qasm-handoff.js";

const { extensions: _extensions, ...passport } = createRunPassport(
  runProgram("אור", 9),
);
const param = (key: string, object: unknown) =>
  `?${key}=${encodeURIComponent(JSON.stringify(object))}`;

describe("QEC optional IvritCode handoff", () => {
  it("accepts a canonical versioned Passport, retaining source and trace hash", () => {
    const result = readHandoffQuery(param("passport", passport));
    expect(result?.kind).toBe("passport");
    expect(result?.record.source).toBe("אור");
    expect(result?.record.traceHash).toBe(passport.traceHash);
    expect(parseHandoffRecord(JSON.stringify(passport)).kind).toBe("passport");
    expect(readHandoffQuery("?unrelated=yes")).toBeNull();
  });
  it("does not accept changed source, invalid trace, or ambiguous links", () => {
    expect(() =>
      readHandoffQuery(param("passport", { ...passport, source: "שלום" })),
    ).toThrow();
    expect(() =>
      parseHandoffRecord(JSON.stringify({ ...passport, trace: [] })),
    ).toThrow();
    expect(() => readHandoffQuery("?passport={}&exchange={}")).toThrow(
      "Ambiguous",
    );
    expect(() => readHandoffQuery("?passport=" + "a".repeat(250001))).toThrow(
      "too large",
    );
    expect(() => parseHandoffRecord("not JSON")).toThrow();
    expect(() => readHandoffQuery("?passport=oops&passport=oops")).toThrow(
      "Ambiguous",
    );
  });
});
