"""Join the historical workbook and verified P06 evidence without changing original states."""

import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re

from openpyxl import load_workbook


INTEGRATION = "4d6d3dd8b1ac556dd9c3ee23202b52fda56fb613"
PRODUCT = "31351a7de0aeb8652dac9d379c00729428c357ee"
FOCUS = ("P00", "P02", "P04", "P05", "P07", "P08", "P12", "P13")
HISTORY_FIELDS = (
    "动作/正例", "反例（联动）", "原验收目标", "bdd5557 证据等级", "已验范围",
    "原剩余条件（结合增量阅读）", "最新版联动规格状态", "后续增量/验收边界",
    "证据指针", "负责岗（跨域见总表）",
)
ROW_FIELDS = (
    "原号", "矩阵", "原模块", "验收范围", *HISTORY_FIELDS, "历史固定来源", "历史表位置",
    "原矩阵状态", "整项证据等级", "P06 对应 ED", "本轮集成专项判定",
    "本轮专项证据", "既有 S6 专项证据", "集成 SHA", "产品 SHA",
)

# Each linked group points at the integrated branch's narrow browser evidence.
# The original S6 artifact list remains separate since it contains additional, stronger probes.
FRESH = {
    "01": ("draft-targets", "product-s6-s2-workbench"),
    "02": ("draft-targets", "bridge-s5-cross-draft-late-reverse"),
    "03": ("product-s6-s2-workbench",),
    "04": ("product-s6-s2-workbench", "product-s3-scope-live"),
    "05": ("product-s6-s2-workbench", "product-s3-scope-live"),
    "06": ("product-s6-s2-workbench", "product-s4-director-live", "product-s4-series-impact"),
    "07": ("product-s3-scope-live",),
    "08": ("product-s6-s2-workbench", "bridge-s5-execution-live"),
    "09": ("product-s4-director-live", "product-s4-series-impact"),
    "10": ("draft-targets", "bridge-s5-series-and-processing"),
    "11": ("bridge-s5-series-and-processing",),
    "12": ("four-stages",),
    "13": ("bridge-s5-execution-live", "bridge-s5-bytes-and-attempt", "bridge-s6-catalog-guards"),
    "14": ("product-s4-director-live",),
    "15": ("product-s6-s2-workbench",),
    "16": ("product-s5-ui-confirm", "bridge-s5-ui-confirm", "bridge-s5-series-and-processing", "bridge-execution-checkbox"),
    "17": ("product-s3-scope-identity", "bridge-s5-execution-live"),
    "18": ("four-stages",),
    "19": ("product-s4-director-live", "bridge-s5-receipt-policy-revision", "bridge-s5-bytes-and-attempt"),
    "20": ("draft-targets", "bridge-s5-ui-confirm", "bridge-s6-catalog-guards"),
}


