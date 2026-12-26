import {
  IVRIT_OPENQASM_PROFILE_30,
  IVRIT_OPENQASM_PROFILE_31,
  normalizeIvritSource,
  compileIvritToOpenQasmVersion,
  type OpenQasmVersion,
} from "./openqasm.js";
import { simulateProjection, projectionVersion } from "./qasm-simulator.js";

type Simulation = ReturnType<typeof simulateProjection>;

/** The same raw-source limit applies on compilation for the lab, export and replay. */
export const MAX_SIMULATION_SOURCE_LENGTH = 8192;
export function assertReplayableSimulationSource(source: string): void {
  if (source.length > MAX_SIMULATION_SOURCE_LENGTH)
    throw new Error(
      "Source exceeds the 8,192-character local evidence limit. Shorten the original pointed text before running.",
    );
}

/** Local editor preprocessing only: bound the original input first, then
 * remove surrounding whitespace for the existing frozen projection.
 * The original editor source remains in the evidence record. */
export function compileLocalSimulationSource(
  source: string,
  version: OpenQasmVersion,
  qubitCount = 3,
): string {
  assertReplayableSimulationSource(source);
  return compileIvritToOpenQasmVersion(source.trim(), version, qubitCount);
}

export async function sha256Text(source: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(source),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Evidence for a replay of a particular classical simulation, distinct from
 * normative Run Passports and from externally verified hardware evidence. */
export async function createSimulationEvidence(
  source: string,
  qasm: string,
  result: Simulation,
) {
  const version = projectionVersion(qasm);
  if (compileLocalSimulationSource(source, version, result.qubitCount) !== qasm)
    throw new Error("Source and compiled projection do not match");
  const replay = simulateProjection(qasm, result.shots, result.seed);
  if (JSON.stringify(replay) !== JSON.stringify(result))
    throw new Error("Simulation results do not replay exactly");
  return {
    schema: "qec-browser-simulation-evidence-0.1",
    evidenceClass: "local-ideal-classical-simulation",
    profile:
      version === "3.0" ? IVRIT_OPENQASM_PROFILE_30 : IVRIT_OPENQASM_PROFILE_31,
    source,
    normalizedSource: normalizeIvritSource(source.trim()),
    qasm,
    qasmSha256: await sha256Text(qasm),
    simulation: result,
    hardwareExecution: false,
  } as const;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Compare a supplied measurements record, not proof of a verified hardware job. */
export async function compareProvidedMeasurements(
  qasm: string,
  simulation: Simulation,
  input: unknown,
) {
  if (!isRecord(input) || input.schema !== "qec-supplied-measurements-0.1")
    throw new Error("Expected qec-supplied-measurements-0.1 record");
  if (input.qasmSha256 !== (await sha256Text(qasm)))
    throw new Error("Measurements do not match the exact QASM SHA-256");
  const backend = input.backend,
    jobId = input.jobId,
    shots = input.shots,
    counts = input.counts;
  if (
    typeof backend !== "string" ||
    !/^[A-Za-z0-9_-]{1,120}$/u.test(backend) ||
    typeof jobId !== "string" ||
    !/^[A-Za-z0-9_-]{1,120}$/u.test(jobId)
  )
    throw new Error("Provide a backend and job identifier");
  if (
    typeof shots !== "number" ||
    !Number.isSafeInteger(shots) ||
    shots < 1 ||
    shots > 1_000_000 ||
    !isRecord(counts)
  )
    throw new Error("Invalid supplied shots or counts");
  let total = 0;
  const validOutcomes = new Set(
    simulation.outcomes.map((row) => row.bitstring),
  );
  for (const [bits, count] of Object.entries(counts)) {
    if (
      !validOutcomes.has(bits) ||
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > shots
    )
      throw new Error("Invalid measurement outcome or count");
    total += count;
  }
  if (total !== shots) throw new Error("Counts must add to the declared shots");
  const rows = simulation.outcomes.map((item) => {
    const count = (counts[item.bitstring] ?? 0) as number;
    return {
      bitstring: item.bitstring,
      idealProbability: item.probability,
      observedProbability: count / shots,
      count,
    };
  });
  const totalVariationDistance =
    rows.reduce(
      (sum, row) =>
        sum + Math.abs(row.idealProbability - row.observedProbability),
      0,
    ) / 2;
  return {
    evidenceClass: "user-provided-unverified-measurements",
    backend,
    jobId,
    shots,
    totalVariationDistance,
    rows,
  };
}

/** Independently replay a saved local evidence record, never changing the lab
 * or trusting imported results. Exact structural fields and seeded counts,
 * with a tiny absolute tolerance only for floating-point state values across
 * JS math implementations. The hash binds QASM bytes, not identity or origin. */
export async function replaySavedSimulationEvidence(input: unknown) {
  if (
    !isRecord(input) ||
    input.schema !== "qec-browser-simulation-evidence-0.1"
  )
    throw new Error("Expected qec-browser-simulation-evidence-0.1 record");
  if (
    input.evidenceClass !== "local-ideal-classical-simulation" ||
    input.hardwareExecution !== false
  )
    throw new Error("Only local classical evidence can be replayed");
  if (
    typeof input.source !== "string" ||
    input.source.length > MAX_SIMULATION_SOURCE_LENGTH ||
    typeof input.qasm !== "string" ||
    input.qasm.length > 200_000 ||
    !isRecord(input.simulation)
  )
    throw new Error("Missing or oversized simulation record");
  const sim = input.simulation;
  if (
    typeof sim.shots !== "number" ||
    !Number.isInteger(sim.shots) ||
    typeof sim.seed !== "number" ||
    !Number.isInteger(sim.seed)
  )
    throw new Error("Invalid recorded seed or shots");
  // Preflight the bounded simulator before compiling the source.
  const replay = simulateProjection(input.qasm, sim.shots, sim.seed);
  const expected = await createSimulationEvidence(
    input.source,
    input.qasm,
    replay,
  );
  if (input.qasmSha256 !== expected.qasmSha256)
    throw new Error("QASM SHA-256 does not match the saved circuit");
  const matches = (a: unknown, b: unknown, path: string): boolean => {
    if (typeof b === "number") {
      if (typeof a !== "number" || !Number.isFinite(a)) return false;
      const floatField =
        /^simulation\.(?:norm|outcomes\.\d+\.(?:probability|amplitude\.[01]))$/u.test(
          path,
        );
      return floatField ? Math.abs(a - b) <= 1e-12 : a === b;
    }
    if (Array.isArray(b))
      return (
        Array.isArray(a) &&
        a.length === b.length &&
        b.every((value, i) => matches(a[i], value, `${path}.${i}`))
      );
    if (isRecord(b))
      return (
        isRecord(a) &&
        Object.keys(a).length === Object.keys(b).length &&
        Object.keys(b).every(
          (key) =>
            Object.hasOwn(a, key) &&
            matches(a[key], b[key], path ? `${path}.${key}` : key),
        )
      );
    return a === b;
  };
  if (!matches(input, expected, ""))
    throw new Error(
      "Saved evidence differs from the independently replayed record",
    );
  return expected;
}
