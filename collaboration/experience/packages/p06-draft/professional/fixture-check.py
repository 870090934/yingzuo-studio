"""离线核对固定源码和专业夹具。--actual 的输入来自独立验收方。"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def matches(value, rule):
    # 专业夹具仅使用 scope/source 两个闭合对象定义；出现未知约束时拒绝。
    known = {"oneOf", "allOf", "type", "const", "enum", "minLength", "maxLength",
             "minimum", "maximum", "additionalProperties", "properties", "required"}
    require(not set(rule) - known, "宿主子模式已改变，需重新核对")
    if "oneOf" in rule:
        return sum(matches(value, item) for item in rule["oneOf"]) == 1
    if "const" in rule and value != rule["const"]:
        return False
    if "enum" in rule and value not in rule["enum"]:
        return False
    kind = rule.get("type")
    if kind == "object":
        for condition in rule.get("allOf", []):
            predicate = condition["if"]["properties"]
            if isinstance(value, dict) and all(matches(value.get(k), v) for k, v in predicate.items()):
                if not set(condition["then"]["required"]) <= value.keys():
                    return False
        return (isinstance(value, dict) and set(rule["required"]) <= value.keys()
                and value.keys() <= rule["properties"].keys()
                and all(matches(v, rule["properties"][k]) for k, v in value.items()))
    if kind == "integer":
        return type(value) is int and rule["minimum"] <= value <= rule["maximum"]
    if kind == "string":
        return isinstance(value, str) and rule["minLength"] <= len(value) <= rule["maxLength"]
    return kind is None


def verify_sources():
    spec = load(HERE / "源码锚点.json")
    for row in spec["files"]:
        raw = subprocess.check_output(["git", "show", spec["backend"] + ":" + row["path"]], cwd=HERE)
        header = ("blob " + str(len(raw)) + chr(0)).encode()
        require(hashlib.sha1(header + raw).hexdigest() == row["blob"], row["path"])
        text = raw.decode("utf-8-sig")
        for anchor in row["anchors"]:
            require(anchor in text, row["path"] + " 缺少 " + anchor)
        if row["path"].endswith("/lighting.json"):
            variable = next(v for v in json.loads(text)["variables"] if v["id"] == "CR")
            option = next(o for o in variable["options"] if o["id"] == "CR02")
            require(option["prompt"] == "人物光比采用2:1。" and option["short_prompt"] == "2:1", "CR02")
    return len(spec["files"])


def differences(expected, actual):
    if not isinstance(actual, dict):
        return ["实际观察必须按 caseId 索引"]
    # JSON 的布尔值不应与 0/1 等价。
    dump = lambda x: json.dumps(x, ensure_ascii=False, sort_keys=True)
    return sorted(k for k in set(expected) | set(actual)
                  if k not in expected or k not in actual or dump(expected[k]) != dump(actual[k]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--actual", type=Path)
    args = parser.parse_args()
    count = verify_sources()
    schema = load(HERE.parent / "host" / "draft-data.schema.json")["$defs"]
    pack = load(HERE / "专业夹具.json")
    rows = pack["cases"]
    expected = {r["caseId"]: r["expected"] for r in rows}
    require(len(expected) == len(rows) == 35 and pack["productRun"] == "NOT_RUN", "用例集合")
    ids = set()
    for row in rows:
        i, e = row["input"], row["expected"]
        require(i["operationId"] not in ids and i["draftRevision"] == i["expectedRevision"], row["caseId"])
        ids.add(i["operationId"])
        require(all(matches(i[k], schema[k]) for k in ("scope", "source")), "宿主坐标 " + row["caseId"])
        require(all(type(v) is int and v >= 0 for v in e["contributions"].values()), row["caseId"])
        if "occurrences" in e:
            require(sum(e["contributions"].values()) == e["occurrences"], "语义计数")
        if e["state"] in {"stale", "conflict", "blockedMapping", "locked"}:
            require(sum(e["contributions"].values()) == 0, "拒绝动作新增贡献")
    require(not differences(expected, expected), "比较器未接受精确对照")
    # 只校验对照器能否发现错误；不模拟产品宿主。
    for key, prop, wrong in [
        ("P06-P01", "contributions", {"parameter": 1, "panel": 1}),
        ("P06-P18", "paragraphText", None), ("P06-P14", "shotA", "清晨窗前"),
        ("P06-P04", "draftRevision", 13), ("P06-P28", "baseCreations", ["a", "b"]),
        ("P06-P35", "submissions", 1),
    ]:
        corrupted = {**expected, key: {**expected[key], prop: wrong}}
        require(differences(expected, corrupted) == [key], "漏报 " + key)
    if args.actual:
        errors = differences(expected, load(args.actual))
        require(not errors, "实际观察不符 " + ", ".join(errors))
    print(f"{count} pinned source files; {len(rows)} fixture cases; 6 detected mutations; "
          + ("supplied observations matched" if args.actual else "no product observations supplied"))


if __name__ == "__main__":
    main()
