// Reproducible comparison of four *representations* of identical classical
// optical controls. No hardware, no claims of intrinsic Hebrew speed.
import { performance } from "node:perf_hooks";
import { cpus } from "node:os";
import { createHash } from "node:crypto";
import {
  LETTERS,
  PROFILE,
  DAGESH,
  defaultOptions,
  parse,
  simulateCommands,
} from "../src/ivrit-torus.ts";
const PHASES = [0, 45, 90, 135, 180, 270];
const PHASE_MARKS = ["", "ָ", "ִ", "ֹ", "ֶ", "ֵ"];
const PHASE_RADIANS = [
  0,
  Math.PI / 4,
  Math.PI / 2,
  (3 * Math.PI) / 4,
  Math.PI,
  (3 * Math.PI) / 2,
];
const ASCII = "ABCDEFGHIJKLMNOPQRSTUV";
const TAPS = [null, 0, 1];
const timing = ["", "֑", "֖"];
const asciiTiming = ["", "-", "+"];
const enc = new TextEncoder();
function op(a, p = 0, b = 0, t = 0) {
  return { a, p, b, t };
}
const cmd = (o, options, token) => ({
  token,
  letter: LETTERS[o.a],
  address: o.a,
  coupling: o.b ? 0.5 : options.addresses[o.a],
  phase: PHASE_RADIANS[o.p],
  tap: TAPS[o.t],
});
function bounded(out) {
  if (!out.length || out.length > 128) throw Error("1–128 controls required");
  return out;
}
const encodeHebrew = (ops) =>
  ops
    .map(
      (o) =>
        LETTERS[o.a] + PHASE_MARKS[o.p] + (o.b ? DAGESH : "") + timing[o.t],
    )
    .join("");
// Fair compact baseline: 22 ASCII address tokens; optional digit selecting the
// exact same six phase values, * for 50/50, -/+ for retain/release.
// No delimiters when not needed, just like Hebrew.
const encodeAscii = (ops) =>
  ops
    .map(
      (o) =>
        ASCII[o.a] +
        (o.p ? String(o.p) : "") +
        (o.b ? "*" : "") +
        asciiTiming[o.t],
    )
    .join("");
function decodeAscii(source, options) {
  const results = [];
  let token = null;
  for (const ch of source) {
    const a = ASCII.indexOf(ch);
    if (a >= 0) {
      token = { a, p: 0, b: 0, t: 0, raw: ch, seenPhase: false };
      results.push(token);
      continue;
    }
    if (!token) throw Error("Unknown prefix");
    token.raw += ch;
    const p = "12345".indexOf(ch) + 1;
    if (p > 0 && !token.seenPhase) {
      token.p = p;
      token.seenPhase = true;
    } else if (ch === "*" && !token.b) token.b = 1;
    else if ((ch === "-" || ch === "+") && !token.t)
      token.t = ch === "-" ? 1 : 2;
    else throw Error("Unknown or repeated modifier");
  }
  return bounded(results).map((o) => cmd(o, options, o.raw));
}
// Structured numeric tuples: explicit address, coupling fraction, phase
// degrees and nullable output tap. No verbose object keys.
const encodeJson = (ops, options) =>
  JSON.stringify(
    ops.map((o) => [
      o.a,
      o.b ? 0.5 : options.addresses[o.a],
      PHASES[o.p],
      TAPS[o.t],
    ]),
  );
