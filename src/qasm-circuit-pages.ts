import type { CircuitGate } from "./qasm-simulator.js";

export const CIRCUIT_PAGE_SIZE = 24;

/** Keep inspection bounded without omitting any compiled circuit step. */
export function circuitPage(gates: readonly CircuitGate[], page: number) {
  const pageCount = Math.ceil(gates.length / CIRCUIT_PAGE_SIZE);
  if (!Number.isInteger(page) || page < 0 || page >= pageCount)
    throw new RangeError("Circuit page out of range");
  const start = page * CIRCUIT_PAGE_SIZE;
  const end = Math.min(start + CIRCUIT_PAGE_SIZE, gates.length);
  return {
    start,
    end,
    pageCount,
    total: gates.length,
    gates: gates.slice(start, end),
  };
}
