"""Reference checks for synthetic contract examples. No storage, product imports or network."""
import copy
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def digest(value):
    data = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(data.encode()).hexdigest()


wire = {row["id"]: row["value"] for row in read("wire-examples.json")}
fixtures = read("review-cases.json")


def admission(command, changes):
    if command == "legacy-create":
        # Baseline caller only. An active P06 draft cannot request this compatibility branch.
        legacy = fixtures["legacyCommand"]
        assert fixtures["legacyObservations"]["profile"] == "legacy-single" and not fixtures["legacyObservations"]["p06Origin"]
        assert legacy["op"] == "job.create" and legacy["request"]["kind"] == "generate"
        assert "executionBinding" not in legacy and legacy["request"]["inputs"]["source"] is False
        return "LEGACY_PATH", []
    call = wire[command]
    action = call["action"]
    basis = wire[action + "-ticket"]["result"]["basis"]
    original = wire[action + "-submit"]
    registered = wire[action + "-receipt"]["result"]
    if changes.get("existing"):
        stored = wire[changes["existing"]]["result"]
        if not changes.get("receiptReadable", True):
            return "DENIED", []
        if call != original or stored["operationId"] != call["operationId"]:
            return "OPERATION_ID_REUSED", []
        assert stored["jobIds"] == registered["jobIds"]
        return "REPLAY", []  # Original job IDs returned, zero additional dispatch.
    if not changes.get("authorized", True):
        return "DENIED", []
    purposes = changes.get("purposes", [stage["permissionPurpose"] for stage in basis["stages"]])
    if any(stage["permissionPurpose"] not in purposes for stage in basis["stages"]):
        return "DENIED", []
    checks = (
        call["executionBinding"] == basis["key"],
        changes.get("consumeAs", call["operationId"]) == basis["operationId"],
        call["draftId"] == basis["draftId"],
        call["scope"] == changes.get("scope", basis["scope"]) == basis["scope"],
        call["selection"] == basis["selection"],
        call["expectedRevision"] == changes.get("draftRevision", basis["draftRevision"]) == basis["draftRevision"],
        changes.get("sourceDigest", basis["sourceDigest"]) == basis["sourceDigest"],
        changes.get("authorityRevision", basis["authorityRevision"]) == basis["authorityRevision"],
        changes.get("now", 1000) < basis["expiresAtMs"],
    )
    if not all(checks):
        return "STALE_PREFLIGHT", []
    fee = changes.get("feeState", "known")
    if fee in {"unknown", "expired", "exceeded"}:
        return {"unknown": "QUOTE_UNKNOWN", "expired": "QUOTE_EXPIRED", "exceeded": "BUDGET_EXCEEDED"}[fee], []
    if not changes.get("atomic", True):
        return "UNMAPPED", []
    if changes.get("abort"):
        return "ABORTED", []
    return "NEW", registered["jobIds"]


for action in ("prepare", "pipeline", "generate"):
    basis = wire[action + "-ticket"]["result"]["basis"]
    assert basis["requestDigest"] == digest(wire[action + "-preview"])
    body = {k: v for k, v in basis.items() if k != "key"}
    assert basis["key"]["bindingDigest"] == digest({**body, "bindingId": basis["key"]["bindingId"]})
    assert [s["shotId"] for s in basis["perShot"]] == (basis["selection"]["shotIds"] or [None])
    assert wire[action + "-lookup"]["result"]["receipt"] == wire[action + "-receipt"]["result"]
    assert [(s["stageId"], s["route"], s["model"]) for s in basis["stages"]] == [
        (r["stageId"], r["provider"], r["model"]) for r in basis["selection"]["routes"]]
assert digest(wire["another-valid-preview"]) != digest(wire["generate-preview"])
for case in fixtures["execution"]:
    result, new_jobs = admission(case["command"], case["observations"])
    assert result == case["expected"], case["case"]
    assert bool(new_jobs) == (result == "NEW"), case["case"]


def actual_images(ctx):
    request, frozen, attempt, proof = (ctx[k] for k in ("request", "frozen", "attempt", "proof"))
    if not (request["jobId"] == frozen["jobId"] == attempt["jobId"] == proof["jobId"]
            and request["attemptId"] == attempt["attemptId"] == proof["attemptId"]
            and attempt["channel"] == proof["channel"]
            and proof["receiptId"] and proof["receiptId"] == attempt["receiptId"]):
        return "UNKNOWN", []
    allowed = set(ctx["allowed"])
    visible = [a for a in proof["orderedAssets"] if a["assetId"] in allowed]
    if not visible and proof["orderedAssets"]:
        return "DENIED", []
    # A real difference may be reported for visible rows only. A mismatch is not proof of the planned item.
    planned = {a["ordinal"]: a for a in frozen["orderedAssets"]}
    if any(planned.get(a["ordinal"]) != a for a in visible):
        return "MISMATCH", visible
    if [a["ordinal"] for a in visible] != sorted(a["ordinal"] for a in visible):
        return "MISMATCH", visible
    if len(visible) != len(proof["orderedAssets"]) or not proof.get("complete", True):
        return "PARTIAL", visible
    return ("VERIFIED" if proof["orderedAssets"] == frozen["orderedAssets"] else "MISMATCH"), visible


fee = wire["synthetic-quoted-basis"]["stages"][0]["fee"]
for case in fixtures["feeCases"]:
    live = {**fee, "now": 1000, "cost": 8, **case["live"]}
    if any(live[k] != fee[k] for k in ("billingDomain", "unit", "unitScale", "quoteId", "quoteRevision", "budgetGrantId", "budgetRevision")):
        state = "DENIED"
    elif live["now"] >= fee["validUntilMs"]:
        state = "QUOTE_EXPIRED"
    elif live["cost"] is None:
        state = "QUOTE_UNKNOWN"
    elif live["cost"] > fee["maxMinorUnits"]:
        state = "BUDGET_EXCEEDED"
    else:
        state = "ACCEPT"
    assert state == case["expected"], case["case"]

for case in fixtures["history"]:
    ctx = copy.deepcopy(fixtures["historyBasis"])
    if case["at"] == "rights":
        ctx.update(case["patch"])
    else:
        ctx[case["at"]].update(case["patch"])
    state, rows = actual_images(ctx)
    assert state == case["expected"], case["case"]
    assert all(a["assetId"] in ctx["allowed"] for a in rows), case["case"]
    assert state not in ("UNKNOWN", "DENIED") or not rows
assert set(wire["readEvidence-reply"]["result"]["fields"]) == set(wire["readEvidence"]["fields"])
print(f"Execution {len(fixtures['execution'])}, fee {len(fixtures['feeCases'])}, historical attempt/permission {len(fixtures['history'])}: reference checks passed (no product execution).")
