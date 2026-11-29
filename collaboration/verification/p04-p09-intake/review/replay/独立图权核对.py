import base64
import hashlib
import json
import sys
from pathlib import Path

folder, output = map(Path, sys.argv[1:])
fixture = json.loads((folder / "assets/fixtures.json").read_text(encoding="utf-8-sig"))
media, grants, plans = (fixture[key] for key in ("media", "grants", "plans"))
payloads = fixture["payloads"]


def digest_payload(name):
    return hashlib.sha256(base64.b64decode(payloads[name]["base64"], validate=True)).hexdigest()


def grant_valid(case):
    identity = (case["plan"], case["media"], case["purpose"], case.get("target"))
    matches = [grants[name] for name in case["grants"]
               if tuple(grants[name].get(key) for key in ("plan", "media", "purpose", "target")) == identity]
    if not matches:
        return False, "用途或目标的精确许可缺失"
    rev = max(record["revision"] for record in matches)
    latest = [record for record in matches if record["revision"] == rev]
    if len(latest) != 1 or latest[0]["state"] != "valid":
        return False, "当前最高授权不允许"
    asset = media[case["media"]]
    observed = case.get("observedMedia", asset)
    if observed != asset:
        return False, "本次媒体对象与批准快照的视角或身份不一致"
    replacement = case.get("stimulus", {}).get("replacementPayload")
    if replacement and digest_payload(replacement) != asset["contentSha256"]:
        return False, "同标识下字节已变化"
    return True, "只证明该用途许可存在，其他写入或实际执行条件另裁决"


def check(label, case, allowed):
    actual, reason = grant_valid(case)
    return {"case": label, "granted": actual, "expectedGranted": allowed,
            "passed": actual == allowed, "reason": reason}


expect = {
    2: True, 3: True, 4: True, 5: False, 6: False, 7: False, 8: False, 9: False,
    10: False, 13: True, 14: False, 19: True, 20: False, 22: False, 23: False,
    24: True, 31: False, 32: False, 34: False,
}
by_id = {c["id"]: c for c in fixture["cases"]}
assert plans["plan-a-v1"]["id"] == plans["plan-a-v2"]["id"]
assert plans["plan-a-v1"]["revision"] != plans["plan-a-v2"]["revision"]
assert digest_payload(media["local-cover"]["payload"]) == digest_payload(media["same-bytes-other-source"]["payload"])
assert media["local-cover"]["source"] != media["same-bytes-other-source"]["source"]
checks = [check(f"P09-AS-{index:02}", by_id[f"P09-AS-{index:02}"], yes) for index, yes in expect.items()]
seed = by_id["P09-AS-19"]
checks.append(check("同一草稿和修订改成另一发送槽", {**seed, "target": "different-slot"}, False))
seed = by_id["P09-AS-19"]
front = media[seed["media"]]
side = media["local-cover-side"]
assert front["contentSha256"] == side["contentSha256"] and front["source"] == side["source"]
assert front["viewId"] != side["viewId"]
checks.append(check("仅变视角，保持同素材 ID 与同字节", {**seed, "observedMedia": {**front, "viewId": side["viewId"]}}, False))
seed = by_id["P09-AS-09"]
checks.append(check("不同顺序携带授权事实不恢复撤权", {**seed, "grants": list(reversed(seed["grants"]))}, False))
assert all(by_id[cid]["expected"]["modelAttempts"] == 0 for cid in by_id)
output.write_text(json.dumps({"notice": "仅为合成权限坐标参照，未调用宿主", "checks": checks},
                             ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
assert all(row["passed"] for row in checks), checks
print(f"权限坐标参照 {len(checks)}/{len(checks)}，宿主未运行。")

