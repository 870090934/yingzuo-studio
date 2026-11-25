"""Run in the P0-based checkout with Node 24 and npm ci; never use installed extension data."""
from io import BytesIO
from pathlib import Path
import os
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
S02 = "7e9314bf03709e67e10840bdcd463c700659fbdc"
D1 = "ec6053fd46be75c6bec06ba4e148fc126cb7bf32"

def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=ROOT / "node_modules") as work:
        path = Path(work)
        with tarfile.open(fileobj=BytesIO(git("archive", S02, "src/shared", "package.json"))) as archive:
            archive.extractall(path, filter="data")
        (path / "art.json").write_bytes(git("show", D1 + ":tests/fixtures/art-style-r3/art-style-library-d1.json"))
        result = path / "observed.json"
        subprocess.run(["node", "--import", "tsx", "--test", str(HERE / "replay.test.mjs")],
                       cwd=ROOT, env={**os.environ, "PORTRAIT_FIXTURE_ROOT": work,
                                      "PORTRAIT_EVIDENCE": str(result)}, check=True)
        actual = result.read_text(encoding="utf-8")
        if destination := os.getenv("PORTRAIT_EVIDENCE"):
            Path(destination).write_text(actual, encoding="utf-8", newline="\n")
        elif actual != (HERE / "replay-evidence.json").read_text(encoding="utf-8"):
            raise SystemExit("Replay output differs from the reviewed evidence")
