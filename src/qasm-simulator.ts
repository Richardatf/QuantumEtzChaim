import { IVRIT_OPENQASM_GATES, type OpenQasmVersion } from "./openqasm.js";

/** A deliberately bounded, ideal classical simulator of QEC profiles 0.1 and 0.2 (semantic hold).
 * Parses the emitted OpenQASM rather than translating Hebrew a second time.
 * Not a general-purpose OpenQASM interpreter or quantum-hardware backend. */
export const QASM_SIMULATOR_ID = "qec-ideal-statevector-0.1";
export const MAX_SIM_QUBITS = 8;
export const MAX_SIM_GATES = 1024;
const gateArity = new Map(
  IVRIT_OPENQASM_GATES.map((gate) => [gate.operation, gate.arity]),
);

type Complex = readonly [number, number];
type Matrix = readonly [Complex, Complex, Complex, Complex];
export type CircuitGate = Readonly<{
  operation: string;
  operands: readonly number[];
}>;
export type ParsedCircuit = Readonly<{
  qubitCount: number;
  gates: readonly CircuitGate[];
}>;

export function projectionVersion(qasm: string): OpenQasmVersion {
  const header = qasm
    .split(/\r?\n/u)
    .map((line) => (line.split("//", 1)[0] ?? "").trim())
    .find(Boolean);
  if (header === "OPENQASM 3.0;") return "3.0";
  if (header === "OPENQASM 3.1;") return "3.1";
  throw new Error(
    "Only QEC OpenQASM 3.0 and experimental 3.1 projections are supported",
  );
}

export function parseProjection(qasm: string): ParsedCircuit {
  if (qasm.length > 200_000) throw new Error("Projection exceeds size limit");
  const lines = qasm
    .split(/\r?\n/u)
    .map((line) => (line.split("//", 1)[0] ?? "").trim())
    .filter(Boolean);
  projectionVersion(qasm);
  if (lines[1] !== 'include "stdgates.inc";')
    throw new Error("Expected standard gate library");
  const register = /^qubit\[(\d+)\] q;$/u.exec(lines[2] ?? "");
  const qubitCount = Number(register?.[1]);
  if (
    !Number.isInteger(qubitCount) ||
    qubitCount < 1 ||
    qubitCount > MAX_SIM_QUBITS
  )
    throw new Error(`Simulator supports 1–${MAX_SIM_QUBITS} qubits`);
  if (
    lines[3] !== `bit[${qubitCount}] result;` ||
    lines.at(-1) !== "result = measure q;"
  )
    throw new Error(
      "Expected matching classical register and final measurement",
    );
  const gateLines = lines.slice(4, -1);
  if (gateLines.length < 1 || gateLines.length > MAX_SIM_GATES)
    throw new Error(`Expected 1–${MAX_SIM_GATES} gates`);
  const gates = gateLines.map((line) => {
    const match = /^(\S+) (q\[\d+\](?:, q\[\d+\]){0,2});$/u.exec(line);
    if (!match)
      throw new Error(`Unsupported QASM statement: ${line.slice(0, 80)}`);
    const operation = match[1]!;
    const operands = [...match[2]!.matchAll(/q\[(\d+)\]/gu)].map((m) =>
      Number(m[1]),
    );
    if (gateArity.get(operation) !== operands.length)
      throw new Error(`Unsupported gate or arity: ${operation}`);
    if (
      operands.some((index) => index >= qubitCount) ||
      new Set(operands).size !== operands.length
    )
      throw new Error(`Invalid or repeated qubit operand: ${line}`);
    return { operation, operands };
  });
  return { qubitCount, gates };
}

const c = (re: number, im = 0): Complex => [re, im];
const C0 = c(0),
  C1 = c(1),
  H = Math.SQRT1_2;
