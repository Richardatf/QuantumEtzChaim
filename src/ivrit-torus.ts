/** Ivrit Torus photonic controller 0.2 — classical complex-field model, not QASM. */
export const PROFILE = "ivrit-torus-photonic-0.2";
export const LEGACY_PROFILE = "ivrit-torus-photonic-0.1";
export const LETTERS = Array.from("אבגדהוזחטיכלמנסעפצקרשת");
const FINALS: Record<string, string> = {
  ך: "כ",
  ם: "מ",
  ן: "נ",
  ף: "פ",
  ץ: "צ",
};
export const VOWELS = [
  { mark: "", name: "Unpointed", phase: 0 },
  { mark: "\u05B0", name: "Sheva", phase: 0 },
  { mark: "\u05B4", name: "Hiriq", phase: Math.PI / 2 },
  { mark: "\u05B5", name: "Tsere", phase: (3 * Math.PI) / 2 },
  { mark: "\u05B6", name: "Segol", phase: Math.PI },
  { mark: "\u05B7", name: "Patah", phase: 0 },
  { mark: "\u05B8", name: "Qamats", phase: Math.PI / 4 },
  { mark: "\u05B9", name: "Holam", phase: (3 * Math.PI) / 4 },
  { mark: "\u05BB", name: "Qubuts", phase: -Math.PI / 2 },
] as const;
export const TIMING = [
  { mark: "", name: "Default tap", tap: null },
  { mark: "\u0591", name: "Etnachta · retain", tap: 0 },
  { mark: "\u0596", name: "Tipcha · release", tap: 1 },
] as const;
export const DAGESH = "\u05BC";
export const SHIN_DOT = "\u05C1";
export const SIN_DOT = "\u05C2";
export interface Command {
  token: string;
  letter: string;
  address: number;
  coupling: number;
  phase: number;
  tap: number | null;
}
export interface Options {
  shortDelay: number;
  longDelay: number;
  shortLoss: number;
  longLoss: number;
  defaultTap: number;
  phaseBiasDegrees: number;
  addresses: number[];
}
export const defaultOptions = (): Options => ({
  shortDelay: 1,
  longDelay: 2,
  shortLoss: 0.02,
  longLoss: 0.04,
  defaultTap: 0.1,
  phaseBiasDegrees: 0,
  addresses: Array.from({ length: 22 }, (_, i) => i / 21),
});
export const pairs = LETTERS.flatMap((a, i) =>
  LETTERS.slice(i + 1).map((b) => a + b),
);
export function parse(
  source: string,
  addresses: number[],
  allowShinSin = true,
): Command[] {
  assertAddressSettings(addresses);
  if (source.length > 1024) throw Error("Program too long.");
  const tokens: string[] = [];
  let canAttach = false;
  for (const ch of source.normalize("NFD")) {
    if (/\s/u.test(ch)) {
      canAttach = false;
      continue;
    }
    if (LETTERS.includes(ch) || FINALS[ch]) {
      tokens.push(ch);
      canAttach = true;
    } else if (/\p{M}/u.test(ch) && canAttach) tokens[tokens.length - 1] += ch;
    else throw Error("Unsupported token: " + ch);
  }
  if (!tokens.length || tokens.length > 128)
    throw Error("Enter 1–128 Hebrew letters.");
  return tokens.map((raw) => {
    const [base, ...marks] = Array.from(raw);
    const letter = FINALS[base!] ?? base!;
    const address = LETTERS.indexOf(letter);
    let phase: number = 0,
      coupling = addresses[address]!,
      tap: number | null = null;
    let vowelSeen = false,
      timingSeen = false,
      dageshSeen = false,
      shinSinSeen = false;
    for (const mark of marks) {
      const vowel = VOWELS.find((v) => v.mark === mark);
      const timing = TIMING.find((t) => t.mark === mark);
      if (vowel && !vowelSeen) {
        phase = vowel.phase;
        vowelSeen = true;
      } else if (timing && !timingSeen) {
        tap = timing.tap;
        timingSeen = true;
      } else if (mark === DAGESH && !dageshSeen) {
        coupling = 0.5;
        dageshSeen = true;
      } else if (
        allowShinSin &&
        letter === "ש" &&
        (mark === SHIN_DOT || mark === SIN_DOT) &&
        !shinSinSeen
      ) {
        // Orthography only: both dotted forms address the same Shin state.
        shinSinSeen = true;
      } else throw Error("Unsupported or repeated mark in " + raw + ".");
    }
    return { token: raw, letter, address, coupling, phase, tap };
  });
}
type Field = readonly [number, number];
const zero: Field = [0, 0];
const scale = (a: Field, s: number): Field => [a[0] * s, a[1] * s];
const add = (a: Field, b: Field): Field => [a[0] + b[0], a[1] + b[1]];
const power = (a: Field) => a[0] ** 2 + a[1] ** 2;
const phaseShift = (a: Field, phi: number): Field => [
  a[0] * Math.cos(phi) - a[1] * Math.sin(phi),
  a[0] * Math.sin(phi) + a[1] * Math.cos(phi),
];
export interface Step {
  tick: number;
  command: Command;
  pair: string | null;
  effectivePhase: number;
  arrivingShort: Field;
  arrivingLong: Field;
  outputShort: number;
  outputLong: number;
  loss: number;
  storedShort: number;
  storedLong: number;
  cumulativeOutput: number;
  cumulativeLoss: number;
  balance: number;
}
/** Validate every address, including sparse array holes, even when unused. */
function assertAddressSettings(addresses: number[]): void {
  if (
    !Array.isArray(addresses) ||
    addresses.length !== LETTERS.length ||
    LETTERS.some(
      (_, i) =>
        !Object.hasOwn(addresses, i) ||
        !Number.isFinite(addresses[i]) ||
        addresses[i]! < 0 ||
        addresses[i]! > 1,
    )
  )
    throw Error("Expected 22 coupling settings in [0,1].");
}
export function assertOpticalOptions(options: Options): void {
  for (const delay of [options.shortDelay, options.longDelay]) {
    if (!Number.isInteger(delay) || delay < 1 || delay > 16)
      throw Error("Delay must be 1–16 integer bins.");
  }
  for (const v of [options.shortLoss, options.longLoss, options.defaultTap]) {
    if (!Number.isFinite(v) || v < 0 || v > 1)
      throw Error("Power loss and tap fractions must lie in [0,1].");
  }
  if (
    !Number.isFinite(options.phaseBiasDegrees) ||
    Math.abs(options.phaseBiasDegrees) > 180
  )
    throw Error("Phase bias must be between −180° and 180°.");
  assertAddressSettings(options.addresses);
}
/** Shared representation-neutral optical kernel. Only numeric controls govern light. */
export function simulateCommands(
  commands: readonly Command[],
  options: Options,
): Step[] {
  assertOpticalOptions(options);
  if (
    !commands.length ||
    commands.length > 128 ||
    commands.some(
      (c) =>
        !Number.isInteger(c.address) ||
        c.address < 0 ||
        c.address >= LETTERS.length ||
        LETTERS[c.address] !== c.letter ||
        !Number.isFinite(c.phase) ||
        !Number.isFinite(c.coupling) ||
        c.coupling < 0 ||
        c.coupling > 1 ||
        (c.tap !== null && (!Number.isFinite(c.tap) || c.tap < 0 || c.tap > 1)),
    )
  ) {
    throw Error("Invalid numeric optical commands.");
  }
  const short = new Map<number, Field>([[0, [1, 0]]]);
  const long = new Map<number, Field>();
  const energy = (m: Map<number, Field>) =>
    [...m.values()].reduce((v, a) => v + power(a), 0);
  let cumulativeOutput = 0,
    cumulativeLoss = 0;
  const steps: Step[] = [];
  for (let tick = 0; tick < commands.length; tick++) {
    const command = commands[tick]!;
    const a = short.get(tick) ?? zero,
      b = long.get(tick) ?? zero;
    short.delete(tick);
    long.delete(tick);
    // Lossless unitary real beam splitter, preceded by phase shift in long arm.
    const effectivePhase =
      command.phase + (options.phaseBiasDegrees * Math.PI) / 180;
    const p = phaseShift(b, effectivePhase);
    const t = Math.sqrt(1 - command.coupling),
      r = Math.sqrt(command.coupling);
    const c = add(scale(a, t), scale(p, -r));
    const d = add(scale(a, r), scale(p, t));
    const tap = command.tap ?? options.defaultTap;
    const outputShort = tap * power(c),
      outputLong = tap * power(d);
    const loss =
      (1 - tap) * (options.shortLoss * power(c) + options.longLoss * power(d));
    short.set(
      tick + options.shortDelay,
      scale(c, Math.sqrt((1 - tap) * (1 - options.shortLoss))),
    );
    long.set(
      tick + options.longDelay,
      scale(d, Math.sqrt((1 - tap) * (1 - options.longLoss))),
    );
    cumulativeOutput += outputShort + outputLong;
    cumulativeLoss += loss;
    const storedShort = energy(short),
      storedLong = energy(long);
    const prev = commands[tick - 1]?.letter;
    const pair =
      prev && prev !== command.letter
        ? [prev, command.letter]
            .sort((x, y) => LETTERS.indexOf(x) - LETTERS.indexOf(y))
            .join("")
        : null;
    steps.push({
      tick,
      command,
      pair,
      effectivePhase,
      arrivingShort: a,
      arrivingLong: b,
      outputShort,
      outputLong,
      loss,
      storedShort,
      storedLong,
      cumulativeOutput,
      cumulativeLoss,
      balance: cumulativeOutput + cumulativeLoss + storedShort + storedLong,
    });
  }
  return steps;
}
export function simulate(source: string, options: Options) {
  const commands = parse(source, options.addresses);
  return {
    profile: PROFILE,
    source,
    options: { ...options, addresses: [...options.addresses] },
    steps: simulateCommands(commands, options),
  };
}

/** Finite detector-feedback scan of the distinct available phase settings.
 * Uses simulated detector power only to choose the best tested vowel.
 */
export function scanPhase(bias: number, port: "A" | "B") {
  if (port !== "A" && port !== "B") throw Error("Choose detector A or B.");
  const options = {
    ...defaultOptions(),
    shortDelay: 1,
    longDelay: 1,
    shortLoss: 0,
    longLoss: 0,
    defaultTap: 0,
    phaseBiasDegrees: bias,
  };
  const unique = VOWELS.filter(
    (v, i) =>
      VOWELS.findIndex(
        (w) => Math.abs(Math.sin((w.phase - v.phase) / 2)) < 1e-10,
      ) === i,
  );
  const candidates = unique.map((v) => {
    const source = "אּ֑ ב" + v.mark + "ּ֖";
    const output = simulate(source, options).steps[1]!;
    return {
      source,
      vowel: v.name,
      phase: v.phase,
      power: port === "A" ? output.outputShort : output.outputLong,
    };
  });
  const best = candidates.reduce((a, b) => (b.power > a.power + 1e-12 ? b : a));
  return { port, options, candidates, best };
}
