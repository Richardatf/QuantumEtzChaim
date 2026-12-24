import { describe, expect, it } from "vitest";
import {
  compileIvritToOpenQasm,
  compileIvritToOpenQasm31,
} from "../src/openqasm.js";
import {
  createSimulationEvidence,
  compareProvidedMeasurements,
  sha256Text,
  replaySavedSimulationEvidence,
} from "../src/qasm-evidence.js";
import { simulateProjection } from "../src/qasm-simulator.js";

const source = "האאס";
const qasm = compileIvritToOpenQasm(source);
const result = simulateProjection(qasm);

describe("simulation evidence and supplied measurements", () => {
  it("binds exact QASM and replayable local results, never claiming hardware execution", async () => {
    const record = await createSimulationEvidence(source, qasm, result);
    expect(record.hardwareExecution).toBe(false);
    expect(record.evidenceClass).toBe("local-ideal-classical-simulation");
    expect(record.qasmSha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(await sha256Text(qasm + "\n")).not.toBe(record.qasmSha256);
    await expect(createSimulationEvidence("אור", qasm, result)).rejects.toThrow(
      "do not match",
    );
    await expect(
      createSimulationEvidence(source, qasm, { ...result, seed: 18 }),
    ).rejects.toThrow("replay");
  });
  it("distinguishes the experimental 3.1 artifact while preserving the same simulation", async () => {
    const q31 = compileIvritToOpenQasm31(source);
    const e31 = await createSimulationEvidence(
      source,
      q31,
      simulateProjection(q31),
    );
    const e30 = await createSimulationEvidence(source, qasm, result);
    expect(e31.profile).toBe("ivritcode-openqasm-0.2");
    expect(e31.qasmSha256).not.toBe(e30.qasmSha256);
    expect(e31.simulation).toEqual(e30.simulation);
    await expect(
      createSimulationEvidence(
        source,
        q31.replace("ivritcode-openqasm-0.2", "ivritcode-openqasm-0.1"),
        result,
      ),
    ).rejects.toThrow("do not match");
    const input = {
      schema: "qec-supplied-measurements-0.1",
      backend: "test_only",
      jobId: "test",
      shots: 2,
      counts: { "000": 1, "011": 1 },
      qasmSha256: e31.qasmSha256,
    };
    await expect(
      compareProvidedMeasurements(qasm, result, input),
    ).rejects.toThrow("exact QASM");
  });
  it("reconciles supplied measurement counts and reports distance without verifying hardware", async () => {
    const counts = { "000": 480, "011": 500, "001": 20 };
    const measurement = {
      schema: "qec-supplied-measurements-0.1",
      backend: "example_backend",
      jobId: "example_job",
      shots: 1000,
      counts,
      qasmSha256: await sha256Text(qasm),
    };
    const comparison = await compareProvidedMeasurements(
      qasm,
      result,
      measurement,
    );
    expect(comparison.totalVariationDistance).toBeCloseTo(0.02, 10);
    expect(comparison.evidenceClass).toBe(
      "user-provided-unverified-measurements",
    );
    for (const change of [
      { qasmSha256: "fake" },
      { counts: { "000": 1 } },
      { counts: { "000": 1001, "011": -1 } },
      { counts: { "1111": 1000 } },
      { jobId: "<script>" },
    ]) {
      await expect(
        compareProvidedMeasurements(qasm, result, {
          ...measurement,
          ...change,
        }),
      ).rejects.toThrow();
    }
  });
});

describe("independent saved simulation replay", () => {
  it.each(["3.0", "3.1"])(
    "replays actual browser exports for %s",
    async (version) => {
      const { readFileSync } = await import("node:fs");
      const saved = JSON.parse(
        readFileSync(
          new URL(`./fixtures/browser-export-${version}.json`, import.meta.url),
          "utf-8",
        ),
      );
      const result = await replaySavedSimulationEvidence(saved);
      expect(result).toEqual(saved);
      expect(result.hardwareExecution).toBe(false);
    },
  );
  it("allows key reordering and tiny float representation differences only", async () => {
    const saved = await createSimulationEvidence(source, qasm, result);
    const roundtrip = {
      ...saved,
      simulation: { ...saved.simulation, norm: saved.simulation.norm + 1e-15 },
    };
    const reordered = Object.fromEntries(Object.entries(roundtrip).reverse());
    expect(await replaySavedSimulationEvidence(reordered)).toEqual(saved);
  });
  it.each([
    (x: any) => {
      x.qasm += "\n";
    },
    (x: any) => {
      x.qasmSha256 = "0".repeat(64);
    },
    (x: any) => {
      x.profile = "ivritcode-openqasm-0.2";
    },
    (x: any) => {
      x.source = "אור";
    },
    (x: any) => {
      x.normalizedSource = "אור";
    },
    (x: any) => {
      x.hardwareExecution = true;
    },
    (x: any) => {
      x.evidenceClass = "hardware";
    },
    (x: any) => {
      x.jobId = "claimed-provider-job";
    },
    (x: any) => {
      x.simulation.shots = 4097;
    },
    (x: any) => {
      x.simulation.seed = -1;
    },
    (x: any) => {
      x.simulation.seed = undefined;
    },
    (x: any) => {
      x.simulation.gates[0].operands[0] = 2;
    },
    (x: any) => {
      x.simulation.outcomes[0].count += 1;
    },
    (x: any) => {
      x.simulation.outcomes[0].probability += 1e-5;
    },
    (x: any) => {
      x.simulation.outcomes[0].amplitude[0] += 1e-5;
    },
    (x: any) => {
      x.simulation.outcomes.pop();
    },
  ])("rejects independently altered evidence", async (tamper) => {
    const saved = JSON.parse(
      JSON.stringify(await createSimulationEvidence(source, qasm, result)),
    );
    tamper(saved);
    await expect(replaySavedSimulationEvidence(saved)).rejects.toThrow();
  });
});
