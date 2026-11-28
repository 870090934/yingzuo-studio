import argparse
import hashlib
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sha_file = root / "SHA256.txt"
summary = json.loads((root / "evidence-16b5e91/summary.json").read_text(encoding="utf-8-sig"))
assert sum(summary["modules"].values()) == 204
full = (root / "evidence-16b5e91/full.tap").read_text(encoding="utf-8-sig")
assert all(re.search(pattern, full, flags=re.M) for pattern in (r"^# pass 908$", r"^# fail 0$", r"^# skipped 0$"))
for report in root.glob("*.md"):
    for target in re.findall(r"\]\(([^)]+)\)", report.read_text(encoding="utf-8-sig")):
        if not target.startswith(("https:", "http:", "#")):
            assert target == sha_file.name or (report.parent / target).exists(), (report.name, target)
files = sorted(path for path in root.rglob("*") if path.is_file() and path != sha_file)
contents = "".join(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.relative_to(root).as_posix()}\n" for path in files)
args = argparse.ArgumentParser()
args.add_argument("--write", action="store_true")
if args.parse_args().write:
    sha_file.write_bytes(contents.encode("utf-8"))
assert sha_file.read_bytes() == contents.encode("utf-8")
print(f"本岗 {len(files)} 项散列及审查链接已核。")