function decodeJson(source, options) {
  const rows = JSON.parse(source);
  if (!Array.isArray(rows)) throw Error("Expected tuple array");
  return bounded(rows).map((row) => {
    if (!Array.isArray(row) || row.length !== 4) throw Error("Tuple shape");
    const [a, c, p, t] = row;
    if (
      !Number.isInteger(a) ||
      a < 0 ||
      a > 21 ||
      !Number.isFinite(c) ||
      c < 0 ||
      c > 1 ||
      !PHASES.includes(p) ||
      !TAPS.includes(t)
    )
      throw Error("Tuple range");
    return {
      token: JSON.stringify(row),
      letter: LETTERS[a],
      address: a,
      coupling: c,
      phase: PHASE_RADIANS[PHASES.indexOf(p)],
      tap: t,
    };
  });
}
// Binary baseline: 11 bits, packed into two bytes per instruction for
// alignment: address5, phase3, balanced1, tap2. Reserved bits fail closed.
function encodePacked(ops) {
  const out = new Uint8Array(2 * ops.length);
  ops.forEach((o, i) => {
    const v = o.a | (o.p << 5) | (o.b << 8) | (o.t << 9);
    out[2 * i] = v & 255;
    out[2 * i + 1] = v >> 8;
  });
  return out;
}
function decodePacked(bytes, options) {
  if (bytes.length % 2) throw Error("Unaligned controls");
  const out = [];
  for (let i = 0; i < bytes.length; i += 2) {
    const v = bytes[i] | (bytes[i + 1] << 8);
    const o = { a: v & 31, p: (v >> 5) & 7, b: (v >> 8) & 1, t: (v >> 9) & 3 };
    if (v >> 11 || o.a > 21 || o.p > 5 || o.t > 2)
      throw Error("Reserved binary value");
    out.push(cmd(o, options, String(v)));
  }
  return bounded(out);
}
function fixture(label, ops, settings = {}) {
  return { label, ops, options: { ...defaultOptions(), ...settings } };
}
const ideal = {
  shortDelay: 1,
  longDelay: 1,
  shortLoss: 0,
  longLoss: 0,
  defaultTap: 0,
};
const fixtures = [
  fixture(
    "balanced interferometer 0°",
    [op(0, 0, 1, 1), op(1, 0, 1, 2)],
    ideal,
  ),
  fixture(
    "balanced interferometer 180°",
    [op(0, 0, 1, 1), op(1, 4, 1, 2)],
    ideal,
  ),
  fixture("unequal delays", [op(0, 0, 1, 1), op(1, 0, 1, 2), op(2, 0, 1, 2)], {
    ...ideal,
    longDelay: 2,
  }),
  fixture(
    "phase and loss sweep",
    [0, 1, 2, 3, 4, 5].map((p) => op(p, p, 1, p === 5 ? 2 : 1)),
    { shortDelay: 1, longDelay: 1 },
  ),
  fixture(
    "all 22 addresses",
    Array.from({ length: 22 }, (_, a) =>
      op(a, a % 6, a % 3 === 0 ? 1 : 0, a % 3),
    ),
  ),
];
const gates = [];
for (let a = 0; a < 22; a++)
  for (let b = a + 1; b < 22; b++) gates.push(op(a), op(b));
for (let i = 0; i < gates.length; i += 128)
  fixtures.push(
    fixture("231 pair coverage " + (i / 128 + 1), gates.slice(i, i + 128)),
  );
let seed = 0x1a2b3c4d;
const rand = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % n;
};
for (const length of [8, 32, 128])
  for (let s = 0; s < 16; s++)
    fixtures.push(
      fixture(
        "seeded " + length + "-" + s,
        Array.from({ length }, () =>
          op(rand(22), rand(6), rand(100) < 35 ? 1 : 0, rand(3)),
        ),
        {
          shortDelay: 1 + rand(4),
          longDelay: 1 + rand(4),
          shortLoss: rand(21) / 100,
          longLoss: rand(21) / 100,
        },
      ),
    );
