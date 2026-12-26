import {
  assertOpticalOptions,
  DAGESH,
  LETTERS,
  parse,
  PROFILE,
  simulateCommands,
  type Command,
  type Options,
} from "./ivrit-torus";
export const PACKET_FORMAT = "ivrit-torus-controller-packet-0.1";
export const CODEC = "torus-u16le-0.1";
// Code 6 distinguishes Qubuts (-90 degrees) from Tsere (270 degrees):
// same physical phase, but retaining exact float enables exact replay.
const PHASES = [
  0,
  Math.PI / 4,
  Math.PI / 2,
  (3 * Math.PI) / 4,
  Math.PI,
  (3 * Math.PI) / 2,
  -Math.PI / 2,
];
const TAPS: [null, number, number] = [null, 0, 1];
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (value: string) => {
  if (!/^(?:[0-9a-f]{4}){1,128}$/.test(value))
    throw Error("Malformed aligned hexadecimal payload.");
  return Uint8Array.from(value.match(/../g)!, (n) => parseInt(n, 16));
};
const numeric = (c: Command) => [c.address, c.coupling, c.phase, c.tap];
const optionsSnapshot = (options: Options): Options => {
  assertOpticalOptions(options);
  return {
    shortDelay: options.shortDelay,
    longDelay: options.longDelay,
    shortLoss: options.shortLoss,
    longLoss: options.longLoss,
    defaultTap: options.defaultTap,
    phaseBiasDegrees: options.phaseBiasDegrees,
    addresses: [...options.addresses],
  };
};
export interface PacketData {
  format: typeof PACKET_FORMAT;
  opticalProfile: typeof PROFILE;
  codec: typeof CODEC;
  source: string;
  options: Options;
  instructionCount: number;
  hex: string;
}
export type ControllerPacket = PacketData & { sha256: string };
function encodeCommands(commands: readonly Command[], options: Options) {
  if (!commands.length || commands.length > 128)
    throw Error("1–128 commands required.");
  const bytes = new Uint8Array(commands.length * 2);
  commands.forEach((c, i) => {
    const phase = PHASES.indexOf(c.phase),
      tap = TAPS.indexOf(c.tap);
    const balanced = c.token.includes(DAGESH) ? 1 : 0;
    if (
      phase < 0 ||
      tap < 0 ||
      c.address < 0 ||
      c.address >= 22 ||
      c.coupling !== (balanced ? 0.5 : options.addresses[c.address])
    )
      throw Error("Command cannot be represented by this codec.");
    const word = c.address | (phase << 5) | (balanced << 8) | (tap << 9);
    bytes[2 * i] = word & 255;
    bytes[2 * i + 1] = word >> 8;
  });
  return bytes;
}
export function decodeControllerPayload(
  bytes: Uint8Array,
  options: Options,
): Command[] {
  assertOpticalOptions(options);
  if (!bytes.length || bytes.length > 256 || bytes.length % 2)
    throw Error("Payload must contain 1–128 aligned 16-bit instructions.");
  const commands: Command[] = [];
  for (let i = 0; i < bytes.length; i += 2) {
    const value = bytes[i]! | (bytes[i + 1]! << 8);
    const address = value & 31,
      phase = (value >> 5) & 7,
      balanced = (value >> 8) & 1,
      tap = (value >> 9) & 3;
    if (
      value >> 11 ||
      address > 21 ||
      phase >= PHASES.length ||
      tap >= TAPS.length
    )
      throw Error("Reserved encoding at instruction " + (i / 2 + 1) + ".");
    commands.push({
      token: hex(bytes.slice(i, i + 2)),
      letter: LETTERS[address]!,
      address,
      coupling: balanced ? 0.5 : options.addresses[address]!,
      phase: PHASES[phase]!,
      tap: TAPS[tap]!,
    });
  }
  return commands;
}
async function digest(data: PacketData): Promise<string> {
  const payload = new TextEncoder().encode(JSON.stringify(data));
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", payload)));
}
/** Compile but do not execute light/hardware. Verify each decoded control. */
export async function compileController(
  source: string,
  options: Options,
): Promise<ControllerPacket> {
  const snapshot = optionsSnapshot(options),
    parsed = parse(source, snapshot.addresses);
  const bytes = encodeCommands(parsed, snapshot),
    decoded = decodeControllerPayload(bytes, snapshot);
  if (
    JSON.stringify(parsed.map(numeric)) !== JSON.stringify(decoded.map(numeric))
  )
    throw Error("Binary control mismatch.");
  const data: PacketData = {
    format: PACKET_FORMAT,
    opticalProfile: PROFILE,
    codec: CODEC,
    source,
    options: snapshot,
    instructionCount: parsed.length,
    hex: hex(bytes),
  };
  return { ...data, sha256: await digest(data) };
}
const record = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const exactKeys = (x: Record<string, unknown>, keys: string[]) =>
  Object.keys(x).length === keys.length &&
  keys.every((k) => Object.hasOwn(x, k));
