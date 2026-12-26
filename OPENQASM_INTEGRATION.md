# QEC × OpenQASM integration

**Purpose:** reproducible interoperability review  
**Project:** Quantum Etz Chaim (QEC)  
**Repository:** https://github.com/Richardatf/QuantumEtzChaim  
**OpenQASM status checked:** 2026-09-16

Quantum Etz Chaim is an independent experimental computing architecture. It is not affiliated with, endorsed by, or part of the OpenQASM or Qiskit projects.

This document is the shortest path for an OpenQASM maintainer, compiler engineer, or quantum-tooling developer to inspect the QEC interoperability boundary without needing to understand the broader QEC architecture first.

## What QEC currently does

QEC accepts IvritCode source, normalizes its Hebrew executable alphabet, and deterministically projects each executable instruction into an OpenQASM 3 circuit operation.

Two versioned projection profiles are committed:

- `ivritcode-openqasm-0.1` — frozen normative QEC projection emitting `OPENQASM 3.0;`
- `ivritcode-openqasm-0.2` — experimental semantic-hold companion emitting `OPENQASM 3.1;`

Profile 0.2 intentionally keeps the same 22 letter-to-operation mappings and operand behavior as profile 0.1 so version/toolchain behavior can be reviewed separately from a semantic redesign.

The OpenQASM projection remains **emit-only inside the symbolic QEC runtime**. The independent, optional browser laboratory evaluates the emitted 3.0 and experimental 3.1 profiles using an ideal classical statevector simulator. It does not change Run Passports, the machine trace, or the frozen compiler contract. QEC does not claim that its symbolic runtime is quantum hardware, that parser acceptance proves hardware compatibility, or that OpenQASM/Qiskit endorses the project.

## Minimal example

IvritCode source:

```text
אור
```

Frozen profile 0.1 emits:

```qasm
OPENQASM 3.0;
include "stdgates.inc";

// QEC projection profile: ivritcode-openqasm-0.1
// IvritCode source: אור
qubit[3] q;
bit[3] result;

// א / Identity phase
p(0) q[0];
// ו / S phase
s q[1];
// ר / Controlled Y rotation
cry(pi/2) q[2], q[0];

result = measure q;
```

The exact committed fixture is `tests/fixtures/openqasm/or-seed-09.qasm`.

## What has already been validated

The canonical corpus currently contains two programs:

- `אור`, seed 9
- `שלום`, normalized to `שלומ`, seed 17

For the committed fixtures, the repository records PASS results against:

- OpenQASM Python reference parser `openqasm3 1.0.1`
- `qiskit-qasm3-import 0.6.0` with `qiskit 2.5.0`
- Qiskit statevector execution of the unitary portion after final measurement removal
- Qiskit Rust OpenQASM 3 front end pinned to commit `3eac9970f37baf6d030a3a185b9421cca3cf0a59`

Evidence is deliberately scoped to the exact canonical fixtures. It does **not** imply validation of every IvritCode program or any quantum-hardware backend.

Inspect:

- `docs/OPENQASM_VALIDATION.md`
- `docs/OPENQASM_30_31_MATRIX.md`
- `evidence/openqasm-validation-v0.1.json`
- `evidence/openqasm-validation-matrix-v0.2.json`
- `scripts/validate-openqasm.py`

## Reproduce the validation

Prerequisites:

- Node.js/npm
- Python 3
- Git
- Rust/Cargo for the pinned Rust front end

Clone QEC and run the repository tests:

```bash
git clone https://github.com/Richardatf/QuantumEtzChaim.git
cd QuantumEtzChaim
npm ci
npm test
```

Create a Python environment and install the pinned validators:

```bash
python -m venv .venv
```

On Linux/macOS:

```bash
source .venv/bin/activate
pip install -r requirements-openqasm-validation.txt
```

On Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements-openqasm-validation.txt
```

Clone and pin the independent Rust front end:

```bash
git clone https://github.com/Qiskit/openqasm3_parser.git .external/openqasm3_parser
git -C .external/openqasm3_parser checkout 3eac9970f37baf6d030a3a185b9421cca3cf0a59
```

Run the cross-version validation:

```bash
python scripts/validate-openqasm.py --rust-parser-dir .external/openqasm3_parser
```

The validator checks the exact committed OpenQASM fixtures, records hashes, parses them through the Python reference parser and Rust front end, imports them through Qiskit, and executes the unitary portion through Qiskit's statevector machinery.

## What we want reviewed

We are asking for technical criticism rather than endorsement.

1. Are the emitted OpenQASM programs idiomatic and portable, or merely parseable?
2. Should frozen profile 0.1 remain an OpenQASM 3.0 profile while 0.2 develops against 3.1, or is another versioning policy preferable?
3. Are any of the 22 gate choices, arities, parameter choices, or deterministic operand-allocation rules poor fits for OpenQASM tooling?
4. What additional parser, simulator, or backend-facing implementation would provide the most meaningful independent next validation target?
5. Is binding the emitted source, its hash, validator versions, diagnostics, and execution evidence into the QEC Run Passport a useful reproducibility pattern? What metadata is missing?
6. What evidence should QEC require before using terms such as `parser-validated`, `simulator-validated`, or `backend-tested`?

## What we are not asking for

At this stage we are **not** asking OpenQASM to change its language specification, accept a new language feature, certify QEC, endorse QEC, or treat the QEC-1/QEC-1P physical demonstrator as quantum hardware.

If community review identifies a genuine OpenQASM language or tooling gap, that can be separated into a later proposal using the OpenQASM project's normal proposal process.

## Deeper technical material

For the fuller collaboration brief, including the complete 22-instruction map and evidence boundaries, see:

- `docs/OPENQASM_COLLABORATION.md`

For the implementation and machine-readable profiles, see:

- `src/openqasm.ts`
- `specifications/ivritcode-openqasm-v0.1.json`
- `specifications/ivritcode-openqasm-v0.2.json`
- `specifications/schemas/ivritcode-openqasm-v0.1.schema.json`
- `specifications/schemas/ivritcode-openqasm-v0.2.schema.json`
- `tests/openqasm.test.ts`

## Submission posture

OpenQASM's public repository identifies OpenQASM 3.1 as the current language version. Its contribution guidance distinguishes ordinary enhancement discussions from formal specification proposals. Because QEC is presently requesting interoperability review rather than a language change, the initial contact should be framed as a tooling/use-case discussion, not as a specification proposal.

As of 2026-09-16, the OpenQASM GitHub issues page reports that issue creation is restricted. If the connected GitHub account cannot open a new issue, the project's governance documentation identifies `#open-qasm` in the Qiskit Slack workspace as a community channel; the prepared external message is in `docs/OPENQASM_ISSUE_DRAFT.md` and can be used there to request the appropriate review path.

## Experimental browser simulator (profiles 0.1 and 0.2)

On the landing page, **Run QASM · local simulation** compiles the current
Hebrew source and evaluates the resulting OpenQASM text. No program or
measurement is sent to a backend. The browser initializes the register to
the zero state, evaluates the 22 explicitly mapped operations, calculates
exact ideal measurement probabilities, and displays 1,024 reproducible
classical samples (seed 17). Lower register indices are least-significant.
The circuit table displays the first 24 steps; the full projection remains
visible above it.

The bounded parser accepts only the frozen 3.0 and semantic-hold 3.1 profile grammar, a matching
classical register and a terminal measurement. The evaluator rejects other
statements or unsupported operations, bounds inputs to eight qubits and
1,024 gates (three qubits in the homepage demonstration), and checks the
state norm. This is not a general OpenQASM runtime, an external backend
validation of every possible program, or physical quantum execution.

### Independent reference testing

The fixture `tests/fixtures/qasm-browser-aer.json` and its 3.1 companion record 98 independently
imported Qiskit Aer statevectors each: all 22 mapped gates with four different
input preparations and ten compiled-source examples. The unit tests compare
complex amplitudes, not only measurement probabilities, to ten decimal
places. They also check reproducible sampling, invalid syntax and bounds.

Reproduce with Python dependencies `qiskit==2.5.0`,
`qiskit-qasm3-import==0.6.0`, `qiskit-aer==0.18.4` and:

```sh
OMP_NUM_THREADS=1 python scripts/validate-browser-simulator.py
OMP_NUM_THREADS=1 python scripts/validate-browser-simulator.py --version 3.1
npm test
npm run build
```

No cloud quantum account or credentials are required for this browser mode.

### Export, independently replay, and compare measurements

The landing page can download the exact compiled `.qasm` source and, after
simulation, a separate JSON evidence record containing the source, normalized
source, SHA-256 of the exact QASM bytes, profile, complex amplitudes and
probabilities, seeded samples, and an explicit no-hardware-execution flag.
It is not a modification of the frozen Run Passport format. Independently
replay a downloaded evidence file (no network or quantum credentials):

```sh
OMP_NUM_THREADS=1 python scripts/verify-browser-evidence.py qec-simulation-evidence.json
```