const formats = {
  Hebrew: { encode: encodeHebrew, decode: parseHebrew },
  "Compact ASCII": { encode: encodeAscii, decode: decodeAscii },
  "Numeric JSON tuples": { encode: encodeJson, decode: decodeJson },
  "Packed binary": { encode: encodePacked, decode: decodePacked },
};
function parseHebrew(source, options) {
  return parse(source, options.addresses);
}
const numeric = (c) => [c.address, c.coupling, c.phase, c.tap];
const trace = (steps) => steps.map(({ command, ...s }) => s);
const bytes = (x) => (typeof x === "string" ? enc.encode(x).length : x.length);
const symbols = (x) => (typeof x === "string" ? Array.from(x).length : null);
const corpus = [];
let maxDelta = 0;
for (const f of fixtures) {
  const reference = f.ops.map((o) => cmd(o, f.options, "reference"));
  const expected = simulateCommands(reference, f.options);
  const prepared = { label: f.label, commands: f.ops.length, formats: {} };
  for (const [name, format] of Object.entries(formats)) {
    const data = format.encode(f.ops, f.options),
      decoded = format.decode(data, f.options);
    if (
      JSON.stringify(decoded.map(numeric)) !==
      JSON.stringify(reference.map(numeric))
    )
      throw Error("Semantic mismatch " + f.label + " / " + name);
    const actual = simulateCommands(decoded, f.options);
    const want = trace(expected),
      got = trace(actual);
    if (JSON.stringify(want) !== JSON.stringify(got))
      throw Error("Optical trace mismatch " + f.label + " / " + name);
    for (let i = 0; i < actual.length; i++)
      maxDelta = Math.max(maxDelta, Math.abs(actual[i].balance - 1));
    prepared.formats[name] = {
      data,
      bytes: bytes(data),
      symbols: symbols(data),
    };
  }
  corpus.push(prepared);
}
const totalCommands = fixtures.reduce((s, f) => s + f.ops.length, 0);
const formatSizes = Object.fromEntries(
  Object.keys(formats).map((name) => [
    name,
    {
      bytes: corpus.reduce((sum, f) => sum + f.formats[name].bytes, 0),
      symbols:
        name === "Packed binary"
          ? null
          : corpus.reduce((sum, f) => sum + f.formats[name].symbols, 0),
    },
  ]),
);
// Error cases specific to each representation, equivalent malformed categories;
// no human-error inference.
let rejected = 0;
const invalid = {
  Hebrew: ["", "אׁ", "שׁׂ", "אֶֶ", "x", "א".repeat(129)],
  "Compact ASCII": ["", "*A", "A11", "A**", "A?", "A".repeat(129)],
  "Numeric JSON tuples": [
    "[]",
    "[[22,0,0,null]]",
    "[[0,2,0,1]]",
    "[[0,0.5,360,1]]",
    "[[0,0.5,0,2]]",
    JSON.stringify(Array.from({ length: 129 }, () => [0, 0, 0, null])),
  ],
  "Packed binary": [
    new Uint8Array(),
    Uint8Array.of(0),
    Uint8Array.of(31, 0),
    Uint8Array.of(224, 0),
    Uint8Array.of(0, 6),
    new Uint8Array(258),
  ],
};
for (const [name, items] of Object.entries(invalid))
  for (const data of items) {
    try {
      formats[name].decode(data, defaultOptions());
    } catch {
      rejected++;
      continue;
    }
    throw Error("Accepted malformed " + name);
  }
const report = {
  profile: PROFILE,
  method:
    "Independent control plans encoded in four representations, numeric command vectors verified exactly, shared kernel traces verified exactly.",
  workloads: fixtures.length,
  totalCommands,
  verifiedProgramRuns: fixtures.length * 4,
  malformedRejected: rejected,
  maxEnergyResidual: maxDelta,
  formatSizes,
  comparisonExamples: corpus.slice(0, 4).map((f) => ({
    label: f.label,
    commands: f.commands,
    formats: Object.fromEntries(
      Object.entries(f.formats).map(([n, v]) => [
        n,
        {
          bytes: v.bytes,
          representation:
            typeof v.data === "string"
              ? v.data
              : Buffer.from(v.data).toString("hex"),
        },
      ]),
    ),
  })),
  corpusSha256: createHash("sha256")
    .update(JSON.stringify(fixtures))
    .digest("hex"),
};
if (!process.argv.includes("--verify-only")) {
  const names = Object.keys(formats),
    samples = Object.fromEntries(names.map((n) => [n, []]));
  let checksum = 0;
  // Warm each parser on same corpus, then alternate rotation and reverse order,
  // measure parse only. Equal kernel means no optical-execution speed claim.
  const pass = (name, repetitions) => {
    const start = performance.now();
    for (let k = 0; k < repetitions; k++)
      for (let i = 0; i < fixtures.length; i++)
        checksum += formats[name].decode(
          corpus[i].formats[name].data,
          fixtures[i].options,
        ).length;
    return ((performance.now() - start) * 1e6) / (repetitions * totalCommands);
  };
  for (const name of names) pass(name, 12);
  for (let r = 0; r < 9; r++) {
    const ordered = names.map((_, i) => names[(r + i) % names.length]);
    if (r % 2) ordered.reverse();
    for (const n of ordered) samples[n].push(pass(n, 24));
  }
  report.parserNsPerCommand = Object.fromEntries(
    names.map((n) => {
      const sorted = [...samples[n]].sort((a, b) => a - b);
      return [
        n,
        {
          median: sorted[4],
          min: sorted[0],
          max: sorted[8],
          samples: samples[n],
        },
      ];
    }),
  );
  report.runtime = {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    checksum,
  };
}
console.log(JSON.stringify(report, null, 2));
