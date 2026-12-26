import {
  defaultOptions,
  LETTERS,
  VOWELS,
  TIMING,
  DAGESH,
  SHIN_DOT,
  SIN_DOT,
  simulate,
  scanPhase,
} from "./ivrit-torus";
import { inspectTorusSourceHash } from "./torus-source-handoff";
import {
  compareControllerPayload,
  compileController,
  controllerConfigurationSnapshot,
  controllerPayloadBytes,
  replayControllerPacket,
  verifyControllerPacket,
  type ControllerPacket,
} from "./torus-controller";
import { editTorusKeyboard, TORUS_KEY_LETTERS } from "./torus-keyboard";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const text = (id: string, value: string) => {
  el(id).textContent = value;
};
const program = el<HTMLTextAreaElement>("program");
let addresses = defaultOptions().addresses;
let packet: ControllerPacket | null = null;
let packetEpoch = 0;
let comparisonEpoch = 0;
let result: ReturnType<typeof simulate> | null = null,
  cursor = 0,
  timer: number | null = null;
const pct = (v: number) => (100 * v).toFixed(2) + "%";
const phaseDeg = (p: number) => ((p * 180) / Math.PI).toFixed(0) + "°";
const option = (value: string, label: string) => {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  return o;
};
LETTERS.forEach((l, i) =>
  select("letter").append(option(String(i), l + " · " + (i + 1))),
);
for (const v of VOWELS)
  select("vowel").append(
    option(
      v.mark,
      (v.mark ? "◌" + v.mark + " · " : "") + v.name + " · " + phaseDeg(v.phase),
    ),
  );
for (const t of TIMING)
  select("timing").append(
    option(t.mark, (t.mark ? "◌" + t.mark + " · " : "") + t.name),
  );
function token() {
  return (
    LETTERS[Number(select("letter").value)]! +
    select("vowel").value +
    (input("dagesh").checked ? DAGESH : "") +
    select("timing").value
  );
}
function composer() {
  const i = Number(select("letter").value);
  input("addressValue").value = String(Math.round(addresses[i]! * 100));
  text("addressOutput", pct(addresses[i]!));
  text("tokenPreview", token());
}
function stop() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  text("play", "Play");
}
function stale() {
  resetPacket();
  stop();
  result = null;
  el<HTMLButtonElement>("download").disabled = true;
  el<HTMLButtonElement>("play").disabled = true;
  el<HTMLButtonElement>("previous").disabled = true;
  el<HTMLButtonElement>("next").disabled = true;
  input("step").disabled = true;
  el("trace").replaceChildren();
  for (const id of [
    "activeLetter",
    "coupling",
    "phase",
    "pair",
    "powerA",
    "powerB",
    "out",
    "loss",
    "stored",
    "balance",
    "loopShort",
    "loopLong",
    "stepTag",
  ])
    text(id, "—");
  for (const id of ["barA", "barB"]) el(id).style.width = "0%";
  for (const id of ["shortPath", "longPath", "tapA", "tapB"])
    el(id).style.opacity = ".2";
  text("status", "Settings changed. Run simulation to compute a new trace.");
}
select("letter").addEventListener("change", composer);
select("vowel").addEventListener("change", composer);
select("timing").addEventListener("change", composer);
input("dagesh").addEventListener("change", composer);
input("addressValue").addEventListener("input", () => {
  addresses[Number(select("letter").value)] =
    Number(input("addressValue").value) / 100;
  composer();
  stale();
});
el("insert").addEventListener("click", () => {
  if (program.value.length > 1016) {
    text("status", "Program is too long.");
    return;
  }
  program.value += (program.value.trim() ? " " : "") + token();
  stale();
  program.focus();
});
for (const id of [
  "shortDelay",
  "longDelay",
  "shortLoss",
  "longLoss",
  "defaultTap",
  "phaseBiasDegrees",
])
  input(id).addEventListener("input", stale);
