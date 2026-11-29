import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
manifest = root / "SHA256.txt"
before = root / "evidence-6d6bcbb"
after = root / "evidence-ec8c828"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


tree = read_json(after / "git-evidence.json")
assert tree["review"] == "ec8c8286e6e9dc46c4b551123d28b30c6e861bfb"
assert len(tree["checkedFiles"]) == 31
orig = read_json(before / "independent-scope.json")
assert len(orig) == 6 and sum(row["passed"] for row in orig) == 3
tests = {"independent-scope.json": 6, "independent-shape.json": 20}
for name, count in tests.items():
    rows = read_json(after / name)
    assert len(rows) == count and all(item["passed"] for item in rows), name
assets = read_json(after / "independent-media.json")["checks"]
assert len(assets) == 22 and all(item["passed"] for item in assets)
assert read_json(after / "assets.json")["fixtureCases"] == 34
assert read_json(after / "scope.json")["fixtures"] == 36
assert "36/36" in (after / "host.txt").read_text(encoding="utf-8-sig")
assert "# pass 39" in next((root / "evidence-4772596").glob("*.tap")).read_text(encoding="utf-8-sig")
with (root / "分片准入矩阵.csv").open(encoding="utf-8-sig", newline="") as stream:
    rows = list(csv.DictReader(stream))
    assert [item["分片"] for item in rows] == [f"B49-{i:02}" for i in range(1, 9)]
for document in root.glob("*.md"):
    for link in re.findall(r"\]\(([^)]+)\)", document.read_text(encoding="utf-8-sig")):
        if not link.startswith(("http:", "https:", "#")) and link != manifest.name:
            assert (root / link.split("#", 1)[0]).exists(), (document.name, link)

files = sorted(path for path in root.rglob("*") if path.is_file() and path != manifest)
data = "".join(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.relative_to(root).as_posix()}\n" for path in files).encode()
parser = argparse.ArgumentParser()
parser.add_argument("--write", action="store_true")
if parser.parse_args().write:
    manifest.write_bytes(data)
assert manifest.read_bytes() == data
print(f"{len(files)} 个文件的 SHA-256、固定提交和复审结果通过")
