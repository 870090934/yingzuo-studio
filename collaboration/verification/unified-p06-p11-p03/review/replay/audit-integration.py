import csv
import difflib
import hashlib
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

import openpyxl

TREE, RUN, ORIGIN = map(Path, sys.argv[1:])
CURRENT = TREE / "collaboration/verification/unified-p06-p11-p03"
OLD = TREE / "collaboration/verification/unified-backend-p06"
SHA = "16b5e911c2cb02cf1a98df67f66703a47a4dc755"
PRODUCT = "93dc2ba3f39c624a601c460f892b40f306f2c070"
ORIGINAL_P06 = "0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2"
ROOT_117 = "2a818128fce998df59d28e7345040f9e88cf5593"
RUNTIME = ("src", "native", "scripts", "tests", "package.json", "package-lock.json")
ORIGIN_HASH = "28f6b8c7d32f162c91b1e46bae3af773325cc0042211f6859eac41047ad4f90c"


def git(*args):
    return subprocess.check_output(["git", "-C", str(TREE), *args], encoding="utf-8").rstrip()


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def raw_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.reader(source))


def cells(book, sheet):
    return [["" if v is None else str(v) for v in row]
            for row in book[sheet].iter_rows(values_only=True) if any(v is not None for v in row)]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_history():
    expected = rows(CURRENT / "Git祖先关系.csv")
    result = []
    for row in expected:
        source = row["完整SHA"]
        git("merge-base", "--is-ancestor", source, SHA)
        src_tree = git("rev-parse", source + ":src")
        tests_tree = git("rev-parse", source + ":tests")
        assert src_tree == row["src树"] and tests_tree == row["tests树"]
        result.append({"阶段": row["节点"], "commit": source, "src": src_tree, "tests": tests_tree})
    assert len(result) == 16 and result[-1]["commit"] == SHA
    git("merge-base", "--is-ancestor", ROOT_117, ORIGINAL_P06)
    assert not git("diff", "--name-only", PRODUCT, SHA, "--", *RUNTIME)
    git("diff", "--check", PRODUCT, SHA, "--", *RUNTIME)
    exact = {name: git("rev-parse", SHA + ":" + name) for name in RUNTIME}
    for name, object_id in exact.items():
        assert git("rev-parse", PRODUCT + ":" + name) == object_id
    lines = git("diff", "--numstat", ORIGINAL_P06, SHA, "--", *RUNTIME).splitlines()
    changes = [row.split("\t") for row in lines]
    assert [len(changes), sum(int(row[0]) for row in changes), sum(int(row[1]) for row in changes)] == [50, 2917, 650]
    return {"#117": ROOT_117, "originP06": ORIGINAL_P06, "verifiedAncestorsAndSelf": result,
            "unchangedRuntimeObjects": exact, "cumulativeFiles": 50, "insertions": 2917, "deletions": 650}


def verify_ledger():
    assert digest(ORIGIN) == ORIGIN_HASH
    original = openpyxl.load_workbook(ORIGIN, read_only=True, data_only=True)
    csv_path = CURRENT / "后端剩余任务台账.csv"
    xlsx = CURRENT / "后端剩余任务台账.xlsx"
    now = raw_rows(csv_path)
    old = raw_rows(OLD / "后端剩余任务台账.csv")
    assert len(now) == len(old) == 31
    assert cells(openpyxl.load_workbook(xlsx, read_only=True, data_only=True), "后端剩余任务") == now
    before = cells(original, "待选开发切片")
    columns = [(0,0),(1,2),(2,1),(3,6),(4,5),(5,7),(6,8),(7,9)]
    for original_row, old_row, new_row in zip(before[1:], old[1:], now[1:]):
        assert new_row[:10] == old_row
        assert all(original_row[i] == new_row[j] for i, j in columns)
        assert len(new_row) == 12 and new_row[10] and new_row[11]
    specs = TREE / "collaboration/experience/spec"
    ids = []
    for sheet, file, count in (("产品60", "acceptance.csv", 60), ("联动15", "联动正反验收.csv", 15)):
        body = cells(original, sheet)
        col = next(i for i, name in enumerate(body[0]) if name.lower() in {"编号", "原号", "id"})
        original_ids = [row[col] for row in body[1:]]
        spec_ids = [row["id"] for row in rows(specs / file)]
        assert len(original_ids) == len(spec_ids) == count
        assert set(original_ids) == set(spec_ids)
        ids.extend(original_ids)
    previous = rows(OLD / "scope/原60产品与15联动验收矩阵.csv")
    assert [row["原号"] for row in previous] == ids
    status = dict(Counter(row["整项证据等级"] for row in previous))
    assert status == {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}
    return {"originWorkbook": ORIGIN_HASH, "xlsx": digest(xlsx), "csv": digest(csv_path),
            "originalFieldsEqual": 240, "lastIntegrationFieldsEqual": 300, "rows": 30,
            "productIds": 60, "joinedIds": 15, "existingWholeRowLevels": status}


def worker_diff():
    previous = Path("D:/YingzuoStudio/verification/p03-d1-independent/candidate-93dc2ba")
    old, new = previous / "source/dist/extension", RUN / "source/dist/extension"
    a = {f.relative_to(old).as_posix(): digest(f) for f in old.rglob("*") if f.is_file()}
    b = {f.relative_to(new).as_posix(): digest(f) for f in new.rglob("*") if f.is_file()}
    assert len(a) == len(b) == 49
    changed = sorted(name for name in b if b[name] != a.get(name))
    assert changed == ["background.js"]
    old_worker = (old / "background.js").read_text(encoding="utf-8").splitlines()
    new_worker = (new / "background.js").read_text(encoding="utf-8").splitlines()
    differences = [line for line in difflib.unified_diff(old_worker, new_worker, n=0)
                   if line.startswith(("+//","-//"))]
    assert len(differences) == 2 and all("fflate/" in line for line in differences)
    normalize = lambda values: [line for line in values if not (line.startswith("// ") and "fflate/" in line)]
    assert normalize(old_worker) == normalize(new_worker)
    return {"sameBytes": 48, "candidateFileSha256": b, "previousWorker": a["background.js"],
            "newWorker": b["background.js"], "onlyDifferentLines": differences}


result = {"integration": SHA, "product": PRODUCT, "ancestry": verify_history(),
          "ledger": verify_ledger(), "artifacts": worker_diff()}
(RUN / "integration-audit.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("祖先 15/15加候选自身，原75个编号，台账30行，产品对象及49文件清单均核对。")
