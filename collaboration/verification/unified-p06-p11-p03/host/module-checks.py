"""Run the ten existing host suites from a fixed source export with installed dependencies."""
import argparse
import gzip
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

SUITES = {
    "P00": ["function-bindings", "function-settings", "provider"],
    "P02": ["overlay-state", "workbench-actions"],
    "P04": ["professional-mix", "p06-professional"],
    "P05": ["installed-agent", "p06-draft-advisory", "workbench-codex-consult"],
    "P07": ["series-final", "series-final-backup", "visual-results"],
    "P08": ["storyboard", "parallel-jobs"],
    "P09": ["template-import","template-file","recipe-precedence"],
    "P10": ["identity-purpose","asset-access","visual-inputs"],
    "P12": ["recipe-topology", "recipe-precedence", "preparation-jobs"],
    "P13": ["visual-inputs", "visual-inputs-jobs", "identity-purpose", "requirements-jobs"],
}

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
if args.source.resolve().drive.lower() != "d:" or args.output.resolve().drive.lower() != "d:":
    parser.error("Source and results must be on D:")
args.output.mkdir(parents=True, exist_ok=False)
results = {}
for module, suites in SUITES.items():
    temp = (args.output / ("tmp-" + module)).resolve()
    temp.mkdir()
    command = [shutil.which("node"), "--import", "tsx", "--test", "--test-reporter=tap",
               "--test-concurrency=1", *["tests/" + name + ".test.ts" for name in suites]]
    child = subprocess.run(command, cwd=args.source, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           env={**os.environ, "TEMP": str(temp), "TMP": str(temp), "TMPDIR": str(temp)})
    (args.output / (module + ".tap.gz")).write_bytes(gzip.compress(child.stdout, mtime=0))
    output = child.stdout.decode("utf-8", errors="replace")
    counts = {key: int(n) for key, n in re.findall(r"^# (pass|fail|skipped|cancelled|tests) (\d+)", output, re.M)}
    results[module] = {"code":child.returncode, "suites":suites, "counts":counts,
                       "cases":re.findall(r"^# Subtest: (.+)$", output, re.M)}
    (args.output / "modules.json").write_text(json.dumps(results, ensure_ascii=False, indent=2)+"\n",encoding="utf-8")
sys.exit(any(row["code"] or row["counts"].get("tests",0) == 0 or row["counts"].get("pass") != row["counts"]["tests"] for row in results.values()))
