import csv
import json
import re
import sys
from pathlib import Path

source, review = map(Path, sys.argv[1:3])
sha = sys.argv[3]
root = source / "collaboration/experience/packages/p06-draft"
spec = source / "collaboration/experience/spec"
evidence = review / "evidence-4d6d3dd"
prefix = evidence.name + "/"
def read(name):
    with name.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))
def write(name, rows):
    with (review / name).open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
def body(name):
    return json.loads((evidence/name).read_text(encoding="utf-8-sig"))
def cases(name):
    data = body(name)
    assert data.get("candidate") == sha
    assert data["workerDigest"] in {proof["original_worker"], proof["isolated_worker"]}
    assert data["uiDigest"] == proof["original_ui"] == proof["isolated_ui"]
    assert not data.get("failure") and not data["externalRequests"] and not data["pageErrors"]
    result = data["cases"]
    assert result
    for row in result.values():
        if isinstance(row, dict):
            assert row["passed"], row
        else:
            assert row is True, result

proof = body("artifacts.json")
assert proof["source"] == sha
older = body("four-goldens.json")
assert len(older["cases"]) == 4 and not older["external"] and not older["pageErrors"]
loaded = next(row for row in older["launches"] if row["phase"] == "candidate")
assert loaded["workerSha256"] == proof["original_worker"] and loaded["uiSha256"] == proof["original_ui"]
assert all(not row["readsWrote"] and row["sourceAndCopyExact"] for row in older["cases"])
s1 = body("s1-actual.json")
assert s1["workerSha256"] == proof["original_worker"] and s1["uiSha256"] == proof["original_ui"]
assert len(s1["cases"]) == 10 and not s1["external"] and not s1["errors"]

mapped = {
 "ED-01": ("B", "浏览器宿主", ["s1-actual.json", "s2.json"], "双窗同修订，先写入只一次，旧窗拒绝，未存手稿保留。"),
 "ED-02": ("B", "宿主与隔离通道", ["reverse-adopt-permissions.json", "s1-actual.json"], "同样片不串稿，迟到结果只在原稿历史，原 S5 收据可查。原稿获准显式采用，跨稿和撤权拒绝。"),
 "ED-03": ("C", "浏览器宿主与合成迟到结果", ["s2.json"], "明确清空、重开后仍为空，迟到历史只能经明确采用。"),
 "ED-04": ("C", "浏览器宿主", ["s2.json", "s3.json", "recipe-before-sync.json"], "光影手改、同源修订及兄弟段独立，旧版失败，重新采用保持手改。"),
 "ED-05": ("C", "浏览器宿主", ["s3.json", "s2.json"], "撤回两个来源到一个到零，文本发射 1→1→0，手写与其他源保留。"),
 "ED-06": ("C D", "浏览器宿主", ["s2.json", "s4.json", "s4-series.json"], "人工正常编辑，自动锁和采用锁不可绕过，显式覆盖和清空保留。"),
 "ED-07": ("C", "浏览器宿主", ["s3.json", "s2.json"], "同贡献去重，不相干同文来源保留各自归属。"),
 "ED-08": ("E", "宿主与隔离通道", ["negative.json", "retention-and-parent-final.json"], "原稿排除段持久，预检、冻结和交接均省略，其他组按自己的开关。"),
 "ED-09": ("D", "浏览器宿主", ["s4.json", "s4-ownership.json"], "双入口同案，未采用及取消零写，人工替换导演差异仍可确认原手稿。"),
 "ED-10": ("B F", "宿主与隔离通道", ["s1-actual.json", "negative.json", "s4-series.json"], "稳定镜 ID、全局继承与明确覆盖分明，旧计划与相邻镜请求拒绝。"),
 "ED-11": ("F", "宿主与隔离通道", ["retention-and-parent-final.json", "negative.json", "s1-actual.json"], "当前父作唯一底图与确切附加修改参考，旧身份图和旧层不进入，父作不符拒绝。"),
 "ED-12": ("A", "浏览器宿主及旧版往返", ["four-goldens.json"], "四个旧金样原码点和未知字段、旧任务缺 inputs 状态不变。只读不初始化。"),
 "ED-13": ("E", "宿主与隔离通道", ["initial.json", "receipt-policies.json", "idb-policy-cut.json", "catalog-atomicity.json"], "确切输入及权限变更会拒绝，历史固定在原 Job 和原尝试，新稿无回填旧历史。"),
 "ED-14": ("D G", "宿主与隔离通道", ["s1-actual.json", "s4.json", "ui.json"], "正常采用及精确撤销，重复确认和原号幂等，换权限或目标拒绝。"),
 "ED-15": ("C", "浏览器宿主", ["s2.json"], "自由全文原样，无法映射的结构、锁、排除不自动解除。"),
 "ED-16": ("E G", "宿主与隔离通道", ["ui.json", "concurrent.json", "late-cross-window.json", "withdrawal.json", "catalog-atomicity.json", "default.json", "uncheck-actual.json"], "三动作分开。合法双窗确认各一次，撤权或错误依赖无二次调用，系列一键保持阻断。"),
 "ED-17": ("E", "宿主与隔离通道", ["retention-and-parent-final.json", "negative.json", "receipt-policies.json"], "人物、样片和附加词按组开关。同次发送缺证标未知，部分历史按权限过滤。"),
 "ED-18": ("A", "浏览器宿主及旧版往返", ["four-goldens.json"], "旧→新→旧→新隔离往返、故障、显式副本和分叉保全。"),
 "ED-19": ("D", "宿主与隔离通道", ["s4.json", "receipt-policies.json", "reverse-adopt-permissions.json", "negative.json"], "正文、原执行号和历史逐目的检权。撤回历史读取权后禁止原稿采用和历史投影。"),
 "ED-20": ("B G", "宿主与隔离通道", ["s1-actual.json", "late-scope.json", "late-cross-window.json", "concurrent.json", "catalog-atomicity.json", "idb-policy-cut.json"], "中断回滚与原号找回。无关并发写可分别确认，实际读取的卡、模板或权限有变须拒绝。"),
}

