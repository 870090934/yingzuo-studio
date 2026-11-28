import csv
import json
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

REVIEW = Path(__file__).resolve().parents[1]
TREE, RUN = map(Path, sys.argv[1:])
EVIDENCE = REVIEW / "evidence-16b5e91"
BROWSER = EVIDENCE / "browser"
SHA = "16b5e911c2cb02cf1a98df67f66703a47a4dc755"
PRODUCT = "93dc2ba3f39c624a601c460f892b40f306f2c070"

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def evidence(name, source):
    path = EVIDENCE / name
    path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, path)
    return path

def browser(name, source):
    ev = read_json(evidence("browser/" + name + ".json", source))
    for k in ("failure", "error", "external", "externalRequests", "pageErrors", "errors", "requests"):
        assert not ev.get(k), (name, k, ev.get(k))
    if ev.get("candidate") or ev.get("commit"):
        assert (ev.get("candidate") or ev.get("commit")) == SHA, name
    probes = ev.get("checks") or ev.get("cases")
    assert probes, name
    if isinstance(probes, dict):
        for label, result in probes.items():
            if isinstance(result, dict):
                for key in ("pass", "passed", "contractPass"):
                    assert result.get(key) is not False, (name, label, result)
    return len(probes)

def by_folder(folder, target=None, file="report.json"):
    entries = list((RUN / folder).glob("*/" + file))
    assert len(entries) == 1, (folder, entries)
    return browser(target or folder, entries[0])

def stats(log):
    values = re.findall(r"^# (tests|pass|fail|cancelled|skipped) (\d+)$",
                        log.read_text(encoding="utf-8-sig"), re.M)
    return {key: int(value) for key, value in values}

def expect(stats, passed, failed=0):
    assert stats == {"tests": passed + failed, "pass": passed, "fail": failed,
                     "cancelled": 0, "skipped": 0}, stats

for name in ("integration-audit.json", "proof.json", "p03-proof.json", "check.txt", "build.txt",
             "p03-build.txt", "p06-artifacts.json", "disconnect-event.json", "disconnect-isolated.tap"):
    evidence(name, RUN / name)
first = evidence("full-first.tap", RUN / "full.tap")
expect(stats(first), 907, 1)
assert "not ok 367 - disconnect does not submit" in first.read_text(encoding="utf-8-sig")
expect(stats(evidence("targets.tap", RUN / "targets.tap")), 129)
expect(stats(evidence("p09.tap", RUN / "p09.tap")), 35)
expect(stats(evidence("p10.tap", RUN / "p10.tap")), 31)
eight = evidence("eight-modules.json", RUN / "eight-modules/modules.json")
module_counts = {module: rec["counts"]["pass"] for module, rec in read_json(eight).items()}
assert len(module_counts) == 8 and all(rec["code"] == 0 for rec in read_json(eight).values())
for module in module_counts:
    evidence("module-tap/" + module + ".tap.gz", RUN / "eight-modules" / (module + ".tap.gz"))
module_counts.update(P09=35, P10=31)

report = {}
report["S0"] = by_folder("s0", "s0", "result.json")
report["S1"] = browser("s1", RUN / "p06-s1/browser-result.json")
s0 = read_json(BROWSER / "s0.json")
assert len(s0["launches"]) == 4 and report["S0"] == 4 and report["S1"] == 10
p06 = read_json(evidence("p06-scope-summary.json", RUN / "scope-browser/summary.json"))
assert p06["integration"] == SHA and p06["product"] == PRODUCT
for rec in p06["results"]:
    assert rec["passed"] and rec["exit"] == 0 and rec["successes"] == rec["scenarios"]
    assert browser("p06-" + rec["name"], RUN / "scope-browser" / rec["file"]) == rec["scenarios"]
report["P06_main"] = sum(item["scenarios"] for item in p06["results"])
assert len(p06["results"]) == 14 and report["P06_main"] == 41
for source in sorted(RUN.glob("p06-extra-*.json")):
    report[source.stem] = browser(source.stem, source)
assert sum(count for name, count in report.items() if name.startswith("p06-extra-")) == 13
evidence("p06-independent-bridge.json", RUN / "temp/p06-independent-bridge/independent-isolation.json")

for label in ("l1-legacy", "l1-look", "l1-mixed", "l1-toolbar", "l1-recycle", "l2", "l2-mixed",
              "g01-g03", "g01-ui", "p03-a", "p03-c", "d1-scope", "d1-scope-stock", "joint-retention"):
    report[label] = by_folder(label)
for label in ("saved-receipt-copy", "settled-from-lost", "old-journal", "abort", "view-right", "manual"):
    name = "d1-" + label
    report[name] = by_folder(name)
for prefix in ("p03-b-*.json", "p03-d1-assets-*.json"):
    for source in sorted(RUN.glob(prefix)):
        report[source.stem] = browser(source.stem, source)
assert sum(name.startswith("p03-b-") for name in report) == 4
assert sum(name.startswith("p03-d1-assets-") for name in report) == 5
assert report["l2"] == 23 and report["joint-retention"] == 4
assert report["p03-a"] == 41 and report["p03-c"] == 12

proof = read_json(EVIDENCE / "proof.json")
offline = read_json(EVIDENCE / "p03-proof.json")
for name in ("d1-saved-receipt-copy", "d1-settled-from-lost", "d1-old-journal", "joint-retention"):
    observed = read_json(BROWSER / (name + ".json"))
    assert observed["worker"] == offline["worker"] and observed["ui"] == offline["ui"], name
assert read_json(BROWSER / "s1.json")["workerSha256"] == proof["worker"]
assert all(row["workerSha256"] == proof["worker"] for row in s0["launches"][1::2])
event = read_json(EVIDENCE / "disconnect-event.json")
assert event["at30ms"] == 0 and event["afterInterruption"] == 1
assert event["originalStatus"] == "interrupted" and event["recoveredStatus"] == "interrupted" and event["retryRefused"]
for name in ("adapt-isolated-review.mjs", "joint-browser.mjs"):
    shutil.copy2(RUN / name, REVIEW / "replay" / name)
summary = {"candidate": SHA, "product": PRODUCT, "modules": module_counts, "browserCasesBySuite": report}
(EVIDENCE / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))

if (RUN / "full-rerun.tap").exists() and stats(RUN / "full-rerun.tap").get("tests"):
    expect(stats(evidence("full.tap", RUN / "full-rerun.tap")), 908)
