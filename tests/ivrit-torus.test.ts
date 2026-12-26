import { describe, expect, it } from "vitest";
import {
  defaultOptions,
  LETTERS,
  pairs,
  parse,
  simulate,
  simulateCommands,
  scanPhase,
} from "../src/ivrit-torus";
const ideal = () => ({
  ...defaultOptions(),
  shortDelay: 1,
  longDelay: 1,
  shortLoss: 0,
  longLoss: 0,
  defaultTap: 0,
});
describe("Ivrit Torus independent classical optical profile", () => {
  it("has 22 distinct addresses and all 231 unordered pairs", () => {
    expect(new Set(LETTERS).size).toBe(22);
    expect(new Set(pairs).size).toBe(231);
    expect(
      parse(LETTERS.join(""), defaultOptions().addresses).map((c) => c.address),
    ).toEqual(Array.from({ length: 22 }, (_, i) => i));
  });
  it("normalizes final letters without altering displayed source", () => {
    expect(
      parse("ךםןףץ", defaultOptions().addresses)
        .map((c) => c.letter)
        .join(""),
    ).toBe("כמנפצ");
  });
  it("50/50 beam splitter conserves power; full release yields two equal channels", () => {
    const s = simulate("אּ֖", ideal()).steps[0]!;
    expect(s.outputShort).toBeCloseTo(0.5, 12);
    expect(s.outputLong).toBeCloseTo(0.5, 12);
    expect(s.storedShort + s.storedLong).toBe(0);
    expect(s.balance).toBeCloseTo(1, 12);
  });
  it("two balanced couplers plus phase shift swap output ports", () => {
    const a = simulate("אּ֑ בּ֖", ideal()).steps[1]!;
    const b = simulate("אּ֑ בֶּ֖", ideal()).steps[1]!;
    expect(a.outputShort).toBeCloseTo(0, 12);
    expect(a.outputLong).toBeCloseTo(1, 12);
    expect(b.outputShort).toBeCloseTo(1, 12);
    expect(b.outputLong).toBeCloseTo(0, 12);
  });
  it("unequal delays do not falsely interfere at the first following bin", () => {
    const s = simulate("אּ֑ בּ֖", { ...ideal(), longDelay: 2 }).steps[1]!;
    expect(s.arrivingLong).toEqual([0, 0]);
    expect(s.outputShort).toBeCloseTo(0.25, 12);
    expect(s.outputLong).toBeCloseTo(0.25, 12);
    expect(s.storedLong).toBeCloseTo(0.5, 12);
  });
  it("power is accounted for across multiple lossy unequal-delay experiments", () => {
    const source = LETTERS.map(
      (l, i) => l + (i % 2 ? "ּ" : "") + (i % 3 ? "" : "ֶ"),
    )
      .join("")
      .repeat(4);
    for (let a = 1; a <= 4; a++)
      for (let b = 1; b <= 4; b++) {
        const { steps } = simulate(source, {
          ...defaultOptions(),
          shortDelay: a,
          longDelay: b,
        });
        for (const s of steps) expect(s.balance).toBeCloseTo(1, 10);
      }
  });
  it("dagesh overrides address; pair direction remains visible in source", () => {
    const s = simulate("תּאּ", ideal()).steps[1]!;
    expect(s.command.coupling).toBe(0.5);
    expect(s.pair).toBe("את");
  });
  it("rejects unsupported script, marks, duplicate marks, empty and bad parameters", () => {
    for (const source of ["", "abc", "אֶָ", "א֔", "א".repeat(129), "אׁ", "אּּ"])
      expect(() => simulate(source, ideal())).toThrow();
    expect(() => simulate("א", { ...ideal(), shortDelay: 0 })).toThrow();
    expect(() => simulate("א", { ...ideal(), shortLoss: 2 })).toThrow();
    expect(() => simulate("א", { ...ideal(), addresses: [] })).toThrow();
  });
  it("detector feedback compensates a 90 degree bias using measured power", () => {
    const a = scanPhase(90, "A"),
      b = scanPhase(90, "B");
    expect(a.best.power).toBeCloseTo(1, 12);
    expect(a.candidates).toHaveLength(6);
    expect(b.best.power).toBeCloseTo(1, 12);
    expect(a.best.source).not.toBe(b.best.source);
    expect(
      simulate(a.best.source, a.options).steps[1]!.outputShort,
    ).toBeCloseTo(1, 12);
    expect(simulate(b.best.source, b.options).steps[1]!.outputLong).toBeCloseTo(
      1,
      12,
    );
    expect(() => scanPhase(181, "A")).toThrow();
    expect(() => parse("א ֶ", defaultOptions().addresses)).toThrow();
  });
  it("preserves Shin and Sin dots without changing optical output or address", () => {
    const a = simulate("שּ֖", ideal()).steps[0]!;
    const b = simulate("שּׁ֖", ideal()).steps[0]!;
    const c = simulate("שּׂ֖", ideal()).steps[0]!;
    expect(b.command.token).toContain("ׁ");
    expect(c.command.token).toContain("ׂ");
    expect(b.command.address).toBe(a.command.address);
    expect(c.command.address).toBe(a.command.address);
    expect(b.outputShort).toBe(a.outputShort);
    expect(c.outputLong).toBe(a.outputLong);
    expect(() => parse("שׁׂ", ideal().addresses)).toThrow();
    expect(() => parse("שׁ", ideal().addresses, false)).toThrow();
  });
  it("rejects sparse calibration even for an unused address", () => {
    const addresses = defaultOptions().addresses;
    delete addresses[21];
    const options = { ...ideal(), addresses };
    const commands = parse("אּ", ideal().addresses);
    expect(() => parse("אּ", addresses)).toThrow("22 coupling settings");
    expect(() => simulate("אּ", options)).toThrow("22 coupling settings");
    expect(() => simulateCommands(commands, options)).toThrow(
      "22 coupling settings",
    );
  });
  it("replays every preview candidate and selects only the best tested classical power", () => {
    for (const bias of [-180, -137.5, -90, 0, 24.5, 90, 180]) {
      for (const port of ["A", "B"] as const) {
        const scan = scanPhase(bias, port);
        expect(scan.candidates).toHaveLength(6);
        expect(scan.options.phaseBiasDegrees).toBe(bias);
        for (const c of scan.candidates) {
          const final = simulate(c.source, scan.options).steps[1]!;
          expect(c.power).toBe(
            port === "A" ? final.outputShort : final.outputLong,
          );
          expect(scan.best.power + 1e-12).toBeGreaterThanOrEqual(c.power);
        }
      }
    }
  });
});
