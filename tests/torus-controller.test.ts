import { describe, expect, it } from "vitest";
import {
  defaultOptions,
  LETTERS,
  parse,
  simulate,
  simulateCommands,
} from "../src/ivrit-torus";
import {
  compareControllerPayload,
  compileController,
  controllerConfigurationSnapshot,
  controllerPayloadBytes,
  decodeControllerPayload,
  replayControllerPacket,
  verifyControllerPacket,
} from "../src/torus-controller";
describe("packed Hebrew optical controller packet", () => {
  const ideal = () => ({
    ...defaultOptions(),
    shortDelay: 1,
    longDelay: 1,
    shortLoss: 0,
    longLoss: 0,
    defaultTap: 0,
  });
  it("compiles two pointed controls to four exact little-endian bytes; only explicit replay computes light", async () => {
    const packet = await compileController("אּ֑ בֶּ֖", ideal());
    expect(packet.hex).toBe("00038105"); // 0 + balanced + retain; 1 + phase4 + balanced + release.
    expect(packet.instructionCount).toBe(2);
    expect((await controllerPayloadBytes(packet)).length).toBe(4);
    const proof = await replayControllerPacket(packet);
    expect(proof.finalBinary.outputShort).toBeCloseTo(1, 12);
    expect(proof.matched).toBe(true);
  });
  it("preserves orthographic source while identical optical bytes carry Shin or Sin", async () => {
    const a = await compileController("שּׁ֖", ideal()),
      b = await compileController("שּׂ֖", ideal());
    expect(a.hex).toBe(b.hex);
    expect(a.sha256).not.toBe(b.sha256);
    expect(a.source).toContain("ׁ");
    expect(b.source).toContain("ׂ");
  });
  it("checks all 22 addresses with seven phases, both coupling modes and three tap choices", async () => {
    const phases = ["", "ָ", "ִ", "ֹ", "ֶ", "ֵ", "ֻ"];
    const controls = LETTERS.flatMap((l) =>
      phases.flatMap((v) =>
        ["", "ּ"].flatMap((d) => ["", "֑", "֖"].map((t) => l + v + d + t)),
      ),
    );
    const options = { ...defaultOptions(), phaseBiasDegrees: 64 };
    for (let i = 0; i < controls.length; i += 128) {
      const source = controls.slice(i, i + 128).join(" ");
      const packet = await compileController(source, options);
      expect((await replayControllerPacket(packet)).matched).toBe(true);
    }
    expect(controls).toHaveLength(924);
  });
  it("binds calibration and source to the fingerprint, rejecting changed bytes or config", async () => {
    const p = await compileController("אב", defaultOptions());
    expect(
      (await verifyControllerPacket(JSON.parse(JSON.stringify(p)))).sha256,
    ).toBe(p.sha256);
    await expect(
      verifyControllerPacket({ ...p, hex: "00000000" }),
    ).rejects.toThrow();
    await expect(
      verifyControllerPacket({
        ...p,
        options: { ...p.options, addresses: Array(22).fill(0) },
      }),
    ).rejects.toThrow();
    await expect(
      verifyControllerPacket({ ...p, extra: true }),
    ).rejects.toThrow();
    await expect(
      verifyControllerPacket({ ...p, source: "אג" }),
    ).rejects.toThrow();
  });
  it("rejects reserved bits, invalid address, phase code 7, tap code 3 and odd payloads", () => {
    for (const bytes of [[0], [0, 8], [22, 0], [224, 0], [0, 6]])
      expect(() =>
        decodeControllerPayload(Uint8Array.from(bytes), ideal()),
      ).toThrow();
  });
  it("matches direct source engine with all seven phases including Qubuts", async () => {
    const source = "אּ֑ בֻּ֑ גֵּ֖";
    const options = ideal();
    const packet = await compileController(source, options);
    const decoded = decodeControllerPayload(
      await controllerPayloadBytes(packet),
      options,
    );
    expect(decoded.map((c) => [c.address, c.phase, c.coupling, c.tap])).toEqual(
      parse(source, options.addresses).map((c) => [
        c.address,
        c.phase,
        c.coupling,
        c.tap,
      ]),
    );
    const a = simulate(source, options).steps.map(
        ({ command, ...rest }) => rest,
      ),
      b = simulateCommands(decoded, options).map(
        ({ command, ...rest }) => rest,
      );
    expect(a).toEqual(b);
  });
  it("compares an exported companion binary only against verified JSON", async () => {
    const p = await compileController("אּ֑ בֶּ֖", ideal());
    const bytes = await controllerPayloadBytes(p);
    expect(await compareControllerPayload(p, bytes)).toEqual({
      matched: true,
      byteCount: 4,
    });
    const changed = bytes.slice();
    changed[2] = 0;
    await expect(compareControllerPayload(p, changed)).rejects.toThrow(
      "instruction 2, byte 3: expected 0x81; received 0x00",
    );
    await expect(
      compareControllerPayload(p, bytes.slice(0, 2)),
    ).rejects.toThrow("expected 4 bytes; received 2");
    await expect(
      compareControllerPayload(p, new Uint8Array(6)),
    ).rejects.toThrow("expected 4 bytes; received 6");
    for (const length of [0, 1, 257, 258])
      await expect(
        compareControllerPayload(p, new Uint8Array(length)),
      ).rejects.toThrow("aligned 16-bit instructions");
    await expect(
      compareControllerPayload({ ...p, sha256: "tampered" }, bytes),
    ).rejects.toThrow("integrity");
  });
  it("exposes all exact bound configuration values separately from live options", async () => {
    const options = {
      ...ideal(),
      shortDelay: 3,
      longDelay: 11,
      shortLoss: 0.1234567890123456,
      longLoss: 0.75,
      defaultTap: 0.3333333333333333,
      phaseBiasDegrees: -12.3456789,
    };
    options.addresses[1] = 0.1234567890123456;
    const packet = await compileController("אב", options);
    const snapshot = controllerConfigurationSnapshot(
      await verifyControllerPacket(packet),
    );
    expect(snapshot.parameters.map((row) => row.value)).toEqual([
      "3",
      "11",
      "0.1234567890123456",
      "0.75",
      "0.3333333333333333",
      "-12.3456789",
    ]);
    expect(snapshot.addresses).toHaveLength(22);
    expect(snapshot.addresses[1]).toEqual({
      address: 1,
      letter: "ב",
      value: "0.1234567890123456",
    });
    expect(snapshot.addresses[21]).toEqual({
      address: 21,
      letter: "ת",
      value: "1",
    });
    options.addresses[1] = 1;
    expect(snapshot.addresses[1]!.value).toBe("0.1234567890123456");
    expect(packet.options.addresses[1]).toBe(0.1234567890123456);
  });
});
