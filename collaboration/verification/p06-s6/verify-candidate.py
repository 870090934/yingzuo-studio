"""Run from an isolated archive of the approved product SHA. All temporary data goes under --out."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, required=True)
parser.add_argument("--repository", type=Path, required=True)
parser.add_argument("--sha", required=True)
parser.add_argument("--old-extension", type=Path, required=True)
parser.add_argument("--out", type=Path, required=True)
args = parser.parse_args()
source = args.source.resolve()
out = args.out.resolve()
old = args.old_extension.resolve()
if out.drive.lower() != "d:" or source.drive.lower() != "d:" or out.is_relative_to(source):
    raise ValueError("Use separate source and evidence directories on D:")
out.mkdir(parents=True, exist_ok=False)
if not (old / "manifest.json").is_file():
    raise ValueError("Missing S0 baseline extension")
env = os.environ.copy()
env["PYTHONDONTWRITEBYTECODE"] = "1"
for key in ("CHROMIUM_PATH", "PLAYWRIGHT_CORE"):
    if not Path(env[key]).exists():
        raise ValueError(key)
def git(*cmd):
    return subprocess.check_output(["git", "-C", str(args.repository), *cmd])
sha = git("rev-parse", "--verify", args.sha + "^{commit}").decode().strip()
if sha != args.sha:
    raise ValueError("Supply the full approved commit")
paths = git("ls-tree", "-r", "-z", sha, "--", "src", "scripts", "tests", "package.json", "package-lock.json", "tsconfig.json").split(b"\0")
count = 0
line_endings = []
for row in filter(None, paths):
    info, name = row.split(b"\t", 1)
    data = (source / name.decode()).read_bytes()
    expected = info.split()[2].decode()
    def blob_id(content):
        return hashlib.sha1(b"blob " + str(len(content)).encode() + b"\0" + content).hexdigest()
    if blob_id(data) != expected:
        if b"\0" in data or blob_id(data.replace(b"\r\n", b"\n")) != expected:
            raise ValueError(f"Source differs from {sha}: {name.decode()}")
        line_endings.append(name.decode())
    count += 1
report = {"product": sha, "checkedSourceFiles": count, "gitTextEolConversions": line_endings, "runs": []}
def save():
    (out / "run.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
def run(name, command):
    temp = out / ("tmp-" + name)
    temp.mkdir()
    child = {**env, "TEMP": str(temp), "TMP": str(temp), "TMPDIR": str(temp), "npm_config_cache": str(temp / "npm")}
    started = time.monotonic()
    log = out / (name + ".log")
    with log.open("wb") as stream:
        result = subprocess.run(command, cwd=source, env=child, stdout=stream, stderr=subprocess.STDOUT)
    report["runs"].append({"name": name, "code": result.returncode, "seconds": round(time.monotonic()-started, 2),
                           "log": log.name, "sha256": hashlib.sha256(log.read_bytes()).hexdigest()})
    save()
    return result.returncode == 0

npm = shutil.which("npm.cmd")
if not run("typecheck", [npm, "run", "check"]) or not run("build", [npm, "run", "build"]):
    sys.exit(1)
extension = source / "dist/extension"
report["extensionFiles"] = {p.relative_to(extension).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                            for p in sorted(extension.rglob("*")) if p.is_file()}
save()
node = shutil.which("node")
tests = [str(p.relative_to(source)) for p in sorted((source / "tests").glob("p06-*.test.ts"))]
run("p06", [node, "--import", "tsx", "--test", "--test-concurrency=1", "--test-reporter=tap", *tests])
run("full", [node, "--import", "tsx", "--test", "--test-concurrency=1", "--test-reporter=tap", "tests/*.test.ts"])
for stage in range(6):
    name = "s" + str(stage)
    entry = source / "collaboration/verification" / ("p06-" + name) / "browser.mjs"
    argv = [str(old)] if stage == 0 else []
    run(name, [node, str(entry), *argv, str(extension), str(out / ("browser-" + name))])
sys.exit(any(r["code"] for r in report["runs"]))
