"""仅检验配置包索引与合成输入。使用 python -B 核查清单.py。"""
import csv
import json
import re
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent


def records(name):
    with (ROOT / name).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


matrix = records("验收矩阵.csv")
expected = {f"ED-{i:02d}" for i in range(1, 21)}
assert {row["编号"] for row in matrix} == expected and len(matrix) == 20
assert all(row["产品状态"] == "NOT_RUN_PRODUCT" for row in matrix)
assert all(all(row.values()) for row in matrix)
trace = records("原验收追踪.csv")
original = {row["原号"] for row in trace}
assert len(trace) == len(original) == 75
assert sum(key.startswith(("API-", "AG-", "X-")) for key in original) == 15
for row in trace:
    assert set(re.findall(r"ED-\d+", row["P06 对应组"])) <= expected
for row in matrix:
    assert set(re.findall(r"(?:P\d\d|X)-\d\d", row["原验收号"])) <= original
for path in ROOT.rglob("*.json"):
    json.loads(path.read_text(encoding="utf-8-sig"))
gold = json.loads((ROOT / "合成旧档金样.json").read_text(encoding="utf-8-sig"))
untouched, cleared, historical, other = [item["old"] for item in gold]
assert untouched["prompt"].encode().count(b"\r\n") == 3
assert cleared["prompt"] == "" and cleared["promptEdited"]
assert "inputs" not in historical
assert untouched["sourceId"] == other["sourceId"] and untouched["prompt"] != other["prompt"]
broken = []
for path in ROOT.rglob("*.md"):
    for raw in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8-sig")):
        link = unquote(raw.split("#", 1)[0].strip("<>"))
        if not link or "://" in link:
            continue
        target = path.parent / link
        if not target.exists():
            broken.append((path.name, link))
assert not broken, broken
print("索引通过：20组正反条件、75项原编号、4份合成旧档、JSON语法及本地链接。")