const phase = (angle: number): Complex => c(Math.cos(angle), Math.sin(angle));
const X: Matrix = [C0, C1, C1, C0];
const Y: Matrix = [C0, c(0, -1), c(0, 1), C0];
const Z: Matrix = [C1, C0, C0, c(-1)];
const diagonal = (a: Complex, b: Complex): Matrix => [a, C0, C0, b];
const rx: Matrix = [c(H), c(0, -H), c(0, -H), c(H)];
const ry: Matrix = [c(H), c(-H), c(H), c(H)];
const matrices: Readonly<Record<string, Matrix>> = Object.freeze({
  "p(0)": diagonal(C1, C1),
  x: X,
  y: Y,
  z: Z,
  h: [c(H), c(H), c(H), c(-H)],
  s: diagonal(C1, c(0, 1)),
  sdg: diagonal(C1, c(0, -1)),
  t: diagonal(C1, phase(Math.PI / 4)),
  tdg: diagonal(C1, phase(-Math.PI / 4)),
  sx: [c(0.5, 0.5), c(0.5, -0.5), c(0.5, -0.5), c(0.5, 0.5)],
  "rx(pi/2)": rx,
  "ry(pi/2)": ry,
  "rz(pi/2)": diagonal(phase(-Math.PI / 4), phase(Math.PI / 4)),
  "p(pi/4)": diagonal(C1, phase(Math.PI / 4)),
  cx: X,
  cy: Y,
  cz: Z,
  "cp(pi/2)": diagonal(C1, c(0, 1)),
  "crx(pi/2)": rx,
  "cry(pi/2)": ry,
  ccx: X,
});

function mul(a: Complex, b: Complex): Complex {
  return c(a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]);
}
const add = (a: Complex, b: Complex): Complex => c(a[0] + b[0], a[1] + b[1]);

/** Strictly parse the optional browser sampling inputs. They are classical
 * reproducibility settings, not a physical shot reservation or quantum seed. */
export function parseSamplingSettings(shotsText: string, seedText: string) {
  const parse = (text: string, min: number, max: number, label: string) => {
    const value = text.trim();
    if (!/^[0-9]{1,10}$/u.test(value))
      throw new Error(`${label} must be a whole decimal number`);
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min || n > max)
      throw new Error(`${label} must be between ${min} and ${max}`);
    return n;
  };
  return {
    shots: parse(shotsText, 1, 4096, "Samples"),
    seed: parse(seedText, 0, 0xffffffff, "Seed"),
  };
}

export function simulateProjection(qasm: string, shots = 1024, seed = 17) {
  if (!Number.isInteger(shots) || shots < 1 || shots > 4096)
    throw new Error("Shots must be between 1 and 4096");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error("Seed must be an unsigned 32-bit integer");
  const circuit = parseProjection(qasm);
  const state: Complex[] = Array.from(
    { length: 2 ** circuit.qubitCount },
    (_, i) => (i === 0 ? C1 : C0),
  );
  // Qiskit/OpenQASM register convention: q[0] is the least-significant bit.
  for (const { operation, operands } of circuit.gates) {
    if (operation === "swap") {
      const a = 1 << operands[0]!,
        b = 1 << operands[1]!;
      for (let i = 0; i < state.length; i++) {
        if ((i & a) === 0 && (i & b) !== 0) {
          const j = i ^ a ^ b;
          [state[i], state[j]] = [state[j]!, state[i]!];
        }
      }
      continue;
    }
    const matrix = matrices[operation];
    if (!matrix) throw new Error(`No implementation for ${operation}`);
    const target = 1 << operands[operands.length - 1]!;
    const controls = operands
      .slice(0, -1)
      .reduce((mask, qubit) => mask | (1 << qubit), 0);
    for (let i = 0; i < state.length; i++) {
      if ((i & target) !== 0 || (i & controls) !== controls) continue;
      const j = i | target,
        a = state[i]!,
        b = state[j]!;
      state[i] = add(mul(matrix[0], a), mul(matrix[1], b));
      state[j] = add(mul(matrix[2], a), mul(matrix[3], b));
    }
  }
  const probabilities = state.map(([re, im]) => re * re + im * im);
  const norm = probabilities.reduce((sum, p) => sum + p, 0);
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > 1e-9)
    throw new Error("State failed normalization check");
  const cdf: number[] = [];
  probabilities.reduce((sum, p, i) => (cdf[i] = sum + p / norm), 0);
  cdf[cdf.length - 1] = 1;
  let randomState = seed >>> 0;
  // Reproducible classical sampling (Mulberry32); this is not quantum randomness.
  function random() {
    let t = (randomState = (randomState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const counts = probabilities.map(() => 0);
  for (let shot = 0; shot < shots; shot++) {
    const draw = random();
    const index = cdf.findIndex((cutoff) => draw < cutoff);
    if (index < 0) throw new Error("Sampling failed");
    counts[index] = counts[index]! + 1;
  }
  return {
    simulator: QASM_SIMULATOR_ID,
    ...circuit,
    shots,
    seed,
    norm,
    outcomes: state.map((amplitude, i) => ({
      bitstring: i.toString(2).padStart(circuit.qubitCount, "0"),
      amplitude,
      probability: probabilities[i]! / norm,
      count: counts[i]!,
    })),
  };
}
