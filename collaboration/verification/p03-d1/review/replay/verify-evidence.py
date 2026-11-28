import argparse
import hashlib
import json
import re
from pathlib import Path

REVIEW = Path(__file__).resolve().parents[1]
SHA = "93dc2ba3f39c624a601c460f892b40f306f2c070"
EVIDENCE = REVIEW / "evidence-93dc2ba"


def json_file(directory, name):
    return json.loads((directory / (name + ".json")).read_text(encoding="utf-8-sig"))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def proof_cases(name, proof, count):
    evidence = json_file(EVIDENCE, name)
    assert evidence["commit"] == SHA, name
    assert evidence["worker"] == proof["worker"] and evidence["ui"] == proof["ui"], name
    assert not (evidence["pageErrors"] or evidence["requests"] or evidence.get("failure")), name
    cases = evidence["cases"]
    assert len(cases) == count, (name, count, len(cases))
    assert all(case["pass"] for case in cases.values()), name


def validate():
    proofs = [json_file(EVIDENCE, name) for name in ("proof", "offline-proof", "regression-b-proof")]
    stock, offline, tracks = proofs
    assert all(proof["commit"] == SHA and proof["ui"] == stock["ui"] for proof in proofs)
    assert len({proof["worker"] for proof in proofs}) == len(proofs)
    for proof, name in zip(proofs, ("stock", "offline", "track-fixture")):
        actual = dict(line.split("  ", 1)[::-1] for line in (EVIDENCE / (name + "-files.sha256")).read_text().splitlines())
        assert len(actual) == 49
        assert actual["background.js"] == proof["worker"], name
        assert actual["ui.js"] == proof["ui"], name

    expected = {
        "target": 4, "long-body": 4, "stale": 2, "late-save": 1, "duplicate": 1,
        "lost-save": 1, "lost-apply": 2, "lost-copy": 3, "abort": 2, "cancel": 2,
        "locked": 1, "manual": 4, "version-rights": 2, "view-right": 3,
        "saved-receipt-copy": 5, "settled-from-lost": 3, "old-journal": 4,
    }
    for name, count in expected.items():
        proof_cases(name, offline, count)
    for name, proof, count in (
        ("stock", stock, 1), ("history", stock, 3), ("regression-a", stock, 41),
        ("regression-b", tracks, 22), ("regression-c", offline, 12),
    ):
        proof_cases(name, proof, count)

    for name, proof in (("scope-stock", stock), ("scope-validation", offline)):
        ev = json_file(EVIDENCE, name)
        assert ev["commit"] == SHA
        for session in ev["sessions"]:
            assert session["worker"] == proof["worker"] and session["ui"] == proof["ui"]
            assert not (session["external"] or session["errors"])
        checks = ev["checks"]
        assert len(checks) >= (3 if name == "scope-stock" else 15)
        assert all(row["passed"] for row in checks.values())

    for name, proof, count in (
        ("assets-stock", stock, 1), ("assets-offline", offline, 13), ("assets-archive1", stock, 1),
        ("assets-archive2", stock, 1), ("assets-archive3", stock, 1), ("regression-stock-zip", stock, 4),
        ("legacy-professional", stock, None),
    ):
        ev = json_file(EVIDENCE, name)
        assert ev["candidate"] == SHA and ev["workerDigest"] == proof["worker"] and ev["uiDigest"] == proof["ui"], name
        assert not (ev["externalRequests"] or ev["pageErrors"] or ev.get("error")), name
        if count is not None:
            assert len(ev["cases"]) == count, name
            assert all(row["passed"] for row in ev["cases"].values()), name
        else:
            assert ev["cases"]["history"]["opaquePreserved"] is True
            assert ev["cases"]["preserved"]["batches"] == 0

    for log, cases in (("full.tap", 908), ("targeted.tap", 129)):
        result = (EVIDENCE / log).read_text(encoding="utf-8-sig")
        assert re.search(rf"^# pass {cases}$", result, flags=re.M), log
        assert re.search(r"^# fail 0$", result, flags=re.M), log
        assert re.search(r"^# skipped 0$", result, flags=re.M), log

    red = json_file(REVIEW / "evidence-5a5505d", "settled-copy-receipt-red")
    assert red["commit"] == "5a5505db51fe27572c518f246bc2c7b54e2373c0"
    assert red["savedCopyReceipt"] == {"version": 2, "firstQuery": 1, "manualControl": True}
    assert sum(not case["pass"] for case in red["cases"].values()) == 1
    print(f"已核定同版指纹和绿证据，独立定向浏览器 {sum(expected.values()) + 4} 项，另按原值保留首验失败。")


def verify_manifest(regenerate):
    out = REVIEW / "SHA256.txt"
    paths = [path for path in REVIEW.rglob("*") if path.is_file() and path != out]
    entries = [f"{digest(path)}  {path.relative_to(REVIEW).as_posix()}" for path in sorted(paths)]
    contents = "\n".join(entries) + "\n"
    if regenerate:
        out.write_text(contents, encoding="utf-8", newline="\n")
    assert out.read_text(encoding="utf-8") == contents
    print(f"已复算 {len(entries)} 份归档的 SHA-256。")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--write-manifest", action="store_true")
    validate()
    verify_manifest(args.parse_args().write_manifest)
