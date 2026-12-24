import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compileIvritToOpenQasm,
  compileIvritToOpenQasm31,
} from "../src/openqasm.js";
import {
  MAX_SIM_QUBITS,
  parseProjection,
  parseSamplingSettings,
  simulateProjection,
} from "../src/qasm-simulator.js";

function loadReference(name: string) {
  return JSON.parse(
    readFileSync(new URL("./fixtures/" + name, import.meta.url), "utf8"),
  ) as {
    cases: {
      id: string;
      qasm: string;
      source?: string;
      amplitudes: [number, number][];
    }[];
  };
}
const reference = loadReference("qasm-browser-aer.json");
const experimental = loadReference("qasm-browser-aer31.json");

describe("QEC browser statevector simulator", () => {
  const cases = [
    ...reference.cases.map((item) => ({ ...item, version: "3.0" })),
    ...experimental.cases.map((item) => ({ ...item, version: "3.1" })),
  ];
  it.each(cases)(
    "$version $id matches independent Qiskit Aer amplitudes",
    ({ qasm, source, amplitudes, version }) => {
      const actual = simulateProjection(
        source
          ? version === "3.1"
            ? compileIvritToOpenQasm31(source)
            : compileIvritToOpenQasm(source)
          : qasm,
      );
      expect(actual.outcomes).toHaveLength(amplitudes.length);
      actual.outcomes.forEach((outcome, i) => {
        const expected = amplitudes[i]!;
        expect(outcome.amplitude[0]).toBeCloseTo(expected[0], 10);
        expect(outcome.amplitude[1]).toBeCloseTo(expected[1], 10);
        expect(outcome.probability).toBeCloseTo(
          expected[0] ** 2 + expected[1] ** 2,
          10,
        );
        if (outcome.probability < 1e-12) expect(outcome.count).toEqual(0);
      });
      expect(actual.outcomes.reduce((n, row) => n + row.count, 0)).toEqual(
        1024,
      );
      expect(actual.norm).toBeCloseTo(1, 10);
    },
  );
  it("samples reproducibly; Bell pair outcomes differ only in the first two register bits", () => {
    const qasm = compileIvritToOpenQasm("האאס");
    const a = simulateProjection(qasm);
    expect(a).toEqual(simulateProjection(qasm));
    expect(
      a.outcomes
        .filter((row) => row.probability > 0.001)
        .map((row) => row.bitstring),
    ).toEqual(["000", "011"]);
    expect(a.outcomes[0]!.count).toBeGreaterThan(400);
    expect(a.outcomes[3]!.count).toBeGreaterThan(400);
  });
  it("does not silently accept alternate language, unsupported gates, or altered measurement", () => {
    const qasm = compileIvritToOpenQasm("ב");
    expect(() =>
      parseProjection(qasm.replace("OPENQASM 3.0;", "OPENQASM 3.2;")),
    ).toThrow();
    expect(() =>
      parseProjection(qasm.replace("x q[0];", "reset q[0];")),
    ).toThrow();
    expect(() =>
      parseProjection(qasm.replace("result = measure q;", "measure q[0];")),
    ).toThrow();
    expect(() =>
      parseProjection(qasm.replace("x q[0];", "cx q[0], q[0];")),
    ).toThrow();
    expect(() => parseProjection(qasm.replace("x q[0];", "x q[3];"))).toThrow();
    expect(() =>
      simulateProjection(compileIvritToOpenQasm("ב", MAX_SIM_QUBITS + 1)),
    ).toThrow();
    expect(() => simulateProjection(qasm, 0)).toThrow();
    expect(() => simulateProjection(qasm, 1024, -1)).toThrow();
  });
  it("preserves the semantic hold across versions for all source fixtures", () => {
    expect(experimental.cases).toHaveLength(98);
    expect(reference.cases).toHaveLength(98);
    for (const item of reference.cases) {
      if (item.source) {
        expect(
          simulateProjection(compileIvritToOpenQasm31(item.source)),
        ).toEqual(simulateProjection(compileIvritToOpenQasm(item.source)));
      }
    }
  });
  it("bounded maximum valid circuit still normalizes", () => {
    const qasm = compileIvritToOpenQasm("ה".repeat(1024), MAX_SIM_QUBITS);
    const result = simulateProjection(qasm);
    expect(result.norm).toBeCloseTo(1, 9);
    expect(result.gates).toHaveLength(1024);
  });
});

describe("optional bounded classical sampling settings", () => {
  it.each([
    ["1", "0", 1, 0],
    ["1024", "17", 1024, 17],
    ["4096", "4294967295", 4096, 4294967295],
    [" 64 ", "00042", 64, 42],
  ])("parses %s samples and seed %s", (a, b, shots, seed) => {
    expect(parseSamplingSettings(a, b)).toEqual({ shots, seed });
  });
  it.each([
    ["", "17"],
    ["0", "17"],
    ["4097", "17"],
    ["1e3", "17"],
    ["1.5", "17"],
    ["64", "-1"],
    ["64", "4294967296"],
    ["64", ""],
    ["64", "1e2"],
    ["64", "1.1"],
    ["64", "0x20"],
  ])("rejects invalid inputs %s / %s", (a, b) => {
    expect(() => parseSamplingSettings(a, b)).toThrow();
  });
  it("changes sampled counts without changing the circuit or ideal outcomes", () => {
    const qasm = compileIvritToOpenQasm("האאס");
    const a = simulateProjection(qasm, 64, 0);
    const b = simulateProjection(qasm, 64, 4294967295);
    expect(a.gates).toEqual(b.gates);
    expect(a.outcomes.map((r) => r.probability)).toEqual(
      b.outcomes.map((r) => r.probability),
    );
    expect(a.outcomes.map((r) => r.count)).not.toEqual(
      b.outcomes.map((r) => r.count),
    );
    expect(a.outcomes.reduce((n, r) => n + r.count, 0)).toBe(64);
    expect(b).toEqual(simulateProjection(qasm, 64, 4294967295));
  });
});
