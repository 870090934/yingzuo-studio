import csv
import hashlib
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

TREE = Path(sys.argv[1])
ROOT = TREE / "collaboration/verification"
REVIEW = ROOT / "unified-p06-p11-p03/review"
EVIDENCE = REVIEW / "evidence-16b5e91"
SHA = "16b5e911c2cb02cf1a98df67f66703a47a4dc755"
ED = {
 1: ["s1", "p06-product-s6-s2-workbench"],
 2: ["s1", "p06-bridge-s5-cross-draft-late-reverse"],
 3: ["p06-product-s6-s2-workbench"],
 4: ["p06-product-s6-s2-workbench", "p06-product-s3-scope-live"],
 5: ["p06-product-s3-scope-live", "p06-product-s6-s2-workbench"],
 6: ["p06-product-s6-s2-workbench", "p06-product-s4-series-impact"],
 7: ["p06-product-s3-scope-live"],
 8: ["p06-extra-negative-boundaries", "p06-extra-retention-and-exact-parent"],
 9: ["p06-product-s4-director-live", "p06-product-s4-series-impact"],
 10: ["s1", "p06-bridge-s5-series-and-processing", "p06-product-s4-series-impact"],
 11: ["p06-extra-retention-and-exact-parent", "p06-extra-negative-boundaries"],
 12: ["s0"],
 13: ["p06-extra-initial-browser", "p06-bridge-s6-catalog-guards", "p06-extra-idb-policy-cut"],
 14: ["s1", "p06-product-s4-director-live", "d1-manual"],
 15: ["p06-product-s6-s2-workbench"],
 16: ["p06-extra-ui-three-buttons", "p06-bridge-execution-checkbox", "p06-extra-late-concurrent-completion"],
 17: ["p06-extra-retention-and-exact-parent", "p06-extra-negative-boundaries", "p06-product-s3-scope-identity"],
 18: ["s0"],
 19: ["p06-product-s4-director-live", "p06-bridge-s5-receipt-policy-revision", "p06-extra-idb-policy-cut"],
 20: ["s1", "p06-extra-late-scope", "p06-extra-idb-policy-cut", "d1-abort"]
}
EXTRA = {
 "P03-01": ("原三个执行动作与分类配置打开零派发", ["p06-extra-ui-three-buttons","p03-a"]),
 "P03-02": ("四来源及整体只一条，十类三模式按原允许范围", ["p03-a","p03-d1-assets-offline"]),
 "P03-03": ("分轨、拒绝错重试、保留成功图和计量边界", ["p03-b-offline","p03-b-pending-cancel","p03-b-retry-fails"]),
 "P03-04": ("分类三动作、整体版本及历史，撤权和后继保护", ["p03-c","d1-scope","d1-saved-receipt-copy","d1-view-right"]),
 "P05-02": ("导演目录限域与查看权刷新", ["g01-ui","p06-product-s4-director-live"]),
 "P07-03": ("归档关系、同号错尝试、正式片及原引用闭包", ["l2","l2-mixed","l1-mixed"]),
 "P09-02": ("没有普通挂载权的分类资产拒绝；保留方案库全功能范围", ["l1-look","g01-ui"]),
 "P10-01": ("人物/样片选择独立，选中人物卡修改使旧票失效", ["p06-product-s3-scope-identity","p06-bridge-s6-catalog-guards"]),
 "P11-01": ("职能目录、分类缩略图与读范围；原 UI 焦点范围另有约定", ["g01-ui","l1-look"]),
 "P11-02": ("回收、恢复、真实字节及给定用途授权不合并", ["l2","l1-recycle","joint-retention"]),
 "P11-03": ("真实混批、七表原子回滚、持久引用清理保护", ["l1-mixed","l2","g01-g03"]),
 "X-01": ("原执行依赖与分类图文原尝试按各自绑定", ["p06-extra-ui-three-buttons","p03-b-offline","p03-b-pending-cancel"]),
 "X-02": ("专业参数显式采用，原操作号及后继保护", ["p06-product-s3-scope-live","p06-product-s4-director-live","p03-c","d1-manual"]),
 "X-04": ("人物和资产读取限域，真实图与用途分开；焦点等未扩", ["g01-ui","l1-look","p06-product-s3-scope-identity"]),
 "X-05": ("S0 回退、S5 明确图与掩码，原图及历史闭包", ["s0","p06-extra-retention-and-exact-parent","l2","joint-retention"])
}

