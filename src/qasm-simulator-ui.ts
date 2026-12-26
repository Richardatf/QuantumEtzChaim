import {
  simulateProjection,
  projectionVersion,
  parseSamplingSettings,
} from "./qasm-simulator.js";
import { circuitPage } from "./qasm-circuit-pages.js";
import {
  createSimulationEvidence,
  compareProvidedMeasurements,
  sha256Text,
  replaySavedSimulationEvidence,
} from "./qasm-evidence.js";

type Snapshot = {
  source: string;
  qasm: string;
  result: ReturnType<typeof simulateProjection>;
};
let currentRun: Snapshot | null = null;
let measurementSequence = 0;

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const jsonDownload = (name: string, value: unknown) =>
  download(name, JSON.stringify(value, null, 2) + "\n", "application/json");

export function downloadCompiledQasm(qasm: string) {
  if (qasm.startsWith("OPENQASM 3.0;") || qasm.startsWith("OPENQASM 3.1;"))
    download("qec-projection.qasm", qasm, "text/plain;charset=utf-8");
}

function evidenceStatus(message: string) {
  const status = document.querySelector<HTMLElement>("#qasm-evidence-status");
  if (status) status.textContent = message;
}

document
  .querySelector("#qasm-export-evidence")
  ?.addEventListener("click", async () => {
    const snap = currentRun;
    if (!snap) return;
    try {
      const record = await createSimulationEvidence(
        snap.source,
        snap.qasm,
        snap.result,
      );
      if (currentRun !== snap) return;
      jsonDownload("qec-simulation-evidence.json", record);
      evidenceStatus(
        "Downloaded local simulation evidence with exact QASM SHA-256. No hardware claim.",
      );
    } catch (error) {
      if (currentRun === snap)
        evidenceStatus(error instanceof Error ? error.message : String(error));
    }
  });

document
  .querySelector("#qasm-measurement-template")
  ?.addEventListener("click", async () => {
    const snap = currentRun;
    if (!snap) return;
    try {
      const qasmSha256 = await sha256Text(snap.qasm);
      if (currentRun !== snap) return;
      jsonDownload("qec-supplied-measurements-template.json", {
        schema: "qec-supplied-measurements-0.1",
        qasmSha256,
        backend: "",
        jobId: "",
        shots: 0,
        counts: {},
      });
      evidenceStatus(
        "Template downloaded. Fill in actual provider measurements, preserving the QASM hash.",
      );
    } catch (error) {
      if (currentRun === snap)
        evidenceStatus(error instanceof Error ? error.message : String(error));
    }
  });

