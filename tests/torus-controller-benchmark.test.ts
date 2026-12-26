import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { defaultOptions, simulateCommands } from "../src/ivrit-torus";
describe("representation-neutral Torus controller comparison", () => {
  it("verifies every benchmark program in all four representations", () => {
    const report = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--experimental-strip-types",
          "scripts/torus-controller-benchmark.mjs",
          "--verify-only",
        ],
        { encoding: "utf8" },
      ),
    );
    expect(report.workloads).toBe(57);
    expect(report.totalCommands).toBe(3185);
    expect(report.verifiedProgramRuns).toBe(228);
    expect(report.malformedRejected).toBe(24);
    expect(report.maxEnergyResidual).toBeLessThan(1e-12);
    expect(report.formatSizes.Hebrew.symbols).toBe(
      report.formatSizes["Compact ASCII"].symbols,
    );
    expect(report.formatSizes.Hebrew.bytes).toBe(
      report.formatSizes["Compact ASCII"].bytes * 2,
    );
    expect(report.formatSizes["Packed binary"].bytes).toBe(
      report.totalCommands * 2,
    );
  });
  it("rejects malformed direct numeric controls", () => {
    expect(() => simulateCommands([], defaultOptions())).toThrow();
    expect(() =>
      simulateCommands(
        [
          {
            token: "x",
            letter: "א",
            address: 21,
            coupling: 0.5,
            phase: 0,
            tap: null,
          },
        ],
        defaultOptions(),
      ),
    ).toThrow();
  });
});
