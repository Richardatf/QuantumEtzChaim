import { describe, expect, it } from "vitest";
import { circuitPage } from "../src/qasm-circuit-pages.js";
import { compileIvritToOpenQasmVersion } from "../src/openqasm.js";
import { parseProjection } from "../src/qasm-simulator.js";

describe("bounded circuit inspection", () => {
  it.each([1, 24, 25, 61, 1024])(
    "exposes all %i compiled steps exactly once",
    (length) => {
      const gates = parseProjection(
        compileIvritToOpenQasmVersion(
          "אהסשת".repeat(205).slice(0, length),
          "3.1",
        ),
      ).gates;
      const count = circuitPage(gates, 0).pageCount;
      const pages = Array.from({ length: count }, (_, page) =>
        circuitPage(gates, page),
      );
      expect(pages.flatMap((p) => p.gates)).toEqual(gates);
      expect(pages.at(-1)?.end).toBe(length);
      expect(pages.every((p) => p.gates.length <= 24)).toBe(true);
      expect(() => circuitPage(gates, count)).toThrow(RangeError);
      expect(() => circuitPage(gates, -1)).toThrow(RangeError);
      expect(() => circuitPage(gates, 0.5)).toThrow(RangeError);
    },
  );
});
