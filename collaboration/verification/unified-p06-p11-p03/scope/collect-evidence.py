"""Validate and archive the isolated browser run before updating the historical matrix."""

import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfile
import subprocess
import sys

from importlib.util import module_from_spec, spec_from_file_location

HERE = Path(__file__).resolve().parent
OLD = "05decb897db999839a080b9d74c151b0b2b22ef6"
OLD_WORKER = "83f8fa72a67db0f6320950e097f97b30936b1ed857abf3ed5db949276a6978ff"
OLD_UI = "dc3c53daa0d01fc088db9f0c94c12689e08712a7720996dfface02443be7ff03"


def result_file(directory, name):
    candidates = sorted(directory.rglob(name))
    assert len(candidates) == 1, candidates
    return candidates[0]


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def browser_ok(report, worker, ui):
    assert report["workerDigest"] == worker and report["uiDigest"] == ui
    assert not report["externalRequests"] and not report["pageErrors"] and not report.get("failure")
    assert report["cases"]
    return len(report["cases"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path, help="Isolated D-drive output root")
    parser.add_argument("joint", type=Path, help="Passing combined-workbench proof")
    args = parser.parse_args()
    lab = args.run.resolve()
    assert str(lab).lower().startswith("d:\\")
    spec = spec_from_file_location("matrix", HERE / "build-matrix.py")
    matrix = module_from_spec(spec)
    spec.loader.exec_module(matrix)
    integration, product = matrix.INTEGRATION, matrix.SOURCE
    proof_dir = lab / "93dc2ba-build"
    build = read(proof_dir / "candidate-build.json")
    b_build = read(proof_dir / "scope-b-build.json")
    assert build["commit"] == b_build["commit"] == product
    assert build["ui"] == b_build["ui"]
    assert sha(Path(build["productExtension"]) / "background.js") == build["productWorker"]
    assert sha(Path(build["extension"]) / "background.js") == build["worker"]
    assert sha(Path(b_build["extension"]) / "background.js") == b_build["worker"]
    assert sha(Path(build["extension"]) / "ui.js") == sha(Path(build["productExtension"]) / "ui.js") == build["ui"]
    assert sha(proof_dir / "source.zip") == build["sourceArchive"]
    rollback = result_file(lab / "p06-s0-four-stages", "result.json")
    old_report = read(rollback)
    assert [row["phase"] for row in old_report["launches"]] == [
        "old-baseline", "candidate", "old-rollback", "candidate-return",
    ]
    assert [(row["workerSha256"], row["uiSha256"]) for row in old_report["launches"]] == [
        (OLD_WORKER, OLD_UI), (build["productWorker"], build["ui"]),
        (OLD_WORKER, OLD_UI), (build["productWorker"], build["ui"]),
    ]
    assert len(old_report["cases"]) == 4
    assert all(row["sourceAndCopyExact"] and not row["readsWrote"] for row in old_report["cases"])
    assert old_report["fork"]["overwriteRejected"] and old_report["abort"]["copyAbsent"]
    assert not old_report["external"] and not old_report["pageErrors"]
    targets = lab / "p06-s1-targets" / "browser-result.json"
    target_report = read(targets)
    assert (target_report["workerSha256"], target_report["uiSha256"]) == (build["productWorker"], build["ui"])
    assert not target_report["errors"] and not target_report["external"]
    assert {"ED-01", "ED-02", "ED-10", "ED-20"} <= {row["case"] for row in target_report["cases"]}
    run_dir = proof_dir / "scope-browser"
    summary = read(run_dir / "summary.json")
    assert (summary["integration"], summary["product"], summary["originalWorker"], summary["ui"]) == (
        integration, product, build["productWorker"], build["ui"],
    )
    assert len(summary["results"]) == 14 and all(row["passed"] and row["exit"] == 0 for row in summary["results"])
    evidence = HERE / "evidence-93dc2ba"
    evidence.mkdir(exist_ok=True)
    files = {"four-stages.json": rollback, "draft-targets.json": targets, "p06-summary.json": run_dir / "summary.json"}
    for row in summary["results"]:
        path = run_dir / row["file"]
        report = read(path)
        assert report["candidate"] == integration
        artifact = build["productWorker"] if row["mode"] == "product" else summary["bridgeWorker"]
        assert browser_ok(report, artifact, build["ui"]) == row["scenarios"] == row["successes"]
        files[row["file"]] = path
    joint = read(args.joint)
    assert joint["candidate"] == product
    assert browser_ok(joint, build["worker"], build["ui"]) == 5
    assert all(case["passed"] for case in joint["cases"].values())
    files["combined-workbench.json"] = args.joint
    p03_counts = {}
    for name, directory, mode, worker, count in (
        ("p03-a", "p03-a-compatible", "offline-fixture", build["worker"], 10),
        ("p03-b", "p03-b-replay", "offline-fixture", b_build["worker"], 12),
        ("p03-c", "p03-c-replay", "offline-fixture", build["worker"], 19),
        ("p03-d1", "p03-d1-replay", "offline-fixture", build["worker"], 16),
        ("p03-b-stock", "p03-b-stock", "stock", build["productWorker"], 1),
        ("p03-c-stock", "p03-c-stock", "stock", build["productWorker"], 1),
        ("p03-d1-stock", "p03-d1-stock", "stock", build["productWorker"], 3),
    ):
        path = result_file(lab / directory, "report.json")
        report = read(path)
        assert report["commit"] == product and report["mode"] == mode and not report.get("failure"), name
        assert len(report["checks"]) == count and all(check["passed"] for check in report["checks"].values()), name
        assert report["sessions"] and all(
            row["worker"] == worker and row["ui"] == build["ui"] and not row["external"] and not row["errors"]
            for row in report["sessions"]
        ), name
        files[name + ".json"] = path
        p03_counts[name] = count
    first_a = result_file(lab / "p03-a-replay", "report.json")
    failed_a = read(first_a)
    assert [key for key, result in failed_a["checks"].items() if not result["passed"]] == [
        "P03-A-history-old-output-without-trace-keeps-known-text",
    ]
    files["p03-a-first-pre-d1-test.json"] = first_a
    for path, artifact in files.items():
        copyfile(artifact, evidence / path)
    provenance = {
        "integration": integration, "product": product, "oldBaseline": OLD,
        "sourceArchiveSha256": build["sourceArchive"], "workbench": "真实 Chromium 148 与隔离合成 IndexedDB",
        "DDriveEvidence": str(lab),
        "productWorker": build["productWorker"], "ui": build["ui"],
        "localClassificationWorker": build["worker"], "localControlledClassificationWorker": b_build["worker"],
        "localExecutionWorker": summary["bridgeWorker"], "executionFixtureSha256": summary["fixtureSha256"],
        "oldWorker": OLD_WORKER, "oldUi": OLD_UI, "sourceVersion": build["version"],
        "p06": {"fourStages": len(old_report["launches"]), "legacyFixtures": len(old_report["cases"]),
                "targetChecks": len(target_report["cases"]), "suites": len(summary["results"]),
                "suiteChecks": sum(row["scenarios"] for row in summary["results"])},
        "p03": p03_counts, "combinedWorkbench": len(joint["cases"]),
    }
    (evidence / "artifact-provenance.json").write_text(
        json.dumps(provenance, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n",
    )
    (evidence / "SHA256.txt").write_text(
        "".join(f"{sha(path)}  {path.name}\n" for path in sorted(evidence.glob("*.json"))),
        encoding="utf-8", newline="\n",
    )
    subprocess.run([sys.executable, str(HERE / "build-matrix.py")], check=True)


if __name__ == "__main__":
    main()