document
  .querySelector<HTMLInputElement>("#qasm-import-measurements")
  ?.addEventListener("change", async (event) => {
    const control = event.currentTarget as HTMLInputElement;
    const file = control.files?.[0];
    control.value = "";
    const snap = currentRun;
    const output = document.querySelector<HTMLElement>(
      "#qasm-measurement-comparison",
    );
    if (!file || !snap || !output) return;
    const sequence = ++measurementSequence;
    output.replaceChildren();
    evidenceStatus("Checking supplied measurements…");
    try {
      if (file.size > 65536) throw new Error("Measurement file exceeds 64 KiB");
      const record = JSON.parse(await file.text()) as unknown;
      const comparison = await compareProvidedMeasurements(
        snap.qasm,
        snap.result,
        record,
      );
      if (currentRun !== snap || sequence !== measurementSequence) return;
      const summary = document.createElement("p");
      summary.textContent = `User-supplied, unverified measurements · ${comparison.backend} · job ${comparison.jobId} · ${comparison.shots} shots · total variation distance ${comparison.totalVariationDistance.toFixed(4)} (0 = identical distribution).`;
      output.append(summary);
      const table = document.createElement("table");
      const header = table.createTHead().insertRow();
      for (const label of ["Outcome", "Ideal", "Supplied", "Count"]) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = label;
        header.append(cell);
      }
      const body = table.createTBody();
      for (const row of comparison.rows) {
        const tr = body.insertRow();
        for (const value of [
          row.bitstring,
          `${(row.idealProbability * 100).toFixed(3)}%`,
          `${(row.observedProbability * 100).toFixed(3)}%`,
          String(row.count),
        ])
          tr.insertCell().textContent = value;
      }
      output.append(table);
      evidenceStatus(
        "Comparison complete. The supplied record is not independently verified hardware evidence.",
      );
    } catch (error) {
      if (currentRun === snap && sequence === measurementSequence)
        evidenceStatus(
          `Measurements rejected: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
  });

export function clearSimulation() {
  currentRun = null;
  measurementSequence++;
  evidenceStatus("");
  document.querySelector("#qasm-measurement-comparison")?.replaceChildren();
  document.querySelector("#qasm-circuit")?.replaceChildren();
  document.querySelector("#qasm-circuit-pages")?.replaceChildren();
  const panel = document.querySelector<HTMLElement>("#qasm-simulation");
  if (panel) panel.hidden = true;
  const status = document.querySelector<HTMLElement>("#qasm-sim-status");
  if (status)
    status.textContent =
      "Run the compiled circuit to inspect its ideal measurement outcomes.";
}

export function renderSimulation(
  source: string,
  qasm: string,
  shotsText = "1024",
  seedText = "17",
) {
  const panel = document.querySelector<HTMLElement>("#qasm-simulation");
  const status = document.querySelector<HTMLElement>("#qasm-sim-status");
  const histogram = document.querySelector<HTMLElement>("#qasm-histogram");
  const circuit = document.querySelector<HTMLElement>("#qasm-circuit");
  if (!panel || !status || !histogram || !circuit) return;
  panel.hidden = true;
  try {
    const { shots, seed } = parseSamplingSettings(shotsText, seedText);
    const result = simulateProjection(qasm, shots, seed);
    const version = projectionVersion(qasm);
    const label = document.querySelector<HTMLElement>("#qasm-sim-profile");
    if (label)
      label.textContent =
        version === "3.0"
          ? "Ideal classical simulator / profile 0.1 (frozen)"
          : "Ideal classical simulator / profile 0.2 (experimental 3.1)";
    histogram.replaceChildren();
    for (const outcome of result.outcomes) {
      const row = document.createElement("tr");
      const basis = document.createElement("th");
      basis.scope = "row";
      basis.textContent = outcome.bitstring;
      const chance = document.createElement("td");
      chance.textContent = `${(outcome.probability * 100).toFixed(3)}%`;
      const chart = document.createElement("td");
      const bar = document.createElement("progress");
      bar.max = 1;
      bar.value = outcome.probability;
      bar.setAttribute("aria-label", `Probability of ${outcome.bitstring}`);
      chart.append(bar);
      const count = document.createElement("td");
      count.textContent = String(outcome.count);
      row.append(basis, chance, chart, count);
      histogram.append(row);
    }
    renderCircuitPages(circuit, result);
    status.textContent = `Local ideal simulation complete · ${result.qubitCount} qubits · ${result.gates.length} gates · ${result.shots} seeded classical samples (seed ${result.seed}). Not quantum-hardware execution.`;
    currentRun = { source, qasm, result };
    panel.hidden = false;
  } catch (error) {
    status.textContent = `Simulation rejected: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function renderCircuitPages(
  circuit: HTMLElement,
  result: ReturnType<typeof simulateProjection>,
) {
  const controls = document.querySelector<HTMLElement>("#qasm-circuit-pages");
  if (!controls) return;
  circuit.replaceChildren();
  controls.replaceChildren();
  const table = document.createElement("table");
  const caption = table.createCaption();
  const head = table.createTHead().insertRow();
  for (const label of [
    "Step",
    "Gate",
    ...Array.from({ length: result.qubitCount }, (_, i) => `q[${i}]`),
  ]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    head.append(th);
  }
  const body = table.createTBody();
  circuit.append(table);
  const pageSelect = document.createElement("select");
  pageSelect.id = "qasm-circuit-page";
  pageSelect.setAttribute("aria-controls", "qasm-circuit");
  const label = document.createElement("label");
  label.htmlFor = pageSelect.id;
  label.textContent = "Circuit steps";
  const status = document.createElement("output");
  status.setAttribute("aria-live", "polite");
  const first = circuitPage(result.gates, 0);
  for (let page = 0; page < first.pageCount; page++) {
    const window = circuitPage(result.gates, page);
    const option = document.createElement("option");
    option.value = String(page);
    option.textContent = `${window.start + 1}–${window.end}`;
    pageSelect.append(option);
  }
  function showPage(page: number) {
    const window = circuitPage(result.gates, page);
    caption.textContent = `Circuit steps ${window.start + 1}–${window.end} of ${window.total} (left operands control; final operand targets, except SWAP)`;
    status.textContent = `Page ${page + 1} of ${window.pageCount}`;
    body.replaceChildren();
    window.gates.forEach(({ operation, operands }, index) => {
      const row = body.insertRow();
      const step = document.createElement("th");
      step.scope = "row";
      step.textContent = String(window.start + index + 1);
      row.append(step);
      row.insertCell().textContent = operation;
      for (let j = 0; j < result.qubitCount; j++) {
        const cell = row.insertCell();
        const operand = operands.indexOf(j);
        cell.textContent =
          operand === -1
            ? "—"
            : operation === "swap"
              ? "Swap"
              : operand === operands.length - 1
                ? "Target"
                : "Control";
        if (operand !== -1) cell.classList.add("qasm-gate-cell");
      }
    });
  }
  pageSelect.addEventListener("change", () =>
    showPage(Number(pageSelect.value)),
  );
  if (first.pageCount > 1) controls.append(label, pageSelect, status);
  showPage(0);
}

// A separate, explicit local replay: not the active compile/run or hardware
// comparison. Sequence token prevents a slower previous file from winning.
let replaySequence = 0;
const replayFile =
  document.querySelector<HTMLInputElement>("#qasm-replay-file");
const replayStatus = document.querySelector<HTMLElement>("#qasm-replay-status");
const replayResult = document.querySelector<HTMLElement>("#qasm-replay-result");
document.querySelector("#qasm-replay-clear")?.addEventListener("click", () => {
  replaySequence++;
  if (replayFile) replayFile.value = "";
  replayResult?.replaceChildren();
  if (replayStatus) replayStatus.textContent = "No saved simulation selected.";
});
replayFile?.addEventListener("change", async () => {
  const file = replayFile.files?.[0];
  replayFile.value = "";
  if (!file || !replayStatus || !replayResult) return;
  const sequence = ++replaySequence;
  replayResult.replaceChildren();
  replayStatus.textContent = "Replaying saved local simulation…";
  try {
    if (file.size > 512 * 1024)
      throw new Error("Evidence file exceeds 512 KiB");
    const record = await replaySavedSimulationEvidence(
      JSON.parse(await file.text()),
    );
    if (sequence !== replaySequence) return;
    const summary = document.createElement("p");
    summary.textContent = `${record.profile} · ${record.simulation.qubitCount} qubits · ${record.simulation.gates.length} gates · ${record.simulation.shots} seeded samples · seed ${record.simulation.seed}`;
    const hash = document.createElement("p");
    hash.style.overflowWrap = "anywhere";
    hash.textContent = `QASM SHA-256: ${record.qasmSha256}`;
    const source = document.createElement("p");
    source.textContent = "Recorded source: ";
    const hebrew = document.createElement("bdi");
    hebrew.lang = "he";
    hebrew.dir = "rtl";
    hebrew.style.overflowWrap = "anywhere";
    hebrew.textContent = record.source;
    source.append(hebrew);
    const table = document.createElement("table");
    const caption = table.createCaption();
    caption.textContent = "Independently replayed outcomes (all basis states)";
    const head = table.createTHead().insertRow();
    for (const label of ["Outcome", "Ideal probability", "Seeded count"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      head.append(th);
    }
    const body = table.createTBody();
    for (const outcome of record.simulation.outcomes) {
      const row = body.insertRow();
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = outcome.bitstring;
      row.append(th);
      row.insertCell().textContent = `${(outcome.probability * 100).toFixed(3)}%`;
      row.insertCell().textContent = String(outcome.count);
    }
    replayResult.append(summary, source, hash, table);
    replayStatus.textContent =
      "Replay matched the saved local simulation. Not proof of hardware execution, origin, or authentication.";
  } catch (error) {
    if (sequence !== replaySequence) return;
    replayStatus.textContent = `Evidence rejected: ${error instanceof Error ? error.message : String(error)}`;
  }
});