ed_base = read(root / "验收矩阵.csv")
assert len(ed_base) == len(mapped) == 20 and set(mapped) == {row["编号"] for row in ed_base}
tested = {name for (_, _, names, _) in mapped.values() for name in names}
for name in sorted(tested - {"s1-actual.json", "four-goldens.json"}):
    cases(name)
ed = []
for row in ed_base:
    group, level, refs, assertion = mapped[row["编号"]]
    ed.append({**row, "A–G 场景": group, "集成复验判定": "通过", "证据层": level, "证据": " | ".join(prefix+n for n in refs), "实际观察": assertion, "集成候选 SHA": sha})
write("ED-01至20集成复验.csv", ed)
original = {row["id"]: row["status"] for path in ("acceptance.csv", "联动正反验收.csv") for row in read(spec / path)}
trace = read(root / "原验收追踪.csv")
assert len(trace) == len({row["原号"] for row in trace}) == 75
assert len([row for row in trace if row["原号"].startswith(("API-", "AG-", "X-"))]) == 15
rows = []
for row in trace:
    id_ = row["原号"]
    ed_ids = re.findall(r"ED-\d{2}", row["P06 对应组"])
    aware = bool(ed_ids)
    status = "P06 子合同同版通过，原产品状态保留" if aware else "范围外，原状态保留"
    rows.append({**row, "原矩阵状态": original[id_], "集成追踪结论": status, "关联证据": " | ".join(dict.fromkeys(prefix+name for ed_id in ed_ids for name in mapped[ed_id][2])), "集成候选 SHA": sha if aware else ""})
assert sum(bool(r["集成候选 SHA"]) for r in rows) == 24
write("原75项影响复核.csv", rows)
print("ED 20/20。原 75 项逐号对回，24 个 P06 子合同同版通过，51 个范围外保留原状态。")
