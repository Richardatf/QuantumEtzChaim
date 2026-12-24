# Prepare a QEC experiment for a quantum provider

**This workflow does not submit a job.** The QEC browser simulates an ideal
classical model and saves its exact versioned OpenQASM projection. An
independent local script can check that result with Aer and create a portable,
hash-bound preparation package without network access or credentials.

## Local preparation

1. In the QEC browser select the intended projection version (3.0 frozen,
   or 3.1 experimental), run the simulation, and export its evidence JSON.
2. In a copy of the QEC repository, install compatible Python dependencies:
   Qiskit 2.5.0, qiskit-aer 0.18.4, qiskit-qasm3-import 0.6.0.
3. Prepare a new package. This never overwrites an existing output.

```sh
python scripts/prepare-provider-bundle.py qec-simulation-evidence.json \
  --output my-experiment.zip --shots 1024
python scripts/prepare-provider-bundle.py my-experiment.zip --verify-only
python scripts/prepare-provider-bundle.py my-experiment.zip --verify-only --replay
```

Contents:

- Original `logical.qasm` and independently imported `logical.qpy` (whose
  QPY round-trip is checked), neither transpiled to a real provider device.
- Exact browser simulation evidence, independent Aer statevector replay, and exact seeded classical sample reconstruction in Python.
- A blank measurement template for later comparison and a separate blank
  provider-run checklist.
- A SHA-256 manifest for every member and step-by-step instructions.

The package verifier checks local inventory integrity and that the measurement
template and provider checklist are still blank. **Use the optional
`--replay` check for a deeper independent validation:** it recomputes the
circuit from the contained JSON, reruns Aer and exact seeded classical counts,
and checks the stored replay report. With new preparation 0.2 packages it
also regenerates the deterministic logical QPY bytes using the pinned Qiskit
version; it never deserializes an imported QPY binary. Older preparation 0.1
packages can still be independently replayed, but their QPY remains an
inventory-only hash check because their circuit names were not canonical.
Regenerate a 0.2 bundle from the original evidence to check QPY bytes.

Hashes alone are not a digital signature; even a successful deep replay
does not authenticate the origin of a bundle or prove provider execution.
The independently replayed statevector is local classical evidence, not a
hardware observation.

## Only after choosing a provider

If you want to run a real experiment, choose an available current backend in
your own account and confirm its plan and resource allowance. IBM's official
[plan overview](https://quantum.cloud.ibm.com/docs/en/ibm-quantum-platform/plans-overview)
and [Sampler quickstart](https://quantum.cloud.ibm.com/docs/en/ibm-quantum-compute/get-started-with-sampler)
explain the current process. A circuit must be transpiled for the exact chosen
backend Target; the separate QEC synthetic three-qubit rehearsal is not that
target. Inspect the layout and final classical measurement mapping, preserve
the exact transpiled circuit and its SHA-256, then submit only after authorizing
that particular backend, job and shots. Retain the actual provider response
and job ID, not screenshots alone.

When results are available, populate the provided template with observed
counts in the original classical result-bit order. QEC can compare these
counts with the ideal distribution. It will label the supplied data as
unverified until independently authenticated; neither matching probabilities
nor a matching circuit hash proves a real hardware job or entanglement.

Do not put an IBM API key (or other provider credentials) in any exported
file, browser URL, public repository or research record. This preparation
package makes no account changes, reserves no quantum time, and incurs no
provider cost.