program.addEventListener("input", stale);
function setOptions(o: ReturnType<typeof defaultOptions>) {
  addresses = [...o.addresses];
  for (const id of ["shortDelay", "longDelay"] as const)
    input(id).value = String(o[id]);
  for (const id of ["shortLoss", "longLoss", "defaultTap"] as const)
    input(id).value = String(o[id] * 100);
  input("phaseBiasDegrees").value = String(o.phaseBiasDegrees);
  composer();
}
function preset(name: string) {
  const o = defaultOptions();
  if (name === "zero" || name === "pi") {
    Object.assign(o, {
      shortDelay: 1,
      longDelay: 1,
      shortLoss: 0,
      longLoss: 0,
      defaultTap: 0,
    });
    program.value = name === "zero" ? "אּ֑ בּ֖" : "אּ֑ בֶּ֖";
  } else if (name === "delay") {
    Object.assign(o, {
      shortDelay: 1,
      longDelay: 2,
      shortLoss: 0,
      longLoss: 0,
      defaultTap: 0,
    });
    program.value = "אּ֑ בּ֖ גּ֖";
  } else program.value = "אּ֑ בּ גֶּ דּ הִּ וּ זֶּ חּ טּ֖";
  setOptions(o);
  run();
}
function render() {
  if (!result) return;
  const s = result.steps[cursor]!;
  const stored = s.storedShort + s.storedLong;
  text("stepTag", "Bin " + s.tick + " / " + (result.steps.length - 1));
  input("step").value = String(cursor);
  text("activeLetter", s.command.token);
  text("coupling", pct(s.command.coupling));
  text("phase", phaseDeg(s.effectivePhase));
  text("pair", s.pair ?? "—");
  text("powerA", pct(s.outputShort));
  text("powerB", pct(s.outputLong));
  el("barA").style.width = pct(s.outputShort);
  el("barB").style.width = pct(s.outputLong);
  text("out", pct(s.cumulativeOutput));
  text("loss", pct(s.cumulativeLoss));
  text("stored", pct(stored));
  text("balance", pct(s.balance));
  text("loopShort", pct(s.storedShort) + " stored");
  text("loopLong", pct(s.storedLong) + " stored");
  for (const [id, val] of [
    ["shortPath", s.storedShort],
    ["longPath", s.storedLong],
    ["tapA", s.outputShort],
    ["tapB", s.outputLong],
  ] as const)
    el(id).style.opacity = String(
      0.18 + 0.82 * Math.sqrt(Math.max(0, Math.min(1, val))),
    );
  el<HTMLButtonElement>("previous").disabled = cursor === 0;
  el<HTMLButtonElement>("next").disabled = cursor === result.steps.length - 1;
  for (const [i, row] of Array.from(el("trace").children).entries()) {
    row.classList.toggle("current", i === cursor);
    if (i === cursor) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
  }
}
function readOptions() {
  const v = (id: string) =>
    input(id).value.trim() === "" ? NaN : Number(input(id).value);
  return {
    shortDelay: v("shortDelay"),
    longDelay: v("longDelay"),
    shortLoss: v("shortLoss") / 100,
    longLoss: v("longLoss") / 100,
    defaultTap: v("defaultTap") / 100,
    phaseBiasDegrees: v("phaseBiasDegrees"),
    addresses: [...addresses],
  };
}
function run() {
  stale();
  try {
    result = simulate(program.value, readOptions());
    cursor = result.steps.length - 1;
    input("step").max = String(cursor);
    input("step").disabled = false;
    el<HTMLButtonElement>("download").disabled = false;
    el<HTMLButtonElement>("play").disabled = false;
    for (const s of result.steps) {
      const row = document.createElement("tr");
      const cells = [
        String(s.tick),
        s.command.token,
        s.pair ?? "—",
        pct(s.command.coupling),
        phaseDeg(s.effectivePhase),
        pct(s.outputShort),
        pct(s.outputLong),
        pct(s.storedShort + s.storedLong),
      ];
      cells.forEach((x, i) => {
        const c = document.createElement("td");
        c.textContent = x;
        if (i === 1 || i === 2) {
          c.dir = "rtl";
          c.lang = "he";
        }
        row.append(c);
      });
      el("trace").append(row);
    }
    const error = Math.max(...result.steps.map((s) => Math.abs(s.balance - 1)));
    text(
      "status",
      result.steps.length +
        " bins simulated. Energy residual " +
        error.toExponential(2) +
        ".",
    );
    render();
  } catch (e) {
    text("status", e instanceof Error ? e.message : String(e));
  }
}
el("run").addEventListener("click", run);
document
  .querySelectorAll<HTMLButtonElement>("button[data-preset]")
  .forEach((b) => b.addEventListener("click", () => preset(b.dataset.preset!)));
