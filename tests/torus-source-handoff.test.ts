import { describe, expect, it } from "vitest";
import { inspectTorusSourceHash } from "../src/torus-source-handoff";
const hash = (source: string, profile = "ivrit-torus-photonic-0.2") =>
  "#" + new URLSearchParams({ "torus-profile": profile, source });
describe("source-only Ivrit Torus incoming handoff", () => {
  it("preserves the exact Unicode including niqqud, timing and final forms", () => {
    const source = "אּ֑ בֶּ֖ ך";
    expect(inspectTorusSourceHash(hash(source))).toEqual({
      kind: "ready",
      source,
      count: 3,
    });
  });
  it("ignores unrelated fragments", () =>
    expect(inspectTorusSourceHash("#section")).toEqual({ kind: "none" }));
  it("rejects unknown profiles, duplicates, extra fields and unsupported marks", () => {
    for (const input of [
      hash("א", "other"),
      hash("א") + "&source=" + encodeURIComponent("ב"),
      hash("א") + "&run=true",
      hash("אׁ"),
      hash("א ֶ"),
      hash("abc"),
      hash(""),
      hash("א".repeat(129)),
      hash("א" + " ".repeat(1024)),
    ])
      expect(inspectTorusSourceHash(input).kind).toBe("error");
  });
  it("accepts dotted Shin in v0.2, retains legacy v0.1 validation", () => {
    expect(inspectTorusSourceHash(hash("שׁ"))).toMatchObject({
      kind: "ready",
      source: "שׁ",
    });
    expect(inspectTorusSourceHash(hash("שׂ"))).toMatchObject({
      kind: "ready",
      source: "שׂ",
    });
    expect(
      inspectTorusSourceHash(hash("שׁ", "ivrit-torus-photonic-0.1")).kind,
    ).toBe("error");
    expect(
      inspectTorusSourceHash(hash("אב", "ivrit-torus-photonic-0.1")).kind,
    ).toBe("ready");
  });
});
