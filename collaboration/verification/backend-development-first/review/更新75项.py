import argparse
import csv
import hashlib
import io
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

BASE = "47725967fb2facc2d418dba2472e5e7a5cdea686"
BASE_MATRIX = "collaboration/verification/unified-p06-p11-p03/scope/原60产品与15联动验收矩阵.csv"
RESULTS = {"PASS", "PARTIAL", "BLOCKED", "NOT_RUN"}


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def baseline(repo):
    def rows(path):
        data = git(repo, "show", f"{BASE}:{path}").decode("utf-8-sig")
        return list(csv.DictReader(io.StringIO(data)))

    old = rows(BASE_MATRIX)
    spec = "collaboration/experience/spec/"
    ref = {"产品60": rows(spec + "acceptance.csv"), "联动15": rows(spec + "联动正反验收.csv")}
    for section, original in ref.items():
        ids = [row["原号"] for row in old if row["矩阵"] == section]
        assert len(ids) == len(set(ids)) == len(original)
        assert set(ids) == {row["id"] for row in original}
    assert Counter(row["矩阵"] for row in old) == {"产品60": 60, "联动15": 15}
    assert Counter(row["整项证据等级"] for row in old) == {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}
    return old


def dump(data, output):
    output.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def new_rows(old, revision):
    return {"candidate": revision, "rows": [
        {"id": row["原号"], "status": "NOT_RUN", "scope": "none",
         "entry": "", "positive": "", "negative": "", "remaining": "", "evidence": []}
        for row in old
    ]}


def file_under(output, key):
    path = (output / key).resolve()
    assert not Path(key).is_absolute() and path.is_relative_to(output), key
    assert path.is_file(), key
    return path


def stamped_files(output, revision):
    indexed = {}
    for index in sorted(output.glob("evidence-*.json")):
        data = load(index)
        assert data["candidate"] == revision, index
        for path, expected in data["files"].items():
            file = file_under(output, path)
            digest = hashlib.sha256(file.read_bytes()).hexdigest()
            assert digest == expected, file
            indexed[path] = indexed.get(path, set()) | {data["mode"]}
    return indexed


def checked_rows(old, supplied, output, revision):
    assert supplied["candidate"] == revision, "结果与固定候选不同"
    checked = supplied["rows"]
    by_id = {result["id"]: result for result in checked}
    assert len(checked) == len(by_id) == len(old) == 75 and set(by_id) == {row["原号"] for row in old}
    indexed = stamped_files(output, revision)
    result = []
    for historical in old:
        claim = by_id[historical["原号"]]
        status, scope, evidence = (claim[key] for key in ("status", "scope", "evidence"))
        assert status in RESULTS and scope in {"none", "partial", "full"}, claim["id"]
        assert isinstance(evidence, list) and len(set(evidence)) == len(evidence), claim["id"]
        for item in evidence:
            file_under(output, item)
            assert item in indexed, f"缺同版取证记录 {item}"
        if status == "PASS":
            assert scope == "full" and evidence and all(claim[k].strip() for k in ("entry", "positive", "negative")), claim["id"]
            assert any(indexed[item] & {"isolated-browser", "same-source-product-io"} for item in evidence), f"缺实际入口证据 {claim['id']}"
        if status == "PARTIAL":
            assert scope == "partial" and evidence and claim["entry"].strip() and claim["remaining"].strip(), claim["id"]
            assert claim["positive"].strip() or claim["negative"].strip(), claim["id"]
        if status == "BLOCKED":
            assert scope != "full" and claim["remaining"].strip(), claim["id"]
        if status == "NOT_RUN":
            assert scope == "none" and not evidence and not claim["positive"].strip() and not claim["negative"].strip(), claim["id"]
        result.append({**historical, "本轮固定候选": revision, "本轮结论": status, "本轮覆盖层级": scope,
                       "实际入口": claim["entry"], "正例实际": claim["positive"], "反例实际": claim["negative"],
                       "本轮同版证据": " | ".join(evidence), "待验或阻塞": claim["remaining"]})
    return result


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=("seed", "render"))
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assert re.fullmatch(r"[a-f0-9]{40}", args.revision)
    actual = git(args.repo, "rev-parse", f"{args.revision}^{{commit}}").decode().strip()
    assert actual == args.revision
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    old = baseline(args.repo)
    staging = output / "row-updates.json"
    if args.phase == "seed":
        if staging.exists():
            assert load(staging)["candidate"] == args.revision
        else:
            dump(new_rows(old, args.revision), staging)
        print("原 60＋15 已按固定台账生成，未填取证结论")
        return
    rendered = checked_rows(old, load(staging), output, args.revision)
    with (output / "原75项同源集中验收.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rendered[0]))
        writer.writeheader()
        writer.writerows(rendered)
    print(json.dumps({"candidate": args.revision, "historical": {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7},
                      "new": dict(Counter(row["本轮结论"] for row in rendered))}, ensure_ascii=False))


if __name__ == "__main__":
    run()
