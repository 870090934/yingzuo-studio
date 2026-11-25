"""Replay immutable R02, observed defects and current R03 against actual pinned owners."""
from pathlib import Path
from io import BytesIO
import argparse
import hashlib
import os
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BASE = "d075f5ebf83e23a1887d1062baecc12f3f3c5cb0"
S02 = "7e9314bf03709e67e10840bdcd463c700659fbdc"
D1 = "ec6053fd46be75c6bec06ba4e148fc126cb7bf32"
RESEARCH = "09076ee39e859c7b19020ca947a12bb837d90efc"


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def replay(work, test, log, env):
    subprocess.run(["node", "--import", "tsx", "--test", str(test)], cwd=ROOT,
                   env={**os.environ, **env, "PORTRAIT_FIXTURE_ROOT": str(work),
                        "PORTRAIT_EVIDENCE": str(log)}, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--record", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=ROOT / "node_modules") as temp:
        path = Path(temp)
        with tarfile.open(fileobj=BytesIO(git("archive", S02, "src/shared", "package.json"))) as archive:
            archive.extractall(path, filter="data")
        (path / "art.json").write_bytes(git("show", D1 + ":tests/fixtures/art-style-r3/art-style-library-d1.json"))
        (path / "research.json").write_bytes(git("show", RESEARCH + ":collaboration/specifications/s03-art-direction/portrait-first/research-first8/r02/delta-01/review-delta.proposal.json"))
        for name in ["contract.mjs", "replay.test.mjs", "replay-evidence.json", "README.md"]:
            (path / name).write_bytes(git("show", BASE + ":" + (HERE / name).relative_to(ROOT).as_posix()))
        with (path / "replay.test.mjs").open("ab") as file:
            file.write(b"\n" + (HERE / "audit/r02-counterexamples.inc.mjs").read_bytes())
        replay(path, path / "replay.test.mjs", path / "legacy.json", {"PORTRAIT_RED": str(path / "red.json")})
        assert (path / "legacy.json").read_bytes() == (path / "replay-evidence.json").read_bytes()
        replay(path, HERE / "r03.test.mjs", path / "green.json", {})
        for name in ["red", "green"]:
            data = (path / (name + ".json")).read_bytes()
            target = HERE / "audit" / (name + ".json")
            if args.record:
                target.write_bytes(data)
            elif data != target.read_bytes().replace(b"\r\n", b"\n"):
                raise SystemExit("Evidence drift: " + name)
            print(name, hashlib.sha256(data).hexdigest())
