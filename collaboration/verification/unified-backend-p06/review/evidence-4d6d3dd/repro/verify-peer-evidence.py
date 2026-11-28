from pathlib import Path
import csv
import gzip
import hashlib
import json
import re
import sys


integration_root = Path(sys.argv[1])
original_workers = [Path(argument) for argument in sys.argv[2:]]
host = integration_root / "host/evidence"
scope = integration_root / "scope/evidence-4d6d3dd"

def sha256(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

run = read(host / "run.json")
for name, expected in run["verificationFiles"].items():
    data = (host / name).read_bytes()
    assert expected in {sha256(data), sha256(data.replace(b"\r\n", b"\n"))}, name

full_tap = gzip.decompress((host / "full.tap.gz").read_bytes())
assert sha256(full_tap) == run["fullTapSha256"]
assert run["full"] == {"tests": 867, "pass": 867, "fail": 0, "cancelled": 0, "skipped": 0}
assert all(line.encode() in full_tap.splitlines() for line in ("# tests 867", "# pass 867", "# fail 0", "# skipped 0"))

for name in ("workbench.json", "director.json", "recipe.json"):
    evidence = read(host / name)
    assert not evidence["pageErrors"] and not evidence["externalRequests"]
mix = read(host / "mix.json")
assert not mix["external"] and not mix["errors"] and mix["zeroStateChangesOnReview"]

summary = read(scope / "summary.json")
assert summary["integration"] == run["source"] and summary["product"] == run["product"]
assert all(row["exit"] == 0 and row["passed"] and row["successes"] == row["scenarios"] for row in summary["results"])
for row in summary["results"]:
    evidence = read(scope / row["file"])
    expected_worker = summary["originalWorker"] if row["mode"] == "product" else summary["bridgeWorker"]
    assert evidence["candidate"] == run["source"] and evidence["workerDigest"] == expected_worker
    assert evidence["uiDigest"] == summary["ui"]
    assert not evidence["externalRequests"] and not evidence["pageErrors"]

matrix = read(scope / "matrix-validation.json")
matrix_path = integration_root / "scope/原60产品与15联动验收矩阵.csv"
assert matrix["matrixSha256"] == sha256(matrix_path.read_bytes())
with matrix_path.open(encoding="utf-8-sig", newline="") as handle:
    assert len(list(csv.DictReader(handle))) == matrix["rows"] == 75
assert matrix["originalLevels"] == {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}
assert matrix["p06Subcontracts"] == 24

comment = rb"^// [^\r\n]*node_modules/fflate/esm/browser\.js$"
prior_workers = []
for worker in original_workers:
    data = worker.read_bytes()
    canonical, substitutions = re.subn(comment, b"// [dependency]/node_modules/fflate/esm/browser.js", data, flags=re.M)
    assert substitutions == 1
    prior_workers.append({"workerSha256": sha256(data), "canonicalSha256": sha256(canonical)})
assert len({row["canonicalSha256"] for row in prior_workers}) == 1
assert prior_workers[1]["workerSha256"] == run["extensionFiles"]["background.js"]
assert prior_workers[2]["workerSha256"] == summary["originalWorker"]

print(json.dumps({
    "candidate": run["source"],
    "product": run["product"],
    "hostEvidenceHashesChecked": len(run["verificationFiles"]),
    "hostFullTapVerified": run["full"],
    "scopeSuites": len(summary["results"]),
    "scopeScenarios": sum(row["scenarios"] for row in summary["results"]),
    "scopeMatrix": matrix,
    "originalWorkerBuilds": dict(zip(("independent", "host", "scope"), prior_workers, strict=True)),
    "originalWorkerDifference": "one esbuild dependency source path comment"
}, ensure_ascii=False, indent=2))
