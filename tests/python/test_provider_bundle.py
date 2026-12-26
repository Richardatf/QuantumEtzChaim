import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location("prepare_provider_bundle",root/"scripts/prepare-provider-bundle.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class ProviderPreparationTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory()
        self.tmp=Path(self.directory.name)
        self.evidence=root/"tests/fixtures/browser-export-3.0.json"

    def tearDown(self):
        self.directory.cleanup()

    def test_both_versions_prepare_and_verify_with_exact_qasm_and_no_hardware(self):
        for version,profile in [("3.0","ivritcode-openqasm-0.1"),("3.1","ivritcode-openqasm-0.2")]:
            evidence=root/f"tests/fixtures/browser-export-{version}.json"
            output=self.tmp/f"bundle-{version}.zip"
            manifest=module.prepare(evidence,output,1000)
            self.assertEqual(manifest["profile"],profile)
            self.assertEqual(manifest["schema"],"qec-provider-preparation-0.2")
            self.assertFalse(manifest["hardwareExecution"])
            self.assertFalse(manifest["providerSubmission"])
            self.assertEqual(manifest["isaStatus"],"not-transpiled-to-actual-provider-target")
            self.assertEqual(module.verify(output)["status"],"PASS")
            with zipfile.ZipFile(output) as z:
                self.assertEqual(z.read("logical.qasm").decode(),json.loads(evidence.read_bytes())["qasm"])
                template=json.loads(z.read("supplied-measurements-template.json"))
                self.assertEqual(template["shots"],1000)
                self.assertEqual(template["counts"],{})
                self.assertEqual(template["backend"],"")
                self.assertEqual(template["jobId"],"")

    def test_original_source_whitespace_boundary_matches_browser(self):
        for version in ("3.0", "3.1"):
            with self.subTest(version=version):
                e=json.loads((root/f"tests/fixtures/browser-export-{version}.json").read_bytes())
                source=e["source"]
                e["source"]="\ufeff  "+source+"\u00a0\t"
                self.assertFalse(module.verifier.validate_bytes(json.dumps(e).encode())["hardwareExecution"])
                e["source"]=" "*(8192-len(source))+source
                self.assertFalse(module.verifier.validate_bytes(json.dumps(e).encode())["hardwareExecution"])
                e["source"]=" "+e["source"]
                with self.assertRaisesRegex(ValueError,"8192"):
                    module.verifier.validate_bytes(json.dumps(e).encode())
                for edge in ("\u0085", "\u001c"):
                    e["source"]=edge+source
                    with self.assertRaises(ValueError):
                        module.verifier.validate_bytes(json.dumps(e).encode())

    def test_tampering_and_unsupported_shots_rejected_without_output(self):
        evidence=json.loads(self.evidence.read_bytes())
        evidence["source"]="אור"
        bad=self.tmp/"bad.json"
        bad.write_text(json.dumps(evidence))
        out=self.tmp/"bad.zip"
        with self.assertRaises(ValueError):module.prepare(bad,out,1000)
        self.assertFalse(out.exists())
        for shots in [0,4097,True]:
            with self.assertRaises(ValueError):module.prepare(self.evidence,out,shots)
            self.assertFalse(out.exists())

    def test_reject_exact_count_tampering_even_with_preserved_total(self):
        for version in ("3.0","3.1"):
            with self.subTest(version=version):
                evidence=json.loads((root/f"tests/fixtures/browser-export-{version}.json").read_bytes())
                evidence["simulation"]["outcomes"][0]["count"]-=1
                evidence["simulation"]["outcomes"][3]["count"]+=1
                bad=self.tmp/f"changed-counts-{version}.json"
                bad.write_text(json.dumps(evidence))
                out=self.tmp/f"changed-counts-{version}.zip"
                with self.assertRaisesRegex(ValueError,"independent seeded"):
                    module.prepare(bad,out,1024)
                self.assertFalse(out.exists())

    def test_invalid_seed_norm_and_negative_probability_fail(self):
        for key,value in (("seed",-1),("seed",True),("norm",0.3)):
            with self.subTest(key=key,value=value):
                evidence=json.loads(self.evidence.read_bytes())
                evidence["simulation"][key]=value
                bad=self.tmp/"altered.json"
                bad.write_text(json.dumps(evidence))
                with self.assertRaises(ValueError):
                    module.verifier.validate(bad)
        evidence=json.loads(self.evidence.read_bytes())
        evidence["simulation"]["outcomes"][1]["probability"]=-1e-14
        bad.write_text(json.dumps(evidence))
        with self.assertRaises(ValueError):
            module.verifier.validate(bad)

    def test_mulberry32_independent_reference_vectors(self):
        # Reference counts produced via the documented JS Mulberry32 sampling algorithm, four
        # probabilities 1/8,1/8,1/4,1/2 at 4096 samples.
        data=json.loads((root/"tests/fixtures/seeded-count-reference.json").read_bytes())
        for case in data:
            with self.subTest(seed=case["seed"]):
                self.assertEqual(module.verifier.replay_seeded_counts(
                    case["probabilities"],case["shots"],case["seed"]),case["counts"])

    def test_does_not_overwrite_any_previous_output(self):
        out=self.tmp/"already.zip"
        out.write_bytes(b"keep this")
        with self.assertRaises(FileExistsError):module.prepare(self.evidence,out,1024)
        self.assertEqual(out.read_bytes(),b"keep this")

    def rehashed_bundle(self, original, altered, member, replacement):
        # Recompute the inventory hash to model an internally self-consistent
        # but semantically altered archive, not merely a corrupted download.
        with zipfile.ZipFile(original) as z:
            files={name:z.read(name) for name in z.namelist()}
        files[member]=replacement
        manifest=json.loads(files["manifest.json"])
        manifest["files"][member]={"bytes":len(replacement),"sha256":module.digest(replacement)}
        files["manifest.json"]=module.encode(manifest)
        with zipfile.ZipFile(altered,"w") as z:
            for name,data in files.items():
                z.writestr(name,data)

    def test_independent_archive_replay_both_profiles(self):
        for version in ("3.0","3.1"):
            source=root/f"tests/fixtures/browser-export-{version}.json"
            out=self.tmp/f"replay-{version}.zip"
            module.prepare(source,out,1024)
            result=module.verify(out,replay_circuit=True)
            self.assertEqual(result["status"],"PASS")
            self.assertEqual(result["evidenceClass"],"local-package-and-independent-circuit-replay")
            self.assertFalse(result["hardwareExecution"])
            self.assertTrue(result["logicalQpyRegeneratedExactly"])
            self.assertEqual(result["freshAerReplay"]["seed"],17)
            self.assertEqual(result["freshAerReplay"]["shots"],1024)

    def test_legacy_bundle_replay_never_claims_qpy_regeneration(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        with zipfile.ZipFile(out) as z:
            report=json.loads(z.read("independent-aer-replay.json"))
        report.pop("shots");report.pop("seed")
        report["sampleCountsCheck"]="shape and total only; seeded sample replay is tested by the browser simulator"
        intermediate=self.tmp/"old-report.zip"
        self.rehashed_bundle(out,intermediate,"independent-aer-replay.json",module.encode(report))
        legacy=self.tmp/"legacy.zip"
        with zipfile.ZipFile(intermediate) as z:
            files={name:z.read(name) for name in z.namelist()}
        manifest=json.loads(files["manifest.json"])
        manifest["schema"]="qec-provider-preparation-0.1"
        manifest.pop("logicalQpyCanonicalName")
        files["manifest.json"]=module.encode(manifest)
        with zipfile.ZipFile(legacy,"w") as z:
            for name,data in files.items(): z.writestr(name,data)
        result=module.verify(legacy,replay_circuit=True)
        self.assertTrue(result["legacyStoredReplay"])
        self.assertFalse(result["logicalQpyRegeneratedExactly"])
        self.assertIn("inventory hash only",result["logicalQpyCheck"])
        self.assertEqual(result["freshAerReplay"]["shots"],1024)

    def test_rehashed_inconsistent_counts_rejected_by_replay(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        evidence=json.loads(self.evidence.read_bytes())
        evidence["simulation"]["outcomes"][0]["count"]-=1
        evidence["simulation"]["outcomes"][3]["count"]+=1
        altered=self.tmp/"rehashed-counts.zip"
        self.rehashed_bundle(out,altered,"simulation-evidence.json",module.encode(evidence))
        self.assertEqual(module.verify(altered)["status"],"PASS")
        with self.assertRaisesRegex(ValueError,"independent seeded"):
            module.verify(altered,replay_circuit=True)

    def test_rehashed_qpy_and_matching_checklist_rejected_without_loading(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        altered=self.tmp/"rehashed-qpy.zip"
        bad_binary=b"not a QPY circuit"
        self.rehashed_bundle(out,altered,"logical.qpy",bad_binary)
        with zipfile.ZipFile(out) as z:
            checklist=json.loads(z.read("provider-run-checklist.json"))
        checklist["logicalQpySha256"]=module.digest(bad_binary)
        final=self.tmp/"rehashed-qpy-and-checklist.zip"
        self.rehashed_bundle(altered,final,"provider-run-checklist.json",module.encode(checklist))
        self.assertEqual(module.verify(final)["status"],"PASS")
        from unittest.mock import patch
        with patch.object(module.qpy,"load",side_effect=AssertionError("Must not load imported QPY")):
            with self.assertRaisesRegex(ValueError,"Logical QPY"):
                module.verify(final,replay_circuit=True)

    def test_rehashed_provider_claims_cannot_pass_as_blank_preparation(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        for name,field,value in (
            ("supplied-measurements-template.json","jobId","invented_job"),
            ("provider-run-checklist.json","provider","invented_provider"),
        ):
            with self.subTest(name=name):
                with zipfile.ZipFile(out) as z:
                    record=json.loads(z.read(name))
                record[field]=value
                altered=self.tmp/f"altered-{name}.zip"
                self.rehashed_bundle(out,altered,name,module.encode(record))
                with self.assertRaisesRegex(ValueError,"blank"):
                    module.verify(altered)

    def test_rehashed_replay_report_mismatch_detected(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        with zipfile.ZipFile(out) as z:
            report=json.loads(z.read("independent-aer-replay.json"))
        report["gateCount"]+=1
        altered=self.tmp/"rehashed-replay.zip"
        self.rehashed_bundle(out,altered,"independent-aer-replay.json",module.encode(report))
        with self.assertRaisesRegex(ValueError,"metadata differs"):
            module.verify(altered,replay_circuit=True)

    def test_changed_member_rejected(self):
        out=self.tmp/"original.zip"
        module.prepare(self.evidence,out,1024)
        altered=self.tmp/"altered.zip"
        with zipfile.ZipFile(out) as z,zipfile.ZipFile(altered,"w") as a:
            for name in z.namelist():
                data=z.read(name)
                if name=="logical.qasm":data+=b"\n"
                a.writestr(name,data)
        with self.assertRaisesRegex(ValueError,"integrity failed"):
            module.verify(altered)

if __name__=="__main__":unittest.main()
