#!/usr/bin/env python3
"""Replay an exported QEC classical simulation evidence record locally with Qiskit Aer.
No IBM credentials, network calls, or hardware submission.
"""
import argparse
import hashlib
import json
import math
import re
import unicodedata
from pathlib import Path

from qiskit import transpile
from qiskit_aer import AerSimulator
from qiskit_qasm3_import import parse

ROOT = Path(__file__).resolve().parents[1]
PROFILES = {
    "ivritcode-openqasm-0.1": ("3.0", "v0.1"),
    "ivritcode-openqasm-0.2": ("3.1", "v0.2"),
}

# Exactly the ECMAScript WhiteSpace and LineTerminator sets used by String.trim().
# Python str.strip() differs for U+0085, U+001C–U+001F and U+FEFF.
LOCAL_SOURCE_MAX_UTF16 = 8192
LOCAL_EDGE_WHITESPACE = (
    "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680"
    "\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000\ufeff"
)

def compile_expected(source, qubits, version, profile_id, by_letter):
    if not isinstance(source, str) or len(source.encode("utf-16-le", errors="surrogatepass")) // 2 > LOCAL_SOURCE_MAX_UTF16:
        raise ValueError("Source exceeds the 8192 UTF-16 unit local evidence limit")
    source = source.strip(LOCAL_EDGE_WHITESPACE)
    normalized = unicodedata.normalize(
        "NFC",
        re.sub(r"[\u0591-\u05c7]", "", unicodedata.normalize("NFD", source)).translate(str.maketrans("ךםןףץ", "כמנפצ")),
    )
    if not 1 <= len(normalized) <= 1024 or any(letter not in by_letter for letter in normalized):
        raise ValueError("Invalid source instructions")
    steps = []
    for index, letter in enumerate(normalized):
        gate = by_letter[letter]
        operands = ", ".join(f"q[{(index + offset) % qubits}]" for offset in range(gate["arity"]))
        steps.append(f"// {letter} / {gate['label']}\n{gate['operation']} {operands};")
    qasm = "\n".join([
        f"OPENQASM {version};", 'include "stdgates.inc";', "",
        f"// QEC projection profile: {profile_id}",
        f"// IvritCode source: {normalized}", f"qubit[{qubits}] q;",
        f"bit[{qubits}] result;", "", *steps, "", "result = measure q;",
    ])
    return normalized, qasm

def replay_seeded_counts(probabilities, shots, seed):
    """Independently reproduce the documented Mulberry32 classical sampling.
    Use the saved normalized probabilities only after checking them against Aer.
    Python integer arithmetic explicitly masks to the JS uint32 domain.
    """
    mask = 0xffffffff
    cumulative = []
    total = 0.0
    for probability in probabilities:
        total += probability
        cumulative.append(total)
    if abs(total - 1.0) > 1e-9:
        raise ValueError("Recorded probabilities are not normalized")
    cumulative[-1] = 1.0
    state = seed
    counts = [0] * len(probabilities)
    for _ in range(shots):
        state = (state + 0x6d2b79f5) & mask
        t = ((state ^ (state >> 15)) * (state | 1)) & mask
        t = (t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & mask)) & mask)) & mask
        draw = (t ^ (t >> 14)) / 4294967296
        index = next(i for i, cutoff in enumerate(cumulative) if draw < cutoff)
        counts[index] += 1
    return counts

def validate(path: Path):
    if path.stat().st_size > 1_000_000:
        raise ValueError("Evidence file too large")
    return validate_bytes(path.read_bytes())

