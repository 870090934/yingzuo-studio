"""离线核对固定源码和专业夹具。--actual 的输入来自独立验收方。"""
import argparse
from copy import deepcopy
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


def replay_shared(fixture, schema):
    """合成参照：只从初态及动作推演，不读取步骤的观察值。"""
    catalog = fixture["sourceCatalog"]
    key = "lighting.CR.global"
    for ref, source in catalog.items():
        require(matches(source, schema["source"]), "未登记来源 " + ref)
        require(source["kind"] in {"professional", "adoptedAdvice"} and
                source["owner"] == "lighting" and source["contributionKey"] == key,
                "无有效专业贡献 " + ref)
        if source["kind"] == "adoptedAdvice":
            require(source["receiptId"] == ref, "来源与采用回执不符")
    initial = fixture["initial"]
    known = set(catalog)
    require(set(initial["activeSources"]) == {"lighting-r7", "g2-op-1"}, "共享段起点")
    states = {"initial": dict(revision=initial["revision"], text=initial["text"],
                              sources=set(initial["activeSources"]), edited=False,
                              revoked=set(), receipts={})}
    observations = {}
    for step in fixture["steps"]:
        name, action = step["id"], step["action"]
        require(name not in states and step["from"] in states, "先态无效 " + name)
        state = deepcopy(states[step["from"]])
        sources = state["sources"]
        if action == "inspect":
            result = "read"
        elif action == "remove":
            ref, op = step["sourceRef"], step["operationId"]
            require(ref in sources and op not in state["receipts"], "移除来源无效")
            state["receipts"][op] = (state["revision"] + 1, sources.copy(), state["text"])
            sources.remove(ref)
            if not sources and not state["edited"]:
                state["text"] = None
            result = "removedSource"
        elif action == "undo":
            revision, before, text = state["receipts"][step["originalOperationId"]]
            if state["revision"] != revision or before & state["revoked"]:
                result = "stale"
            else:
                state["sources"], state["text"] = before.copy(), text
                result = "restored"
        elif action == "edit":
            state["edited"], state["text"] = True, step["text"]
            result = "edited"
        elif action == "adopt":
            ref = step["sourceRef"]
            require(ref in known - sources - state["revoked"], "新增来源无效")
            sources.add(ref)
            result = "adopted"
        elif action == "revoke":
            ref = step["sourceRef"]
            require(ref in sources and state["edited"], "撤权负例缺少手改或活动来源")
            state["revoked"].add(ref)
            sources.remove(ref)
            result = "executionBlocked"
        else:
            raise ValueError("未登记动作 " + action)
        if result not in {"read", "stale"}:
            state["revision"] += 1
        states[name] = state
        refs = sorted(state["sources"])
        observations[name] = dict(result=result, revision=state["revision"],
                                  paragraphText=state["text"], originalContributors=refs,
                                  composedContributors=refs.copy(), frozenContributors=refs.copy(),
                                  emitters=[key] if refs else [])
    return observations


def check_shared(derived, observed):
    require(isinstance(observed, dict) and observed.keys() == derived.keys(), "共享段节点缺失")
    for name, wanted in derived.items():
        row = observed[name]
        require(isinstance(row, dict) and row.keys() == wanted.keys(), "共享段观察字段 " + name)
        for field, expected in wanted.items():
            actual = row[field]
            if field.endswith("Contributors"):
                # 每层核身份集合。顺序可变；重复、冒名和仅相同条数均不可接受。
                require(isinstance(actual, list) and all(isinstance(x, str) for x in actual)
                        and sorted(actual) == expected, name + "/" + field)
            else:
                require(type(actual) is type(expected) and actual == expected, name + "/" + field)


def verify_shared(fixture, schema, actual_path):
    derived = replay_shared(fixture, schema)
    expected = {s["id"]: s["observe"] for s in fixture["steps"]}
    check_shared(derived, expected)
    mutations = [(step, field, wrong) for field in
                 ("originalContributors", "composedContributors", "frozenContributors")
                 for step, wrong in [("both", ["unknown", "manual"]),
                                     ("one", ["g2-op-1"]), ("one", []),
                                     ("one", ["lighting-r7", "lighting-r7"])]]
    key = "lighting.CR.global"
    mutations += [("one", "emitters", []), ("one", "emitters", [key, key]),
                  ("zero", "emitters", [key]), ("restoreLast", "frozenContributors", ["g2-op-1"]),
                  ("undoAfterEdit", "paragraphText", fixture["initial"]["text"]),
                  ("undoAfterDependency", "result", "restored"),
                  ("revoke", "paragraphText", None), ("revoke", "emitters", [key]),
                  ("doubleUndo", "revision", 16)]
    for step, field, wrong in mutations:
        bad = {**expected, step: {**expected[step], field: wrong}}
        try:
            check_shared(derived, bad)
        except ValueError as error:
            require(str(error) == step + "/" + field, "反例拒绝原因不符")
        else:
            raise ValueError("共享段漏报 " + step + "/" + field)
    if actual_path:
        check_shared(derived, load(actual_path))
    return len(derived), len(mutations)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--actual", type=Path)
    parser.add_argument("--shared-actual", type=Path, help="由独审提供的共享段逐节点观察 JSON")
    args = parser.parse_args()
    count = verify_sources()
    schema = load(HERE.parent / "host" / "draft-data.schema.json")["$defs"]
    pack = load(HERE / "专业夹具.json")
    shared_steps, shared_mutations = verify_shared(pack["sharedContributionReplay"], schema, args.shared_actual)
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
          f"shared segment: {shared_steps} states, {shared_mutations} rejected mutations; "
          + ("supplied observations matched" if args.actual else "no product observations supplied"))


if __name__ == "__main__":
    main()
