"""Replay immutable R02, observed defects and current R03 against actual pinned owners."""
from pathlib import Path
from io import BytesIO
import argparse
import hashlib
import json
import os
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BASE = "d075f5ebf83e23a1887d1062baecc12f3f3c5cb0"
S02 = "7e9314bf03709e67e10840bdcd463c700659fbdc"
D1 = "ec6053fd46be75c6bec06ba4e148fc126cb7bf32"
RESEARCH = "3f8535401c8d29a5f4bc64cc6a45514f9aae8c30"
PREVIOUS = "662426a103f421d110790c3d79ba3de4331ea929"
REVIEW = "1a27fdc7f2e6e6428ef65f9d0184a2bb5242a01d"
LATEST_REVIEW = "cebc2b238c2656edac6f3f655de977359042eb32"
RESEARCH_ROOT = "collaboration/specifications/s03-art-direction/portrait-first/research-first8"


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
        for dest, source in {
            "research.json": "r02/delta-01/review-delta.proposal.json",
            "authorization.json": "r02/delta-02/authorization-fixtures.proposal.json",
            "r01.json": "portrait-look-first8.proposal.json",
            "r02.json": "r02/portrait-look-r02.proposal.json",
        }.items():
            (path / dest).write_bytes(git("show", f"{RESEARCH}:{RESEARCH_ROOT}/{source}"))
        for name in ["contract.mjs", "replay.test.mjs", "replay-evidence.json", "README.md"]:
            (path / name).write_bytes(git("show", BASE + ":" + (HERE / name).relative_to(ROOT).as_posix()))
        with (path / "replay.test.mjs").open("ab") as file:
            file.write(b"\n" + (HERE / "audit/r02-counterexamples.inc.mjs").read_bytes())
        replay(path, path / "replay.test.mjs", path / "legacy.json", {"PORTRAIT_RED": str(path / "red.json")})
        assert (path / "legacy.json").read_bytes() == (path / "replay-evidence.json").read_bytes()
        prior = path / "prior"
        prior.mkdir()
        for name in ["contract.mjs", "owners.mjs", "grant-key.mjs", "r03.fixture.mjs", "r03.test.mjs"]:
            (prior / name).write_bytes(git("show", PREVIOUS + ":" + (HERE / name).relative_to(ROOT).as_posix()))
        fixed = path / "reviewed"
        fixed.mkdir()
        for name in ["owners.mjs", "contract.mjs", "grant-key.mjs", "host-authority.mjs", "r03.fixture.mjs", "r03.test.mjs", "followup.test.mjs"]:
            (fixed / name).write_bytes(git("show", REVIEW + ":" + (HERE / name).relative_to(ROOT).as_posix()))
        (prior / "followup.test.mjs").write_bytes((fixed / "followup.test.mjs").read_bytes())
        (fixed / "final-review.test.mjs").write_bytes(git("show", LATEST_REVIEW + ":" + (HERE / "final-review.test.mjs").relative_to(ROOT).as_posix()))
        replay(path, prior / "r03.test.mjs", path / "green.json", {})
        replay(path, prior / "followup.test.mjs", path / "followup-red.json", {"PORTRAIT_COUNTEREXAMPLE":"yes"})
        replay(path, fixed / "r03.test.mjs", path / "followup-regression.json", {})
        replay(path, fixed / "followup.test.mjs", path / "followup-green.json", {"PORTRAIT_COUNTEREXAMPLE":"no"})
        replay(path, HERE / "research-baseline.test.mjs", path / "research-check.json", {"PORTRAIT_RESEARCH_SHA": RESEARCH})
        replay(path, fixed / "final-review.test.mjs", path / "final-red.json", {"REVIEW_BASELINE":"yes"})
        audited = path / "cebc2b2"
        audited.mkdir()
        for name in ["owners.mjs", "contract.mjs", "grant-key.mjs", "host-authority.mjs", "r03.fixture.mjs", "r03.test.mjs", "followup.test.mjs", "final-review.test.mjs"]:
            (audited / name).write_bytes(git("show", LATEST_REVIEW + ":" + (HERE / name).relative_to(ROOT).as_posix()))
        (audited / "owner-sync.test.mjs").write_bytes((HERE / "owner-sync.test.mjs").read_bytes())
        replay(path, audited / "owner-sync.test.mjs", path / "sync-red.json", {"SYNC_BASELINE":"yes"})
        replay(path, audited / "r03.test.mjs", path / "final-regression.json", {})
        replay(path, audited / "followup.test.mjs", path / "final-followup.json", {"PORTRAIT_COUNTEREXAMPLE":"no"})
        replay(path, audited / "final-review.test.mjs", path / "final-green.json", {"REVIEW_BASELINE":"no"})
        replay(path, HERE / "r03.test.mjs", path / "current-r03.json", {})
        replay(path, HERE / "followup.test.mjs", path / "current-followup.json", {"PORTRAIT_COUNTEREXAMPLE":"no"})
        replay(path, HERE / "final-review.test.mjs", path / "current-final.json", {"REVIEW_BASELINE":"no"})
        for actual, archived in [("current-r03","final-regression"), ("current-followup","final-followup"), ("current-final","final-green")]:
            assert json.loads((path / (actual + ".json")).read_bytes()) == json.loads((path / (archived + ".json")).read_bytes()), actual
        replay(path, HERE / "owner-sync.test.mjs", path / "sync-green.json", {"SYNC_BASELINE":"no"})
        for name in ["sync-green", "sync-red", "final-green", "final-regression", "final-followup", "final-red", "red", "green", "research-check", "followup-red", "followup-green", "followup-regression"]:
            data = (path / (name + ".json")).read_bytes()
            target = HERE / "audit" / (name + ".json")
            if args.record and name.startswith("sync-"):
                target.write_bytes(data)
            elif data != target.read_bytes().replace(b"\r\n", b"\n"):
                raise SystemExit("Evidence drift: " + name)
            print(name, hashlib.sha256(data).hexdigest())