el("next").addEventListener("click", () => {
  stop();
  if (result && cursor < result.steps.length - 1) {
    cursor++;
    render();
  }
});
el("previous").addEventListener("click", () => {
  stop();
  if (cursor > 0) {
    cursor--;
    render();
  }
});
input("step").addEventListener("input", () => {
  stop();
  cursor = Number(input("step").value);
  render();
});
el("play").addEventListener("click", () => {
  if (timer !== null) {
    stop();
    return;
  }
  if (!result) return;
  cursor = 0;
  render();
  text("play", "Pause");
  timer = window.setInterval(() => {
    if (!result || cursor >= result.steps.length - 1) {
      stop();
      return;
    }
    cursor++;
    render();
  }, 700);
});
el("download").addEventListener("click", () => {
  if (!result) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "ivrit-torus-run.json";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
// A scan experiment is independent of the editor and its verified packet.
// Only an explicit load transfers the best tested classical simulation setup.
let scanPreview: ReturnType<typeof scanPhase> | null = null;
function resetScan(message: string) {
  scanPreview = null;
  el<HTMLButtonElement>("loadScan").disabled = true;
  el("scanDetails").hidden = true;
  el("scanCandidates").replaceChildren();
  text("scanBestSource", "");
  text("scanResult", message);
}
function readScanSettings() {
  const v = input("scanBias").value.trim();
  return {
    bias: v === "" ? NaN : Number(v),
    port: select("scanPort").value as "A" | "B",
  };
}
el("scan").addEventListener("click", () => {
  resetScan("Preparing classical phase comparison…");
  try {
    const { bias, port } = readScanSettings();
    const scan = scanPhase(bias, port);
    scanPreview = scan;
    text(
      "scanResult",
      scan.candidates.length +
        " distinct simulated settings tested at " +
        String(scan.options.phaseBiasDegrees) +
        "° drift. Best tested: " +
        scan.best.vowel +
        ", " +
        pct(scan.best.power) +
        " simulated power at Port " +
        scan.port +
        ". Editor and current evidence unchanged.",
    );
    text("scanBestSource", scan.best.source);
    const rows = document.createDocumentFragment();
    for (const c of scan.candidates) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = c.vowel + (c === scan.best ? " · Best tested" : "");
      const phase = document.createElement("span");
      phase.textContent = phaseDeg(c.phase);
      const power = document.createElement("span");
      power.textContent = pct(c.power);
      li.append(name, phase, power);
      rows.append(li);
    }
    el("scanCandidates").replaceChildren(rows);
    el("scanDetails").hidden = false;
    el<HTMLButtonElement>("loadScan").disabled = false;
  } catch (e) {
    resetScan(e instanceof Error ? e.message : String(e));
  }
});
el("loadScan").addEventListener("click", () => {
  if (!scanPreview) return;
  const { bias, port } = readScanSettings();
  if (
    bias !== scanPreview.options.phaseBiasDegrees ||
    port !== scanPreview.port
  ) {
    resetScan("Scan settings changed; run a new scan.");
    return;
  }
  setOptions(scanPreview.options);
  program.value = scanPreview.best.source;
  stale();
  resetScan(
    "Best tested source and settings loaded as a draft. Run simulation when ready.",
  );
  program.focus();
});
for (const id of ["scanBias", "scanPort"])
  for (const event of ["input", "change"])
    el(id).addEventListener(event, () =>
      resetScan("Scan settings changed; run a new scan."),
    );
preset("zero");

const clearHandoff = () => {
  el("handoffPanel").hidden = true;
  text("handoffSource", "");
  if (location.hash.startsWith("#torus-profile="))
    history.replaceState(null, "", location.pathname + location.search);
};
function showHandoff() {
  clearHandoffPanelOnly();
  const handoff = inspectTorusSourceHash(location.hash);
  if (handoff.kind === "none") return;
  el("handoffPanel").hidden = false;
  if (handoff.kind === "error") {
    text("handoffStatus", "Source rejected: " + handoff.message);
    el<HTMLButtonElement>("loadHandoff").disabled = true;
    return;
  }
  text(
    "handoffStatus",
    handoff.count + " optical-profile letters ready for review.",
  );
  text("handoffSource", handoff.source);
  el<HTMLButtonElement>("loadHandoff").disabled = false;
}
function clearHandoffPanelOnly() {
  el("handoffPanel").hidden = true;
  text("handoffSource", "");
  text("handoffStatus", "");
  el<HTMLButtonElement>("loadHandoff").disabled = true;
}
el("loadHandoff").addEventListener("click", () => {
  const handoff = inspectTorusSourceHash(location.hash);
  if (handoff.kind !== "ready") {
    showHandoff();
    return;
  }
  program.value = handoff.source;
  stale();
  clearHandoff();
  text(
    "status",
    "Incoming source loaded. Review and run simulation when ready.",
  );
  program.focus();
});
el("dismissHandoff").addEventListener("click", clearHandoff);
window.addEventListener("hashchange", showHandoff);
showHandoff();

function makeKey(
  container: string,
  key: string,
  label: string,
  description: string,
  hebrew = false,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.title = description;
  button.setAttribute("aria-label", description);
  button.dataset.key = key;
  if (hebrew) {
    button.lang = "he";
    button.dir = "rtl";
  }
  button.addEventListener("click", (event) => {
    const edit = editTorusKeyboard(
      program.value,
      program.selectionStart,
      program.selectionEnd,
      key,
    );
    if (edit.message) {
      text("keyboardStatus", edit.message);
      return;
    }
    if (edit.value !== program.value) {
      program.value = edit.value;
      stale();
    }
    program.setSelectionRange(edit.caret, edit.caret);
    if (event.detail > 0) {
      program.focus({ preventScroll: true });
      program.setSelectionRange(edit.caret, edit.caret);
    }
    text(
      "keyboardStatus",
      description + " applied. Review the sequence before running.",
    );
  });
  el(container).append(button);
}
for (const [i, letter] of TORUS_KEY_LETTERS.entries())
  makeKey(
    "keyboardLetters",
    letter,
    letter,
    "Hebrew letter " + letter + (i >= 22 ? " (final form)" : ""),
    true,
  );
for (const vowel of VOWELS)
  if (vowel.mark)
    makeKey(
      "keyboardVowels",
      vowel.mark,
      "◌" + vowel.mark,
      vowel.name + " · phase " + phaseDeg(vowel.phase),
      true,
    );
makeKey(
  "keyboardOrthography",
  DAGESH,
  "בּ Dagesh · 50/50",
  "Dagesh · balanced 50/50 coupling",
);
makeKey(
  "keyboardOrthography",
  "ש" + SHIN_DOT,
  "שׁ Shin",
  "Insert pointed Shin",
  true,
);
makeKey(
  "keyboardOrthography",
  "ש" + SIN_DOT,
  "שׂ Sin",
  "Insert pointed Sin",
  true,
);
makeKey(
  "keyboardOrthography",
  SHIN_DOT,
  "◌ׁ Add Shin dot",
  "Add Shin dot to existing ש",
  true,
);
makeKey(
  "keyboardOrthography",
  SIN_DOT,
  "◌ׂ Add Sin dot",
  "Add Sin dot to existing ש",
  true,
);
for (const timing of TIMING)
  if (timing.mark)
    makeKey(
      "keyboardTiming",
      timing.mark,
      "◌" + timing.mark + " " + timing.name,
      timing.name,
    );
for (const [key, label] of [
  ["space", "Space"],
  ["backspace", "Backspace"],
  ["remove-mark", "Remove mark"],
  ["clear", "Clear sequence"],
] as const)
  makeKey("keyboardEdit", key, label, label);

function resetPacket() {
  packetEpoch++;
  comparisonEpoch++;
  packet = null;
  input("compareBinary").disabled = true;
  input("compareBinary").value = "";
  text("binaryComparisonStatus", "");
  text(
    "packetStatus",
    "Compile the current program or inspect an exported packet.",
  );
  text("packetHex", "—");
  text("packetDigest", "—");
  text("packetSource", "—");
  el<HTMLDetailsElement>("packetConfiguration").open = false;
  el("packetConfiguration").hidden = true;
  el("packetParameters").replaceChildren();
  el("packetAddresses").replaceChildren();
  for (const id of ["replayPacket", "downloadPacket", "downloadBinary"])
    el<HTMLButtonElement>(id).disabled = true;
}
function showPacket(value: ControllerPacket, label: string) {
  packet = value;
  input("compareBinary").disabled = false;
  text(
    "packetStatus",
    label +
      ": " +
      value.instructionCount +
      " instructions, " +
      value.hex.length / 2 +
      " binary bytes. Source and configuration bound to SHA-256.",
  );
  text("packetHex", value.hex.match(/.{4}/g)!.join(" "));
  text("packetDigest", value.sha256);
  text("packetSource", value.source);
  const snapshot = controllerConfigurationSnapshot(value);
  const parameters = document.createDocumentFragment();
  for (const row of snapshot.parameters) {
    const term = document.createElement("dt");
    term.textContent = row.label;
    const cell = document.createElement("dd");
    cell.dataset.parameter = row.key;
    cell.textContent = row.value;
    parameters.append(term, cell);
  }
  el("packetParameters").replaceChildren(parameters);
  const addresses = document.createDocumentFragment();
  for (const row of snapshot.addresses) {
    const tr = document.createElement("tr");
    const index = document.createElement("th");
    index.scope = "row";
    index.textContent = String(row.address);
    const letter = document.createElement("td");
    letter.lang = "he";
    letter.dir = "rtl";
    letter.textContent = row.letter;
    const coupling = document.createElement("td");
    coupling.className = "packet-mono";
    coupling.dataset.address = String(row.address);
    coupling.textContent = row.value;
    tr.append(index, letter, coupling);
    addresses.append(tr);
  }
  el("packetAddresses").replaceChildren(addresses);
  el("packetConfiguration").hidden = false;
  for (const id of ["replayPacket", "downloadPacket", "downloadBinary"])
    el<HTMLButtonElement>(id).disabled = false;
}
function fileDownload(content: Blob, name: string) {
  const url = URL.createObjectURL(content);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
el("compilePacket").addEventListener("click", async () => {
  resetPacket();
  const epoch = packetEpoch;
  text("packetStatus", "Compiling and checking numeric controls…");
  try {
    const result = await compileController(program.value, readOptions());
    if (epoch === packetEpoch) showPacket(result, "Compiled");
  } catch (e) {
    if (epoch === packetEpoch)
      text("packetStatus", e instanceof Error ? e.message : String(e));
  }
});
input("importPacket").addEventListener("change", async () => {
  const f = input("importPacket").files?.[0];
  input("importPacket").value = "";
  if (!f) return;
  resetPacket();
  const epoch = packetEpoch;
  text("packetStatus", "Verifying imported packet…");
  try {
    if (f.size > 64000)
      throw Error("Controller packet exceeds the 64 KB limit.");
    const result = await verifyControllerPacket(JSON.parse(await f.text()));
    if (epoch === packetEpoch)
      showPacket(result, "Verified import; editor unchanged");
  } catch (e) {
    if (epoch === packetEpoch)
      text("packetStatus", e instanceof Error ? e.message : String(e));
  }
});
el("replayPacket").addEventListener("click", async () => {
  if (!packet) return;
  const epoch = packetEpoch,
    value = packet;
  try {
    const result = await replayControllerPacket(value);
    if (epoch === packetEpoch)
      text(
        "packetStatus",
        "Exact classical replay matched " +
          result.instructionCount +
          " bins. Final detected power: Port A " +
          pct(result.finalBinary.outputShort) +
          ", Port B " +
          pct(result.finalBinary.outputLong) +
          ". No hardware operated.",
      );
  } catch (e) {
    if (epoch === packetEpoch)
      text("packetStatus", e instanceof Error ? e.message : String(e));
  }
});
el("downloadPacket").addEventListener("click", () => {
  if (packet)
    fileDownload(
      new Blob([JSON.stringify(packet, null, 2)], { type: "application/json" }),
      "ivrit-torus-controller.json",
    );
});
el("downloadBinary").addEventListener("click", async () => {
  if (!packet) return;
  const epoch = packetEpoch,
    value = packet;
  try {
    const bytes = await controllerPayloadBytes(value);
    if (epoch === packetEpoch)
      fileDownload(
        new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }),
        "ivrit-torus-controller.bin",
      );
  } catch (e) {
    if (epoch === packetEpoch)
      text("packetStatus", e instanceof Error ? e.message : String(e));
  }
});

input("compareBinary").addEventListener("change", async () => {
  const file = input("compareBinary").files?.[0];
  input("compareBinary").value = "";
  if (!file || !packet) return;
  const epoch = packetEpoch;
  const comparison = ++comparisonEpoch;
  const value = packet;
  const current = () => epoch === packetEpoch && comparison === comparisonEpoch;
  text("binaryComparisonStatus", "Comparing companion binary…");
  try {
    if (!file.size || file.size > 256 || file.size % 2)
      throw Error("Raw binary must contain 1–128 aligned 16-bit instructions.");
    const result = await compareControllerPayload(
      value,
      new Uint8Array(await file.arrayBuffer()),
    );
    if (current())
      text(
        "binaryComparisonStatus",
        "Exact byte match: " +
          result.byteCount +
          " bytes agree with verified JSON. No simulation or hardware operated.",
      );
  } catch (e) {
    if (current())
      text(
        "binaryComparisonStatus",
        e instanceof Error ? e.message : String(e),
      );
  }
});
