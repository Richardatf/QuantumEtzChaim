#!/usr/bin/env python3
"""Prepare a locally verified experiment package; never connect to or submit to a provider."""
import argparse
import hashlib
import importlib.util
import io
import json
import math
import zipfile
from pathlib import Path

from qiskit import qpy
from qiskit_qasm3_import import parse

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("verify_browser_evidence", HERE / "verify-browser-evidence.py")
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)
MAX_FILE_BYTES = 1_000_000
MAX_BUNDLE_BYTES = 6_000_000
CANONICAL_QPY_NAME = "qec_logical_projection"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def encode(value):
    return (json.dumps(value,ensure_ascii=False,indent=2)+"\n").encode()

GUIDE = """# QEC external experiment preparation (no hardware job)

This package contains an independently replayed logical circuit and evidence.
Nothing here is transpiled for or submitted to a current quantum processor.
For a deep offline check of this package, run the repository helper:
  python scripts/prepare-provider-bundle.py PACKAGE.zip --verify-only --replay
This reruns Aer and exact seeded sampling. Preparation 0.2 also regenerates
the canonical logical QPY bytes; no imported binary is deserialized. These
checks are not digital signatures and do not authenticate hardware jobs.

1. Choose a provider and a currently accessible backend in your own account.
   For IBM, consult https://quantum.cloud.ibm.com/docs/en/ibm-quantum-platform/plans-overview
   and https://quantum.cloud.ibm.com/docs/en/ibm-quantum-compute/get-started-with-sampler.
   Confirm eligibility, free/paid quota and any estimated cost before spending it.
2. Use the logical QASM (or QPY if compatible with your installed Qiskit). These
   bytes are tied to the original source; do not label them as a device ISA.
3. In a locally controlled environment, transpile using the actual selected
   backend Target. Inspect the logical-to-physical mapping, final classical
   measurement-bit order, gate support and any resource estimate. Preserve
   the exact transpiled program or QPY and its SHA-256, backend ID and
   transpiler version. Do not substitute the synthetic ISA report for this.
4. Submit only if you authorize that particular backend, circuit and shots.
   Retain the provider job ID and actual returned samples/counts. The intended
   shot count in the manifest is not a submission or reservation.
5. For the QEC browser comparison, fill supplied-measurements-template.json
   with the backend, job ID and actual result counts. Use logical classical
   result bit order, most significant bit shown first. Record the actual
   shot total. Never silently paste probabilities in place of counts.
6. Keep provider-run-checklist.json and the provider's original response
   alongside the measurement file. The browser treats supplied counts as
   unverified, even when the original circuit SHA-256 matches.

No secrets belong in any manifest, source file, or public repository.
"""

def prepare(evidence_path: Path, output: Path, shots: int):
    if type(shots) is not int or not 1 <= shots <= 4096:
        raise ValueError("Intended shots must be 1 through 4096")
    if evidence_path.stat().st_size > MAX_FILE_BYTES:
        raise ValueError("Evidence exceeds 1 MB")
    # Re-read exact input bytes after validation and confirm identity has not changed.
    evidence_bytes = evidence_path.read_bytes()
    replay = verifier.validate(evidence_path)
    if evidence_path.read_bytes() != evidence_bytes:
        raise ValueError("Evidence changed while being validated")
    evidence = json.loads(evidence_bytes)
    logical_qasm = evidence["qasm"].encode("utf-8")
    if digest(logical_qasm) != replay["qasmSha256"]:
        raise ValueError("Evidence hash disagrees with independently replayed source")
    circuit = parse(evidence["qasm"])
    circuit.name = CANONICAL_QPY_NAME
    qpy_buffer = io.BytesIO()
    qpy.dump(circuit, qpy_buffer)
    logical_qpy = qpy_buffer.getvalue()
    [loaded] = qpy.load(io.BytesIO(logical_qpy))
    if loaded != circuit:
        raise RuntimeError("Logical QPY round-trip did not preserve the circuit")
    template={
        "schema":"qec-supplied-measurements-0.1",
        "qasmSha256":replay["qasmSha256"],
        "backend":"","jobId":"","shots":shots,"counts":{},
    }
    checklist={
        "schema":"qec-external-job-checklist-0.1",
        "status":"UNFILLED-NOT-EVIDENCE",
        "originalQasmSha256":replay["qasmSha256"],
        "logicalQpySha256":digest(logical_qpy),
        "provider":None, "backend":None, "jobId":None,
        "transpiledArtifactSha256":None,"transpilerVersion":None,
        "classicalBitToPhysicalQubit":None,"actualShots":None,
        "providerResponseSha256":None,
    }
    files={
        "README.md":GUIDE.encode(),
        "logical.qasm":logical_qasm,
        "logical.qpy":logical_qpy,
        "simulation-evidence.json":evidence_bytes,
        "independent-aer-replay.json":encode(replay),
        "supplied-measurements-template.json":encode(template),
        "provider-run-checklist.json":encode(checklist),
    }
    manifest={
        "schema":"qec-provider-preparation-0.2",
        "logicalQpyCanonicalName":CANONICAL_QPY_NAME,
        "evidenceClass":"offline-logical-circuit-preparation",
        "hardwareExecution":False,"providerSubmission":False,
        "isaStatus":"not-transpiled-to-actual-provider-target",
        "profile":evidence["profile"],"qasmSha256":replay["qasmSha256"],
        "intendedShots":shots,
        "files":{name:{"sha256":digest(data),"bytes":len(data)} for name,data in files.items()},
    }
    archive = io.BytesIO()
    with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
        for name,data in files.items(): z.writestr(name,data)
        z.writestr("manifest.json",encode(manifest))
    payload=archive.getvalue()
    if len(payload)>MAX_BUNDLE_BYTES: raise ValueError("Bundle exceeds size limit")
    # Exclusive output: never overwrite old research evidence.
    with output.open("xb") as stream: stream.write(payload)
    verify(output)
    return manifest