/** Verify digest AND source recompilation; digest is integrity, not authentication. */
export async function verifyControllerPacket(
  value: unknown,
): Promise<ControllerPacket> {
  if (
    !record(value) ||
    !exactKeys(value, [
      "format",
      "opticalProfile",
      "codec",
      "source",
      "options",
      "instructionCount",
      "hex",
      "sha256",
    ]) ||
    value.format !== PACKET_FORMAT ||
    value.opticalProfile !== PROFILE ||
    value.codec !== CODEC ||
    typeof value.source !== "string" ||
    value.source.length > 1024 ||
    typeof value.hex !== "string" ||
    typeof value.sha256 !== "string" ||
    !record(value.options)
  )
    throw Error("Invalid or unknown controller packet.");
  const o = value.options;
  if (
    !exactKeys(o, [
      "shortDelay",
      "longDelay",
      "shortLoss",
      "longLoss",
      "defaultTap",
      "phaseBiasDegrees",
      "addresses",
    ]) ||
    !Array.isArray(o.addresses) ||
    ![
      "shortDelay",
      "longDelay",
      "shortLoss",
      "longLoss",
      "defaultTap",
      "phaseBiasDegrees",
    ].every((k) => typeof o[k] === "number") ||
    o.addresses.some((x) => typeof x !== "number")
  )
    throw Error("Invalid controller configuration snapshot.");
  const expected = await compileController(
    value.source,
    o as unknown as Options,
  );
  fromHex(value.hex);
  if (
    value.hex !== expected.hex ||
    value.instructionCount !== expected.instructionCount ||
    value.sha256 !== expected.sha256
  )
    throw Error("Packet integrity or source recompilation mismatch.");
  return expected;
}
/** Replay two paths of the same classical simulator with identical configuration. */
export async function replayControllerPacket(packet: unknown) {
  const valid = await verifyControllerPacket(packet);
  const sourceSteps = simulateCommands(
    parse(valid.source, valid.options.addresses),
    valid.options,
  );
  const binarySteps = simulateCommands(
    decodeControllerPayload(fromHex(valid.hex), valid.options),
    valid.options,
  );
  const trace = (steps: typeof sourceSteps) =>
    steps.map(({ command, ...s }) => s);
  if (JSON.stringify(trace(sourceSteps)) !== JSON.stringify(trace(binarySteps)))
    throw Error("Binary replay disagrees with source.");
  return {
    instructionCount: valid.instructionCount,
    matched: true as const,
    finalBinary: binarySteps.at(-1)!,
    sha256: valid.sha256,
  };
}
export async function controllerPayloadBytes(packet: unknown) {
  return fromHex((await verifyControllerPacket(packet)).hex);
}

/** Check a companion binary against verified JSON without running the model. */
export async function compareControllerPayload(
  packet: unknown,
  bytes: Uint8Array,
) {
  if (!bytes.length || bytes.length > 256 || bytes.length % 2)
    throw Error("Raw binary must contain 1–128 aligned 16-bit instructions.");
  const expected = await controllerPayloadBytes(packet);
  if (bytes.length !== expected.length)
    throw Error(
      "Raw binary length mismatch: expected " +
        expected.length +
        " bytes; received " +
        bytes.length +
        ".",
    );
  const mismatch = expected.findIndex((b, i) => b !== bytes[i]);
  if (mismatch !== -1)
    throw Error(
      "Raw binary mismatch at instruction " +
        (Math.floor(mismatch / 2) + 1) +
        ", byte " +
        (mismatch + 1) +
        ": expected 0x" +
        hex(expected.slice(mismatch, mismatch + 1)) +
        "; received 0x" +
        hex(bytes.slice(mismatch, mismatch + 1)) +
        ".",
    );
  return { matched: true as const, byteCount: expected.length };
}

/** Read-only, exact JSON representations of verified packet configuration.
 * Display the packet's snapshot, not any live editor settings.
 */
export function controllerConfigurationSnapshot(packet: ControllerPacket) {
  const options = optionsSnapshot(packet.options);
  const fields = [
    ["shortDelay", "Short delay (bins)", options.shortDelay],
    ["longDelay", "Long delay (bins)", options.longDelay],
    ["shortLoss", "Short-loop power loss (fraction)", options.shortLoss],
    ["longLoss", "Long-loop power loss (fraction)", options.longLoss],
    ["defaultTap", "Default output tap (fraction)", options.defaultTap],
    ["phaseBiasDegrees", "Long-arm phase bias (°)", options.phaseBiasDegrees],
  ] as const;
  return {
    parameters: fields.map(([key, label, value]) => ({
      key,
      label,
      value: JSON.stringify(value),
    })),
    addresses: LETTERS.map((letter, index) => ({
      address: index,
      letter,
      value: JSON.stringify(options.addresses[index]),
    })),
  };
}
