"""Verify local browser readback and record exact packaged images without opening external media."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

stock, offline, evidence = map(Path, sys.argv[1:4])
product = sys.argv[4]
repo = Path(__file__).resolve().parents[4]

def digest(data):
    return hashlib.sha256(data).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def tree(rev, path):
    return subprocess.check_output(["git", "-C", str(repo), "rev-parse", rev + ":" + path], text=True).strip()

paths = ["src", "native", "tests", "scripts"]
trees = {p: tree(product, p) for p in paths}
assert all(trees[p] == tree("HEAD", p) for p in paths)
products = {}
for name, ext in [("stock", stock), ("offline", offline)]:
    manifest = load(ext / "manifest.json")
    products[name] = {"worker": digest((ext / manifest["background"]["service_worker"]).read_bytes()),
                      "ui": digest((ext / "ui.js").read_bytes())}

assert products["stock"]["ui"] == products["offline"]["ui"]
assert products["stock"]["worker"] != products["offline"]["worker"]
for name in ["card", "library", "mix", "director", "matrix", "sources", "adoption", "overall"]:
    row = load(evidence / (name + ".json"))
    build = products["offline" if name in {"adoption", "overall"} else "stock"]
    assert (row["workerDigest"], row["uiDigest"]) == (build["worker"], build["ui"])
    assert row["candidate"] == product and row["cases"] and not row.get("failure")
    assert not row["pageErrors"] and not row["externalRequests"]
assert len(load(evidence / "sources.json")["cases"]["sourceCategoryMode"]) == 120
assert len(load(evidence / "matrix.json")["cases"]["matrix"]["checks"]) == 30
assert load(evidence / "fields.json")["ledgerUnchanged"]
results = (evidence / "tests.tap").read_text(encoding="utf-8-sig")
assert re.search(r"pass 114\b", results) and re.search(r"fail 0\b", results)
assert re.search(r"skipped 0\b", results)

refs = []
for ref in sorted((stock / "portrait-look").rglob("*.webp")):
    data = ref.read_bytes()
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    refs.append({"src": ref.relative_to(stock).as_posix(), "bytes": len(data), "sha256": digest(data)})
catalog = load(repo / "src/shared/portrait-look-content.json")
paths_in_package = {ref["src"] for ref in refs}
external_refs = []
for card in catalog:
    for local in card["illustrations"]:
        assert local["src"] in paths_in_package
    for ref in card["visualReferences"]:
        assert not ref["modelInput"] and not ref["defaultSelected"] and not ref["bundle"]
        external_refs.append({"card": card["id"], "id": ref["id"], "kind": ref["kind"], "rights": ref["rights"],
                              "bundle": False, "modelInput": False, "defaultSelected": False})
assert len(refs) == 11 and len(catalog) == 8
out = {"product": product, "trees": trees, "builds": products, "localWebP": refs, "firstEightReferences": external_refs}
(evidence / "artifacts.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
