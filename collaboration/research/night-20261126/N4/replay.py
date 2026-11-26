"""离线研究重放。运行时只读取固定 Git 对象；产物写入指定输出目录。"""
import argparse
import csv
import hashlib
import io
import json
import subprocess
from collections import Counter
from pathlib import Path

from pairs import PAIRS

ROOT = Path(__file__).resolve().parent
BASE = "1fb343f3b7f1e7a120f19ea91281453c54169df5"
PACK = "397caba527ed6292c025d077a9ddbbd24eac5792"
A = "97a38039cca8e92d614f3f6b02f11b14289300d0"
M = "1a42274b1c38973d41b35f1beb02bb4dfd8bdd20"
N2 = "b64b4f3cd01f5d0bd37691147b3414979561328a"
PD = "collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126/06_N4_PRE_FLIGHT_DIAGNOSTICS/"
AD = "collaboration/verification/night-20261126-A/evidence/"
sources = {}


def blob(commit, name):
    raw = subprocess.check_output(["git", "cat-file", "blob", commit + ":" + name], cwd=ROOT)
    sources[commit + ":" + name] = hashlib.sha256(raw).hexdigest()
    return raw.decode("utf-8-sig")


def verify(condition, message):
    if not condition:
        raise ValueError(message)


def dump(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))


def extras(reverse, transactions):
    # 检验限定本轮作用域的读操作；不会构造扩展或调用通道。
    saved = {"revision": 6, "locks": {"card-A": ["hair"]}, "selected": [], "draft": {"hair": "黑发"},
             "jobs": ["job-18"], "warnings": ["PF16"]}
    original = json.dumps(saved, sort_keys=True)
    active_locks = [lock for card in saved["selected"] for lock in saved["locks"].get(card, [])]
    scope_a, scope_b = ("A", "shot1", "发型"), ("B", "shot1", "发型")
    read = {"issues": list(saved["warnings"]), "revision": saved["revision"]}
    local_ignore = set(read["issues"])
    def evidence_level(has_target, suspicion):
        if not has_target:
            return "CONFIRM" if suspicion else "UNKNOWN"
        return "OWNER_VALIDATION"
    rows = [
        ({"selected": [], "storedLock": "card-A/hair"}, not active_locks, "NONE"),
        ({"left": scope_a, "right": scope_b}, scope_a != scope_b, "NONE"),
        ({"regions": ["背景/终稿", "人物/终稿"]}, not PAIRS["PF18"].predicate("背景/终稿", "人物/终稿"), "NONE"),
        ({"shown": 5, "now": 6, "newPreview": 6}, reverse["staleRejected"] and
         PAIRS["PF04"].predicate(5, 6) and not PAIRS["PF04"].predicate(6, 6), "BLOCK → 重新预览"),
        ({"readResult": read}, read["issues"] is not saved["warnings"] and original == json.dumps(saved, sort_keys=True), "READ_ONLY"),
        ({"target": None, "suspected": True}, evidence_level(False, True) == "CONFIRM" and evidence_level(False, False) == "UNKNOWN", "CONFIRM"),
        ({"ignoredForView": sorted(local_ignore)}, not (set(read["issues"]) - local_ignore) and saved["warnings"] == ["PF16"], "WARN 本轮收起"),
        ({"transaction": transactions[0]}, transactions[0]["originalNativeIdQueried"] and
         transactions[0]["submitCalls"] == transactions[0]["shots"] == transactions[0]["works"] == 9 and
         transactions[1]["receiptStillReadable"], "原任务核对"),
    ]
    verify(original == json.dumps(saved, sort_keys=True), "研究查询改变了输入")
    return rows


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    rules = {r["ruleId"]: r for r in json.loads(blob(PACK, PD + "diagnostic_rule_candidates_v1_2.json"))}
    fixtures = json.loads(blob(PACK, PD + "diagnostic_fixtures_v1_2.json"))["cases"]
    contract = json.loads(blob(PACK, PD + "diagnostic_agent_contract.json"))
    with (ROOT / "coverage.tsv").open(encoding="utf-8-sig") as f:
        coverage = {r["rule"]: r for r in csv.DictReader(f, delimiter="\t")}
    verify(len(rules) == len(coverage) == len(PAIRS) == 24 and rules.keys() == coverage.keys() == PAIRS.keys(), "24 条规则未对齐")
    verify(len({c["id"] for c in fixtures}) == len(fixtures) == 56, "案例缺失或重复")
    for row in coverage.values():
        name, symbol = row["code"].split("#")
        verify(symbol in blob(BASE, name), row["code"])
    a = json.loads(blob(A, AD + "probe.json"))
    reverse = json.loads(blob(A, AD + "verify-professional-reverse.log"))
    transactions = [json.loads(line) for line in blob(A, AD + "transactions.log").splitlines() if line.strip()]
    m = next(x for x in json.loads(blob(M, "collaboration/research/night-20261126/M/evidence/combination-chromium.json"))["cases"] if x["caseId"] == "M13")
    n = {x["caseId"]: x for x in json.loads(blob(N2, "collaboration/research/YZ-NIGHT-20261126/N2/results.json"))}
    cross = extras(reverse, transactions)
    matrix = []
    for c in fixtures:
        cid = c["id"]
        rid = c.get("ruleId")
        if rid:
            pair = PAIRS[rid]
            positive = cid.endswith("-P")
            args = pair.positive if positive else pair.negative
            verify(len(pair.fields.split()) == len(args), rid + " 输入字段不符")
            result = rules[rid]["v1_2_level"] if pair.predicate(*args) else "NONE"
            expected = c["expectedLevel"] if positive else "NONE"
            verify(result == expected, cid)
            inputs = dict(zip(pair.fields.split(), args))
            support = coverage[rid]["support"]
            boundary = coverage[rid]["boundary"]
        else:
            inputs, ok, result = cross[int(cid[4:]) - 1]
            verify(ok, cid)
            support = {"N4-X3": "A12/A13", "N4-X4": "A21", "N4-X8": "A19/A29"}.get(cid, "研究夹具")
            boundary = "仅校验列出的输入；关系证据不能概括宿主其他路径"
        verify(c["expectedAutoApply"] is False and c["actualStatus"] == "NOT_RUN", cid)
        matrix.append({"id": cid, "scenario": c["scenario"], "inputs": inputs, "offlineActual": result,
                       "sourceExpectation": c.get("expected", c.get("expectedLevel")), "relatedEvidence": support,
                       "coverageBoundary": boundary, "productUnifiedDiagnostic": "NOT_RUN"})
    dump(out / "cases.json", matrix)
    from examples import examples
    envelopes = examples(a, m, n, reverse, coverage)
    for entry in envelopes:
        for issue in entry["issues"]:
            verify(set(contract["issueFields"]) == set(issue) and issue["autoApply"] is False, "契约字段不符")
            verify(issue["level"] in {"BLOCK", "CONFIRM", "WARN"} and issue["ruleId"] in rules, "等级或规则不符")
    dump(out / "examples.json", envelopes)
    dump(out / "sources.json", dict(sorted(sources.items())))
    print(f"{len(coverage)} rules {dict(Counter(r['coverage'] for r in coverage.values()))}; {len(matrix)} offline checks; {len(envelopes)} verified-evidence examples")
    for path in sorted(out.glob("*.json")):
        print(hashlib.sha256(path.read_bytes()).hexdigest(), path.name)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=ROOT / "evidence")
    main(ap.parse_args().out)
