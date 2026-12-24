#!/usr/bin/env python3
"""Produce reference amplitudes independently via Qiskit QASM import and Aer."""
import json
import argparse
import importlib.metadata as metadata
from pathlib import Path
from qiskit import transpile
from qiskit_aer import AerSimulator
from qiskit_qasm3_import import parse

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--version", choices=["3.0", "3.1"], default="3.0")
version = parser.parse_args().version
profile_id = "v0.1" if version == "3.0" else "v0.2"
profile = json.loads((root / f"specifications/ivritcode-openqasm-{profile_id}.json").read_text())
gates = profile["mappings"]
by_letter = {g["letter"]: g for g in gates}
backend = AerSimulator(method="statevector")
header = f'OPENQASM {version};\ninclude "stdgates.inc";\nqubit[3] q;\nbit[3] result;'
def make_program(ops):
    return "\n".join([header, *ops, "result = measure q;"])
def gate_statement(gate, first=0):
    return gate["operation"] + " " + ", ".join(f"q[{(first+i)%3}]" for i in range(gate["arity"])) + ";"
def reference(qasm):
    circuit = parse(qasm).remove_final_measurements(inplace=False)
    circuit.save_statevector()
    result = backend.run(transpile(circuit, backend, optimization_level=0), seed_simulator=17).result()
    if not result.success:
        raise RuntimeError(result.status)
    return [[float(v.real), float(v.imag)] for v in result.get_statevector().data]
cases = []
preps = [
    ("zero", []),
    ("ones", ["x q[0];", "x q[1];", "x q[2];"]),
    ("superposition", ["h q[0];", "h q[1];", "h q[2];", "s q[1];", "t q[2];"]),
    ("entangled", ["h q[2];", "cx q[2], q[0];", "x q[1];", "s q[0];"]),
]
for gate in gates:
    for i, (name, ops) in enumerate(preps):
        qasm = make_program([*ops, gate_statement(gate, i % 3)])
        cases.append({"id": f'{gate["letter"]}-{name}', "qasm": qasm, "amplitudes": reference(qasm)})
for source in ["אור","שלום","בראשית","אמת","אחד","חיים","דעת","מלכות","האאס","אבגדהוזחטיכלמנסעפצקרשת"]:
    normalized = source.translate(str.maketrans("ךםןףץ", "כמנפצ"))
    qasm = make_program([gate_statement(by_letter[ch], i % 3) for i, ch in enumerate(normalized)])
    cases.append({"id": f"source-{source}", "source": source, "qasm": qasm, "amplitudes": reference(qasm)})
data = {
    "validator": {name: metadata.version(name) for name in ["qiskit", "qiskit-aer", "qiskit-qasm3-import"]},
    "scope": "Ideal unitary statevector before final measurement; little endian q[0].",
    "cases": cases,
}
output = root / ("tests/fixtures/qasm-browser-aer.json" if version == "3.0" else "tests/fixtures/qasm-browser-aer31.json")
output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
print(f"Generated {len(cases)} OpenQASM {version} Aer reference circuits: {data['validator']}")
