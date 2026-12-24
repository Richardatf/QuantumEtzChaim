#!/usr/bin/env python3
"""Offline rehearsal of QEC projection compatibility with a synthetic restricted ISA.
Not an IBM backend, calibration snapshot, provider job, or real hardware test.
"""
import hashlib
import importlib.metadata as metadata
import json
from pathlib import Path

import numpy as np
from qiskit import transpile
from qiskit.providers.fake_provider import GenericBackendV2
from qiskit.quantum_info import Statevector
from qiskit.transpiler import CouplingMap
from qiskit_qasm3_import import parse

root = Path(__file__).resolve().parents[1]
edges = [[0, 1], [1, 0], [1, 2], [2, 1]]
basis = ["rz", "sx", "x", "cx"]
backend = GenericBackendV2(num_qubits=3, basis_gates=basis.copy(),
    coupling_map=CouplingMap(edges), noise_info=False, seed=17)

def run_case(case, version):
    original = parse(case["qasm"])
    physical = transpile(original, backend, initial_layout=[0,1,2],
        optimization_level=1, seed_transpiler=17)
    measurements = {}
    for operation in physical.data:
        name = operation.operation.name
        qargs = tuple(physical.find_bit(bit).index for bit in operation.qubits)
        if name == "barrier":
            continue
        if not backend.target.instruction_supported(operation_name=name, qargs=qargs):
            raise RuntimeError(f"Unsupported target instruction {name}{qargs}")
        if name == "measure":
            clbit = physical.find_bit(operation.clbits[0]).index
            if clbit in measurements:
                raise RuntimeError("Duplicate classical measurement bit")
            measurements[clbit] = qargs[0]
    if set(measurements) != {0,1,2} or set(measurements.values()) != {0,1,2}:
        raise RuntimeError("Measurement map is not a complete bijection")
    original_sv = Statevector.from_instruction(original.remove_final_measurements(inplace=False))
    physical_unitary = physical.remove_final_measurements(inplace=False)
    logical_sv = Statevector.from_circuit(physical_unitary)
    if not original_sv.equiv(logical_sv, atol=1e-9, rtol=1e-9):
        raise RuntimeError("Layout-adjusted statevectors are not equivalent")
    # Verify probability in the actual classical readout order, including routed swaps.
    raw = Statevector.from_instruction(physical_unitary).probabilities()
    measured = np.zeros(8)
    for index, probability in enumerate(raw):
        bitstring = sum(((index >> wire) & 1) << clbit for clbit, wire in measurements.items())
        measured[bitstring] += probability
    error = float(np.max(np.abs(measured - original_sv.probabilities())))
    if error > 1e-9:
        raise RuntimeError(f"Classical measurement order mismatch: {error}")
    return {
        "id": case["id"], "version":version,
        "qasmSha256":hashlib.sha256(case["qasm"].encode()).hexdigest(),
        "logicalDepth":original.depth(), "routedDepth":physical.depth(),
        "routedOperations":dict(physical.count_ops()),
        "classicalBitToPhysicalQubit":[measurements[i] for i in range(3)],
        "stateEquivalentUpToGlobalPhase":True,
        "maxReadoutProbabilityError":error,
        "status":"PASS",
    }

cases = []
for version, name in [("3.0","qasm-browser-aer.json"),("3.1","qasm-browser-aer31.json")]:
    fixture = json.loads((root/"tests/fixtures"/name).read_text())
    for case in fixture["cases"]:
        cases.append(run_case(case, version))

report = {
    "schema":"qec-synthetic-isa-rehearsal-0.1",
    "evidenceClass":"offline-synthetic-target-transpilation",
    "hardwareExecution":False,
    "status":"PASS",
    "target":{"name":"synthetic-three-qubit-chain","basisGates":basis,"directedEdges":edges,
        "calibrationData":False,"noiseModel":False,"seed":17,"optimizationLevel":1},
    "validator":{name:metadata.version(name) for name in ["qiskit","qiskit-qasm3-import","openqasm3"]},
    "caseCount":len(cases),
    "maxReadoutProbabilityError":max(c["maxReadoutProbabilityError"] for c in cases),
    "cases":cases,
}
destination=root/"evidence/qasm-synthetic-isa-rehearsal.json"
destination.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
print(f"PASS: {len(cases)} circuits; synthetic restricted ISA only; max mapped probability error {report['maxReadoutProbabilityError']:.3g}")