def validate_bytes(data: bytes):
    """Replay bounded JSON bytes without writing or opening archive members."""
    if len(data) > 1_000_000:
        raise ValueError("Evidence file too large")
    evidence = json.loads(data.decode("utf-8"))
    if (
        evidence.get("schema") != "qec-browser-simulation-evidence-0.1"
        or evidence.get("profile") not in PROFILES
        or evidence.get("evidenceClass") != "local-ideal-classical-simulation"
        or evidence.get("hardwareExecution") is not False
    ):
        raise ValueError("Expected a local browser simulation evidence record")
    profile_id = evidence["profile"]
    version, spec_version = PROFILES[profile_id]
    profile = json.loads((ROOT / f"specifications/ivritcode-openqasm-{spec_version}.json").read_text())
    operations = {row["operation"]: row["arity"] for row in profile["mappings"]}
    by_letter = {row["letter"]: row for row in profile["mappings"]}
    qasm = evidence["qasm"]
    digest = hashlib.sha256(qasm.encode("utf-8")).hexdigest()
    if digest != evidence["qasmSha256"]:
        raise ValueError("QASM SHA-256 mismatch")
    lines = [line.split("//", 1)[0].strip() for line in qasm.splitlines()]
    lines = [line for line in lines if line]
    if lines[:2] != [f"OPENQASM {version};", 'include "stdgates.inc";']:
        raise ValueError("Unsupported header")
    match = re.fullmatch(r"qubit\[(\d+)\] q;", lines[2])
    qubits = int(match[1]) if match else 0
    if not 1 <= qubits <= 8 or lines[3] != f"bit[{qubits}] result;" or lines[-1] != "result = measure q;":
        raise ValueError("Invalid registers or measurement")
    normalized, expected_qasm = compile_expected(evidence["source"], qubits, version, profile_id, by_letter)
    if evidence["normalizedSource"] != normalized or qasm != expected_qasm:
        raise ValueError("Recorded source does not compile to the exact QASM")
    if not 1 <= len(lines[4:-1]) <= 1024:
        raise ValueError("Gate count out of range")
    parsed_gates = []
    for line in lines[4:-1]:
        gate = re.fullmatch(r"(\S+) (q\[\d+\](?:, q\[\d+\]){0,2});", line)
        if not gate:
            raise ValueError("Unsupported statement")
        op = gate[1]
        operands = [int(value) for value in re.findall(r"q\[(\d+)\]", gate[2])]
        if operations.get(op) != len(operands) or len(set(operands)) != len(operands) or any(i >= qubits for i in operands):
            raise ValueError("Unsupported gate or operand")
        parsed_gates.append({"operation": op, "operands": operands})
    simulation = evidence["simulation"]
    if simulation["simulator"] != "qec-ideal-statevector-0.1" or simulation["qubitCount"] != qubits or simulation["gates"] != parsed_gates:
        raise ValueError("Recorded simulator or circuit differs")
    outcome_rows = simulation["outcomes"]
    shots = simulation["shots"]
    seed = simulation.get("seed")
    norm = simulation.get("norm")
    if type(shots) is not int or not 1 <= shots <= 4096 or len(outcome_rows) != 2**qubits:
        raise ValueError("Invalid shots or outcome dimensions")
    if type(seed) is not int or not 0 <= seed <= 0xffffffff:
        raise ValueError("Invalid unsigned 32-bit seed")
    if type(norm) not in (int, float) or not math.isfinite(norm) or abs(norm - 1) > 1e-9:
        raise ValueError("Invalid recorded state normalization")
    if any(type(row["count"]) is not int or row["count"] < 0 for row in outcome_rows) or sum(row["count"] for row in outcome_rows) != shots:
        raise ValueError("Invalid sample counts")
    circuit = parse(qasm).remove_final_measurements(inplace=False)
    backend = AerSimulator(method="statevector")
    circuit.save_statevector()
    reference = backend.run(transpile(circuit, backend, optimization_level=0)).result().get_statevector().data
    max_error = 0.0
    for i, (row, amplitude) in enumerate(zip(outcome_rows, reference, strict=True)):
        if row["bitstring"] != format(i, f"0{qubits}b"):
            raise ValueError("Bit order mismatch")
        actual = complex(*row["amplitude"])
        probability = row["probability"]
        if type(probability) not in (int, float) or not (
            math.isfinite(actual.real) and math.isfinite(actual.imag)
            and math.isfinite(probability) and 0 <= probability <= 1
        ):
            raise ValueError("Invalid or non-finite probability/amplitude")
        max_error = max(max_error, abs(actual - amplitude), abs(probability - abs(amplitude)**2))
    if max_error > 1e-9:
        raise ValueError(f"Independent Aer statevector mismatch: {max_error}")
    expected_counts = replay_seeded_counts([row["probability"] for row in outcome_rows], shots, seed)
    if expected_counts != [row["count"] for row in outcome_rows]:
        raise ValueError("Saved counts differ from independent seeded classical replay")
    return {
        "status":"PASS",
        "evidenceClass":"independent-local-aer-replay",
        "qasmSha256":digest,
        "profile":profile_id,
        "targetLanguage":f"OpenQASM {version}",
        "qubits":qubits,
        "gateCount":len(parsed_gates),
        "maxAmplitudeOrProbabilityError":float(max_error),
        "sampleCountsCheck":"exact independently reproduced Mulberry32 counts using Aer-validated probabilities",
        "shots":shots,
        "seed":seed,
        "hardwareExecution":False,
    }

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    args = parser.parse_args()
    print(json.dumps(validate(args.evidence), indent=2))