def csv_rows(path):
    with path.open(newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def write_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

def ref(names):
    out = []
    for name in dict.fromkeys(names):
        path = EVIDENCE / "browser" / (name + ".json")
        assert path.exists(), str(path)
        out.append(path.relative_to(REVIEW).as_posix())
    return " | ".join(out)

legacy = ROOT / "unified-backend-p06/scope/原60产品与15联动验收矩阵.csv"
out = []
for old in csv_rows(legacy):
    id = old["原号"]
    ed = old["P06 对应 ED"]
    keys = []
    if ed:
        keys = [key for num in ed.replace("、", " ").split() for key in ED[int(num.removeprefix("ED-"))]]
    summary, extra_keys = EXTRA.get(id, ("", []))
    updated = bool(ed or summary)
    out.append({**old, "P06 当前同源取证": ref(keys), "P11/P03 本轮实证子合同": summary,
        "P11/P03/交叉证据": ref(extra_keys), "本轮独审": "离线子合同通过，整项等级沿原记录" if updated else "原结论保留",
        "本次候选 SHA": SHA if updated else ""})
assert Counter(row["矩阵"] for row in out) == {"产品60": 60, "联动15": 15}
assert Counter(row["整项证据等级"] for row in out) == {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}
write_csv(REVIEW / "原75项同源影响.csv", out)

old_ed = ROOT / "p06-s6/review/ED-01至20同源终验.csv"
new_ed = [{**old, "本轮同版独审": "通过，隔离离线",
           "本轮证据": ref(ED[int(old["编号"].removeprefix("ED-"))]), "当前候选 SHA": SHA}
          for old in csv_rows(old_ed)]
assert len(new_ed) == 20
write_csv(REVIEW / "P06-S0至S6同源验收.csv", new_ed)

candidate_dir = REVIEW.parent
manifests = [candidate_dir / x / "SHA256.txt"
             for x in ("host/evidence-16b5e91", "assets/evidence-16b5e91", "professional")]
if (candidate_dir / "scope/evidence-93dc2ba/SHA256.txt").exists():
    manifests.append(candidate_dir / "scope/evidence-93dc2ba/SHA256.txt")
peers = {}
checkout_line_endings = []
for manifest in manifests:
    root = manifest.parent
    lines = manifest.read_text(encoding="utf-8-sig").splitlines()
    assert lines
    count = 0
    for line in lines:
        if not line.strip():
            continue
        expected, name = line.split("  ", 1)
        path = root / name
        live_bytes = path.read_bytes()
        live = hashlib.sha256(live_bytes).hexdigest()
        relative = path.relative_to(TREE).as_posix()
        # Validate staged evidence by Git object when present; some reports are still in peer review.
        raw = subprocess.run(["git", "-C", str(TREE), "show", "HEAD:" + relative],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if raw.returncode == 0:
            assert hashlib.sha256(raw.stdout).hexdigest() == expected, relative
        if live != expected:
            assert raw.returncode == 0 and live_bytes.replace(bytes([13, 10]), bytes([10])) == raw.stdout.replace(bytes([13, 10]), bytes([10])), (relative, live, expected)
            checkout_line_endings.append(relative)
        count += 1
    peers[root.relative_to(candidate_dir).as_posix()] = count
evidence = {"candidate": SHA, "verifiedPeerManifestEntries": peers, "checkoutLineEndingOnly": checkout_line_endings,
            "independentUpdatedSubcontracts": sum(bool(row["本次候选 SHA"]) for row in out),
            "unchangedWholeRowCounts": {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}}
(EVIDENCE / "matrix-peer-check.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(evidence, ensure_ascii=False, indent=2))



scope = candidate_dir / "scope"
provided = csv_rows(scope / "原60产品与15联动验收矩阵.csv")
baseline = csv_rows(legacy)
assert len(provided) == len(baseline) == 75
for now, before in zip(provided, baseline):
    assert all(now[key] == val for key, val in before.items()), now["原号"]
    assert now["统一候选旧整项状态"] == before["整项证据等级"]
    if now["统一候选证据"]:
        assert now["统一候选SHA"] == SHA
        assert now["统一产品SHA"] == "93dc2ba3f39c624a601c460f892b40f306f2c070"
        assert all((scope / file).is_file() for file in now["统一候选证据"].split(" | "))
assert sum(bool(row["统一候选证据"]) for row in provided) == 43
validation = json.loads((scope / "matrix-validation.json").read_text(encoding="utf-8-sig"))
assert validation["matrixSha256"] == hashlib.sha256((scope / "原60产品与15联动验收矩阵.csv").read_bytes()).hexdigest()
evidence["verifiedConsolidatedRows"] = len(provided)
evidence["consolidatedFreshVsHistorical"] = [43, 32]
(EVIDENCE / "matrix-peer-check.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