def load_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def json_file(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def relative_links(value, root):
    links = value.split(" | ") if value else []
    assert all((root / link).is_file() for link in links), links
    return " | ".join(f"../../p06-s6/review/{link}" for link in links)


def prepare_evidence(scope):
    directory = scope / "evidence-4d6d3dd"
    summary = json_file(directory / "summary.json")
    assert (summary["integration"], summary["product"]) == (INTEGRATION, PRODUCT)
    assert all(row["passed"] for row in summary["results"])
    fresh = {row["name"]: row["file"] for row in summary["results"]}
    fresh.update({"four-stages": "four-stages.json", "draft-targets": "draft-targets.json"})
    rollback = json_file(directory / fresh["four-stages"])
    assert [row["phase"] for row in rollback["launches"]] == [
        "old-baseline", "candidate", "old-rollback", "candidate-return",
    ]
    assert len(rollback["cases"]) == 4
    assert all(row["sourceAndCopyExact"] and not row["readsWrote"] for row in rollback["cases"])
    assert rollback["fork"]["overwriteRejected"] and rollback["abort"]["copyAbsent"]
    assert not rollback["external"] and not rollback["pageErrors"]
    draft = json_file(directory / fresh["draft-targets"])
    assert not draft["external"] and not draft["errors"]
    assert {"ED-01", "ED-02", "ED-10", "ED-20"} <= {row["case"] for row in draft["cases"]}
    for row in summary["results"]:
        assert json_file(directory / row["file"])["candidate"] == INTEGRATION
    return {key: f"evidence-4d6d3dd/{name}" for key, name in fresh.items()}


def prepare_rows(workbook, scope):
    prior_root = scope.parents[1] / "p06-s6" / "review"
    prior_rows = load_csv(prior_root / "原75项影响终验.csv")
    prior = {row["原号"]: row for row in prior_rows}
    ed_rows = load_csv(prior_root / "ED-01至20同源终验.csv")
    assert len(prior_rows) == len(prior) == 75
    assert len(ed_rows) == 20 and all(row["S6 同版判定"] == "通过" for row in ed_rows)
    fresh = prepare_evidence(scope)
    rows = []
    for tab, size, pattern in (("产品60", 60, r"P\d{2}-\d{2}"), ("联动15", 15, r"(?:API|AG|X)-\d{2}")):
        matrix = workbook[tab]
        columns = {cell.value: cell.column - 1 for cell in matrix[1]}
        assert matrix.max_row == size + 1
        for cells in list(matrix.iter_rows())[1:]:
            record = {key: cells[index].value for key, index in columns.items()}
            reference = cells[columns["固定依据"]].hyperlink
            original_id = record["原号"]
            assert re.fullmatch(pattern, original_id), original_id
            row = prior.pop(original_id)
            assert row["原验收目标"] == record["原验收目标"], original_id
            assert row["原归属"] == record["包"], original_id
            assert record["bdd5557 证据等级"] in {"PASS", "PARTIAL", "BLOCKED"}
            assert reference and reference.target
            base_modules = row["原归属"].split("/")
            focus_modules = [module for module in FOCUS if module in base_modules]
            markings = (["P06 完整专项"] if "P06" in base_modules else []) + focus_modules
            ed = re.findall(r"ED-(\d{2})", row["P06 对应组"])
            if not markings:
                markings = ["其他关联接缝" if ed else "沿原模块"]
            links = list(dict.fromkeys(fresh[suite] for group in ed for suite in FRESH[group]))
            if ed:
                assert row["固定产品 SHA"] == PRODUCT and row["关联证据"]
            rows.append({
                **{field: record[field] for field in HISTORY_FIELDS},
                "原号": original_id,
                "矩阵": tab,
                "原模块": row["原归属"],
                "验收范围": " / ".join(markings),
                "历史固定来源": reference.target,
                "历史表位置": f"{tab}!A{cells[0].row}:M{cells[0].row}",
                "原矩阵状态": row["原矩阵状态"],
                "整项证据等级": record["bdd5557 证据等级"],
                "P06 对应 ED": row["P06 对应组"],
                "本轮集成专项判定": "P06 子合同离线复验通过；整项沿历史证据" if ed else "本轮未重验；沿历史证据及增量",
                "本轮专项证据": " | ".join(links),
                "既有 S6 专项证据": relative_links(row["关联证据"], prior_root),
                "集成 SHA": INTEGRATION if ed else None,
                "产品 SHA": PRODUCT if ed else None,
            })
    assert not prior
    assert Counter(row["整项证据等级"] for row in rows) == {"PASS": 20, "PARTIAL": 48, "BLOCKED": 7}
    assert sum(bool(row["P06 对应 ED"]) for row in rows) == 24
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    scope = Path(__file__).resolve().parent
    workbook = load_workbook(args.workbook, data_only=True)
    rows = prepare_rows(workbook, scope)
    output = scope / "原60产品与15联动验收矩阵.csv"
    with output.open("w", encoding="utf-8-sig", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=ROW_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    assert len(load_csv(output)) == len(rows)
    print(json.dumps({
        "rows": len(rows),
        "workbookSha256": hashlib.sha256(args.workbook.read_bytes()).hexdigest(),
        "matrixSha256": hashlib.sha256(output.read_bytes()).hexdigest(),
        "originalLevels": dict(Counter(row["整项证据等级"] for row in rows)),
        "p06Subcontracts": 24,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
