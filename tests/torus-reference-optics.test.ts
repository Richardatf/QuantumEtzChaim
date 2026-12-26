import { describe, expect, it } from "vitest";
import { defaultOptions, simulate } from "../src/ivrit-torus";

describe("independent analytical optical intensity reference", () => {
  it("matches 525 two-coupler cases with arbitrary phase, splitting and attenuation", () => {
    for (const k1 of [0, 0.2, 0.5, 0.8, 1]) {
      for (const k2 of [0, 0.2, 0.5, 0.8, 1]) {
        for (const degrees of [-180, -90, -45, 0, 45, 90, 180]) {
          for (const [sLoss, lLoss] of [
            [0, 0],
            [0.13, 0.31],
            [0.8, 0.2],
          ] as const) {
            // Direct intensity interference formula, independent of simulator
            // complex arithmetic or scheduling implementation.
            const ia = (1 - k1) * (1 - sLoss),
              ib = k1 * (1 - lLoss);
            const a = (1 - k2) * ia,
              b = k2 * ib;
            const outputA =
              a +
              b -
              2 * Math.sqrt(a * b) * Math.cos((degrees * Math.PI) / 180);
            const outputB = ia + ib - outputA;
            const options = {
              ...defaultOptions(),
              shortDelay: 1,
              longDelay: 1,
              shortLoss: sLoss,
              longLoss: lLoss,
              phaseBiasDegrees: degrees,
              defaultTap: 0,
            };
            options.addresses[0] = k1;
            options.addresses[1] = k2;
            const actual = simulate("א֑ ב֖", options).steps[1]!;
            expect(actual.outputShort).toBeCloseTo(outputA, 12);
            expect(actual.outputLong).toBeCloseTo(outputB, 12);
            expect(actual.cumulativeLoss).toBeCloseTo(1 - ia - ib, 12);
            expect(actual.balance).toBeCloseTo(1, 12);
          }
        }
      }
    }
  });
});
