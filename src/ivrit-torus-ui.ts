import {
  defaultOptions,
  LETTERS,
  VOWELS,
  TIMING,
  DAGESH,
  simulate,
  scanPhase,
} from "./ivrit-torus";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const text = (id: string, value: string) => {
  el(id).textContent = value;
};
const program = el<HTMLTextAreaElement>("program");
let addresses = defaultOptions().addresses;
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
function run() {
  stale();
  try {
    const v = (id: string) =>
      input(id).value.trim() === "" ? NaN : Number(input(id).value);
    result = simulate(program.value, {
      shortDelay: v("shortDelay"),
      longDelay: v("longDelay"),
      shortLoss: v("shortLoss") / 100,
      longLoss: v("longLoss") / 100,
      defaultTap: v("defaultTap") / 100,
      phaseBiasDegrees: v("phaseBiasDegrees"),
      addresses,
    });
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
el("scan").addEventListener("click", () => {
  try {
    const v = input("scanBias").value.trim();
    const scan = scanPhase(
      v === "" ? NaN : Number(v),
      select("scanPort").value as "A" | "B",
    );
    setOptions(scan.options);
    program.value = scan.best.source;
    run();
    text(
      "scanResult",
      scan.candidates.length +
        " distinct settings tested; " +
        scan.best.vowel +
        " selected, " +
        pct(scan.best.power) +
        " measured at Port " +
        scan.port +
        ". " +
        scan.candidates.map((c) => c.vowel + " " + pct(c.power)).join(" · "),
    );
  } catch (e) {
    text("scanResult", e instanceof Error ? e.message : String(e));
  }
});
for (const id of ["scanBias", "scanPort"])
  el(id).addEventListener("input", () =>
    text("scanResult", "Scan settings changed; run a new scan."),
  );
preset("zero");