For an external experiment, the account owner can use a compatible provider
such as [IBM Quantum](https://quantum.cloud.ibm.com/). Import the exported
QASM with a compatible OpenQASM 3 importer, transpile for the selected
backend's instruction set, and retain the original and transpiled circuit,
backend identifier, provider job ID, shots, and results. Follow the
[IBM Sampler quickstart](https://quantum.cloud.ibm.com/docs/en/ibm-quantum-compute/get-started-with-sampler)
for account and backend setup. The website neither requests credentials nor
submits jobs. Confirm any plan allocation, cost, and privacy before external
execution.

The optional "Research evidence and external comparison" details panel
provides a JSON template that binds to the original QASM hash. A supplied
record with named backend, job ID and bitstring counts is checked for exact
hash, bit order, outcome dimensions and shot total, then compared to the
ideal probability distribution via total variation distance. This provides
a convenient comparison of supplied measurements, **not** independent
confirmation of hardware job provenance or proof of entanglement.

### IvritCode Run Passport handoff

The landing page now handles the existing IvritCode `?passport=...#ivritcode`
(and legacy `?exchange=...`) links. The optional handoff panel validates the
core schema and recorded Passport hashes and shows the original source,
seed and trace hash. A legacy exchange has format checks only. These checks
are not a fresh independent replay of the symbolic machine or verification
of external claims. The user must explicitly load that source, then choose
Compile or Run; importing or following a link never executes QASM.

For private or larger programs, choose a downloaded Passport or Exchange
JSON locally (up to 1 MiB). Link payloads are subject to browser and hosting
URL limits and may appear in request logs. The local file path avoids
putting program records in the URL. No account or server transfer is needed
to inspect a local file. Invalid, tampered, or ambiguous artifacts fail
closed before the source can be loaded.

### Offline restricted-ISA rehearsal

The separately reproducible `scripts/validate-synthetic-isa.py` covers all
196 reference circuits, including each of the 22 gate mappings across both
language declarations. It imports the programs with Qiskit, transpiles to
a **synthetic** three-qubit chain (RZ, SX, X, CX and standard measurement),
and checks every emitted instruction against the synthetic target. It
compares layout-adjusted statevectors up to global phase and separately
reconstructs probabilities using the actual routed physical-wire-to-classical-
bit measurement mapping. This last check prevents routing swaps from silently
changing reported bitstrings.

```sh
OMP_NUM_THREADS=1 python scripts/validate-synthetic-isa.py
```

The report `evidence/qasm-synthetic-isa-rehearsal.json` records exact
reference source hashes, routed gate counts, wire mapping and probability
error. 72 of 196 circuits require a changed final readout mapping in this
specific deterministic rehearsal. None used an actual provider, physical QPU,
real-device calibration, noise model, or credentials. This is evidence of
compatibility with the stated constrained synthetic ISA, not endorsement or
proof of any particular IBM backend. An actual provider run must be authorized
separately and transpiled to the selected current backend target.

The browser still defaults to frozen 3.0; opting into 3.1 changes only the
projection artifact/profile. Evidence exports retain their exact selected
profile and SHA-256. A supplied measurement record from one version cannot be
silently used for the other, even when ideal probabilities match. The
independent evidence replay accepts both versioned profiles.

### Portable provider preparation bundle

After running the local browser projection, export its simulation evidence
and use the [offline preparation guide](docs/QASM_PROVIDER_PREPARATION.md).
The local helper validates the evidence with independent Aer, imports the
logical circuit, checks a QPY round-trip, and creates a hash-inventoried ZIP
with QASM, QPY, exact evidence, replay result, blank measurements template
and provider-run checklist. The bundle is deliberately not an actual-device
ISA and performs no network call or submission. Its integrity verifier
detects changed members but does not authenticate a provider job.

```sh
python scripts/prepare-provider-bundle.py qec-simulation-evidence.json --output my-experiment.zip --shots 1024
python scripts/prepare-provider-bundle.py my-experiment.zip --verify-only
python scripts/prepare-provider-bundle.py my-experiment.zip --verify-only --replay
OMP_NUM_THREADS=1 python -m unittest discover -s tests/python
```

### Reopen a saved simulation locally

Local editor evidence retains the exact original entered string, including
surrounding whitespace. The raw source is bounded to 8,192 UTF-16 code units
**before** trimming the existing projection input. Surrounding ECMAScript
whitespace remains in the recorded source; the normalized projection and
QASM hash use only the trimmed input. The independent Python verifier checks
the same limit and whitespace set. Existing unpadded evidence still replays.
This is a local editor preprocessing rule, not a change to the frozen
IvritCode compiler, canonical mappings, or normalized-instruction limit.
The QASM hash is not a signature of the original source string.

The optional **Replay saved simulation evidence** panel works even before
running or loading anything in the active lab. Choose a QEC browser evidence
JSON (at most 512 KiB); the browser re-emits the declared source/profile,
checks the exact QASM SHA-256 against the saved bytes, reconstructs the
bounded circuit and reruns its seeded classical simulation. The independent
result must match every structural field and seeded count; amplitudes,
probabilities and norm have an absolute tolerance of 1e-12 to accommodate
small differences in JavaScript floating-point implementations. Only the
freshly computed outcome table is displayed. Invalid evidence clears the
previous replay result. The file never leaves the browser, and the currently
loaded Passport, input, projection version, compiled circuit and live
simulation are not changed. These are consistency checks, not a digital
signature or a claim of the creator's identity, authenticity or physical
quantum execution. For a separate implementation of the ideal circuit
calculation and exact seeded sample reconstruction using Aer-validated
probabilities, use the Python replay script above.

### Optional classical sampling controls

The local QASM lab defaults to 1,024 samples, seed 17. Expand the optional
sampling settings to choose 1–4,096 samples and a decimal unsigned 32-bit
seed (0–4,294,967,295). Settings affect the seeded classical outcome counts
only; the ideal probability vector and compiled QASM bytes remain unchanged.
Invalid inputs reject a run; editing settings clears prior simulation and
comparison results but does not invalidate the compiled QASM download. The
exact seed and sample count travel in exported evidence and are independently
replayable in both the browser and the Python verifier. They do not reserve
physical quantum shots, access a provider, or generate quantum randomness.
