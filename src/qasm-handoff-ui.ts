import {
  parseHandoffRecord,
  readHandoffQuery,
  MAX_HANDOFF_FILE_BYTES,
  type Handoff,
} from "./qasm-handoff.js";
import { compileLocalSimulationSource } from "./qasm-evidence.js";

export function wireQasmHandoff() {
  const details = document.querySelector<HTMLDetailsElement>("#ivritcode");
  const status = document.querySelector<HTMLElement>("#qasm-handoff-status");
  const table = document.querySelector<HTMLElement>("#qasm-handoff-summary");
  const file = document.querySelector<HTMLInputElement>("#qasm-handoff-file");
  const load = document.querySelector<HTMLButtonElement>("#qasm-handoff-load");
  const clear = document.querySelector<HTMLButtonElement>(
    "#qasm-handoff-clear",
  );
  const source = document.querySelector<HTMLInputElement>("#qasm-source");
  if (!details || !status || !table || !file || !load || !clear || !source)
    return;
  let artifact: Handoff | null = null;
  let generation = 0;

  function reset(message: string) {
    artifact = null;
    status!.textContent = message;
    table!.replaceChildren();
    load!.disabled = true;
  }

  function display(value: Handoff) {
    artifact = value;
    details!.open = true;
    const { record } = value;
    table!.replaceChildren();
    const summary = [
      ["Source", record.source],
      ["Seed", String(record.seed)],
      ["Trace hash", record.traceHash],
      [
        "Recorded trace events",
        value.kind === "passport"
          ? String(value.record.trace.length)
          : "Not supplied",
      ],
    ];
    for (const [label, text] of summary) {
      const dt = document.createElement("dt");
      dt.textContent = label!;
      const dd = document.createElement("dd");
      dd.textContent = text!;
      if (label === "Source") {
        dd.lang = "he";
        dd.dir = "rtl";
      }
      table!.append(dt, dd);
    }
    status!.textContent =
      value.kind === "passport"
        ? "Run Passport core format and recorded hashes passed. This is not an independent symbolic-machine replay."
        : "Legacy exchange format passed. A complete trace and its integrity are not supplied.";
    try {
      // A single-line HTML input strips CR/LF on assignment. Never offer a
      // load action that silently changes the artifact source.
      if (/[\r\n]/u.test(record.source))
        throw new Error(
          "Multiline source cannot be loaded into the single-line QASM editor.",
        );
      compileLocalSimulationSource(record.source, "3.0");
      load!.disabled = false;
    } catch (error) {
      load!.disabled = true;
      status!.textContent +=
        " This source is not accepted by the current QASM projection profile. " +
        (error instanceof Error ? error.message : String(error));
    }
  }

  load.addEventListener("click", () => {
    if (!artifact) return;
    source.value = artifact.record.source;
    source.dispatchEvent(new Event("input", { bubbles: true }));
    status.textContent =
      "Artifact source loaded; choose Compile or Run explicitly. No QASM execution has occurred.";
    source.focus();
  });
  clear.addEventListener("click", () => {
    ++generation;
    reset("No artifact selected.");
    file.value = "";
    const url = new URL(location.href);
    url.searchParams.delete("passport");
    url.searchParams.delete("exchange");
    history.replaceState(null, "", url);
  });
  file.addEventListener("change", async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    const token = ++generation;
    reset("Reading local artifact...");
    try {
      if (selected.size > MAX_HANDOFF_FILE_BYTES)
        throw new Error("Artifact exceeds 1 MiB");
      const value = parseHandoffRecord(await selected.text());
      if (token === generation) display(value);
    } catch (error) {
      if (token === generation)
        reset(
          `Artifact rejected: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
  });
  try {
    const incoming = readHandoffQuery(location.search);
    if (incoming) display(incoming);
  } catch (error) {
    details.open = true;
    reset(
      `Artifact rejected: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (location.hash === "#ivritcode") {
    details.open = true;
    details.scrollIntoView({ block: "start" });
  }
}
