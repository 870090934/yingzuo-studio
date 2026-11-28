"""Offline vectors for P06. Host records here are synthetic, including provider quotes."""
import copy
import hashlib
import json
import math
import struct


def normalized(value):
    """Numbers use IEEE-754 binary64 to avoid JSON printer differences across runtimes."""
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, (int, float)):
        if not math.isfinite(value) or isinstance(value, int) and abs(value) > 2**53 - 1:
            raise ValueError("unsupported wire number")
        return ["n", struct.pack(">d", float(value) if value else 0.0).hex()]
    if isinstance(value, list):
        return ["a", [normalized(item) for item in value]]
    return ["o", [[key, normalized(value[key])] for key in sorted(value)]]


def fingerprint(kind, value):
    payload = json.dumps(normalized(value), ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256((kind + "\x00" + payload).encode("utf8")).hexdigest()


def effective_input(preview, host):
    selection = preview["selection"]
    raw = selection["request"]
    # Full snapshot resolver in the product must use its own originals. This fixture
    # expands only the synthetic defaults and owner records used by the tests.
    effective = {**copy.deepcopy(host["defaults"]), **copy.deepcopy(raw)}
    effective["inputs"] = {**host["inputDefaults"], **raw.get("inputs", {})}
    return {"op": preview["action"], "scope": preview["scope"], "request": effective,
            "shotIds": selection["shotIds"], "outputs": selection["outputs"],
            "routes": selection["routes"], "count": selection["count"],
            "masks": selection["masks"], "orderedAssets": selection["orderedAssets"],
            "adapter": host["adapter"], "stageInputs": host["stageInputs"], "owners": host["owners"],
            "dependencySlots": host["dependencySlots"]}


def release_dependency(plan, jobs, material, candidate, authorized=True):
    """Compare the actual final request with independently materialized allowed substitutions."""
    if not authorized:
        return "DENIED", []
    expected = copy.deepcopy(plan["base"])
    for slot in plan["slots"]:
        job = jobs.get(slot["jobId"])
        if not job or any(job[k] != slot[k] for k in ("jobId", "attemptId", "sourceId", "kind")):
            return "STALE_PREFLIGHT", []
        if job["state"] != "done":
            return "DEPENDENCY_NOT_READY", []
        if slot["kind"] == "reverse":
            if not job.get("text"):
                return "DEPENDENCY_NOT_READY", []
            if expected["request"]["inputs"]["recipe"] and not expected["request"]["inputs"].get("generationRecipeId"):
                expected["request"]["prompt"] = job["text"]
        else:
            blob = material.get(job["assetId"])
            if blob is None or hashlib.sha256(bytes.fromhex(blob)).hexdigest() != job["bytesSha256"]:
                return "STALE_PREFLIGHT", []
            expected["request"]["inputs"][slot["kind"] + "Id"] = job["assetId"]
            expected["attachments"].append([slot["kind"], job["assetId"], job["bytesSha256"]])
    if fingerprint("resolved-v1", candidate) != fingerprint("resolved-v1", expected):
        return "STALE_PREFLIGHT", []
    return "RELEASE", [plan["finalJobId"]]
