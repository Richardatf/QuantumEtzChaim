import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

type Reference = { cases: { id: string; qasm: string }[] };
const read = (name: string) =>
  JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const report = read("../evidence/qasm-synthetic-isa-rehearsal.json");
const refs = [
  {
    version: "3.0",
    data: read("./fixtures/qasm-browser-aer.json") as Reference,
  },
  {
    version: "3.1",
    data: read("./fixtures/qasm-browser-aer31.json") as Reference,
  },
];
describe("pinned synthetic ISA rehearsal evidence", () => {
  it("covers every exact reference circuit without asserting hardware execution", () => {
    expect(report.schema).toBe("qec-synthetic-isa-rehearsal-0.1");
    expect(report.hardwareExecution).toBe(false);
    expect(report.target.calibrationData).toBe(false);
    expect(report.target.noiseModel).toBe(false);
    expect(report.target.basisGates).toEqual(["rz", "sx", "x", "cx"]);
    expect(report.caseCount).toBe(196);
    expect(report.cases).toHaveLength(196);
    const expected = new Map(
      refs.flatMap(({ version, data }) =>
        data.cases.map(
          (ref) =>
            [
              version + ":" + ref.id,
              createHash("sha256").update(ref.qasm).digest("hex"),
            ] as const,
        ),
      ),
    );
    for (const item of report.cases) {
      const key = item.version + ":" + item.id;
      expect(expected.get(key)).toBe(item.qasmSha256);
      expected.delete(key);
      expect(item.status).toBe("PASS");
      expect(item.stateEquivalentUpToGlobalPhase).toBe(true);
      expect([...item.classicalBitToPhysicalQubit].sort()).toEqual([0, 1, 2]);
      expect(item.maxReadoutProbabilityError).toBeLessThan(1e-9);
    }
    expect(expected.size).toBe(0);
    expect(
      report.cases.filter(
        (item: { classicalBitToPhysicalQubit: number[] }) =>
          item.classicalBitToPhysicalQubit.join(",") !== "0,1,2",
      ),
    ).toHaveLength(72);
  });
});