def verify(path: Path, *, replay_circuit: bool = False):
    """Check an inventory, and optionally recompute its evidence and QPY.
    The optional check never deserializes an imported QPY binary: regenerate
    the canonical logical QPY locally from the replay-validated QASM instead.
    Neither mode authenticates the origin of the bundle.
    """
    if path.stat().st_size > MAX_BUNDLE_BYTES: raise ValueError("Oversized bundle")
    with zipfile.ZipFile(path) as archive:
        infos=archive.infolist()
        if len(infos)!=8 or sum(i.file_size for i in infos)>MAX_BUNDLE_BYTES:
            raise ValueError("Unexpected bundle members or size")
        names=[i.filename for i in infos]
        expected={"README.md","logical.qasm","logical.qpy","simulation-evidence.json","independent-aer-replay.json","supplied-measurements-template.json","provider-run-checklist.json","manifest.json"}
        if set(names)!=expected: raise ValueError("Unexpected bundle member names")
        manifest=json.loads(archive.read("manifest.json"))
        if manifest.get("schema") not in ("qec-provider-preparation-0.1","qec-provider-preparation-0.2") or manifest.get("evidenceClass")!="offline-logical-circuit-preparation" or manifest.get("hardwareExecution") is not False or manifest.get("providerSubmission") is not False or manifest.get("isaStatus")!="not-transpiled-to-actual-provider-target":
            raise ValueError("Manifest is not a local preparation")
        canonical=manifest["schema"]=="qec-provider-preparation-0.2"
        if canonical and manifest.get("logicalQpyCanonicalName")!=CANONICAL_QPY_NAME:
            raise ValueError("Unexpected canonical QPY name")
        if type(manifest.get("intendedShots")) is not int or not 1 <= manifest["intendedShots"] <= 4096:
            raise ValueError("Invalid intended shot count")
        if set(manifest["files"]) != expected-{"manifest.json"}:
            raise ValueError("Manifest inventory mismatch")
        for name,expected_file in manifest["files"].items():
            data=archive.read(name)
            if digest(data)!=expected_file["sha256"] or len(data)!=expected_file["bytes"]:
                raise ValueError(f"Bundle member integrity failed: {name}")
        evidence_bytes=archive.read("simulation-evidence.json")
        evidence=json.loads(evidence_bytes)
        if evidence.get("schema")!="qec-browser-simulation-evidence-0.1" or evidence.get("evidenceClass")!="local-ideal-classical-simulation" or evidence.get("hardwareExecution") is not False:
            raise ValueError("Not local browser simulation evidence")
        qasm=archive.read("logical.qasm")
        if qasm != evidence["qasm"].encode() or digest(qasm)!=manifest["qasmSha256"] or digest(qasm)!=evidence["qasmSha256"] or evidence["profile"]!=manifest["profile"]:
            raise ValueError("Original QASM, evidence or profile mismatch")
        replay=json.loads(archive.read("independent-aer-replay.json"))
        if replay.get("qasmSha256")!=manifest["qasmSha256"] or replay.get("hardwareExecution") is not False or replay.get("status")!="PASS" or replay.get("profile")!=manifest["profile"]:
            raise ValueError("Local replay record mismatch")
        template=json.loads(archive.read("supplied-measurements-template.json"))
        expected_template={
            "schema":"qec-supplied-measurements-0.1",
            "qasmSha256":manifest["qasmSha256"],
            "backend":"","jobId":"","shots":manifest["intendedShots"],"counts":{},
        }
        if template!=expected_template:
            raise ValueError("Template is not the expected blank counts record")
        qpy_bytes=archive.read("logical.qpy")
        checklist=json.loads(archive.read("provider-run-checklist.json"))
        expected_checklist={
            "schema":"qec-external-job-checklist-0.1",
            "status":"UNFILLED-NOT-EVIDENCE",
            "originalQasmSha256":manifest["qasmSha256"],
            "logicalQpySha256":digest(qpy_bytes),
            "provider":None,"backend":None,"jobId":None,
            "transpiledArtifactSha256":None,"transpilerVersion":None,
            "classicalBitToPhysicalQubit":None,"actualShots":None,
            "providerResponseSha256":None,
        }
        if checklist!=expected_checklist:
            raise ValueError("Checklist is not the expected blank preparation record")
        result={"status":"PASS","evidenceClass":"local-package-integrity-check","hardwareExecution":False,"qasmSha256":manifest["qasmSha256"]}
        if replay_circuit:
            fresh=verifier.validate_bytes(evidence_bytes)
            # Older inventory-only bundles may predate the independently
            # reconstructed samples. Accept their original truthful report
            # only after a new, full seeded replay has passed.
            legacy=replay.get("sampleCountsCheck")=="shape and total only; seeded sample replay is tested by the browser simulator"
            comparable=dict(fresh)
            if legacy:
                comparable.pop("shots")
                comparable.pop("seed")
                comparable["sampleCountsCheck"]=replay["sampleCountsCheck"]
            saved_error=replay.get("maxAmplitudeOrProbabilityError")
            comparable.pop("maxAmplitudeOrProbabilityError")
            if type(saved_error) not in (int,float) or not math.isfinite(saved_error) or not 0<=saved_error<=1e-9:
                raise ValueError("Invalid saved Aer replay error")
            recorded=dict(replay)
            recorded.pop("maxAmplitudeOrProbabilityError")
            if recorded!=comparable:
                raise ValueError("Stored replay metadata differs from fresh independent replay")
            # The exact generated QPY bytes are checked with the documented
            # pinned Qiskit version. Never qpy.load the imported member.
            if canonical:
                logical=parse(qasm.decode("utf-8"))
                logical.name=CANONICAL_QPY_NAME
                rebuilt=io.BytesIO()
                qpy.dump(logical,rebuilt)
                if rebuilt.getvalue()!=qpy_bytes:
                    raise ValueError("Logical QPY does not match regenerated circuit bytes; use the documented pinned Qiskit version")
            result.update({
                "evidenceClass":"local-package-and-independent-circuit-replay",
                "logicalQpyRegeneratedExactly":canonical,
                "logicalQpyCheck":"regenerated exact bytes" if canonical else "legacy 0.1 inventory hash only; regenerate a new 0.2 bundle for semantic QPY checks",
                "freshAerReplay":fresh,
                "legacyStoredReplay":legacy,
            })
        return result

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence_or_bundle",type=Path)
    parser.add_argument("--output",type=Path)
    parser.add_argument("--shots",type=int,default=1024)
    parser.add_argument("--verify-only",action="store_true")
    parser.add_argument("--replay",action="store_true",help="With --verify-only, also re-run Aer, seeded counts and regenerate logical QPY")
    args=parser.parse_args()
    if args.verify_only:
        if args.output: parser.error("Verification does not write output")
        print(json.dumps(verify(args.evidence_or_bundle,replay_circuit=args.replay),indent=2))
    else:
        if args.replay: parser.error("--replay requires --verify-only")
        if not args.output: parser.error("Provide --output to prepare a new bundle")
        print(json.dumps(prepare(args.evidence_or_bundle,args.output,args.shots),indent=2))
