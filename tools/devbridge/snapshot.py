"""Read-only import from a paused source tree. All output goes to a new external folder."""
import argparse
import csv
import hashlib
import json
import os
import re
import stat
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
ALLOW = ROOT / "tools/devbridge/allowlist.tsv"
HASH = lambda data: hashlib.sha256(data).hexdigest()
LIMIT = 10 * 1024 * 1024
PREFIX = re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|xox[baprs]-[A-Za-z0-9-]{20,}")
LITERAL = re.compile(rb"""(?i)(?:api[_-]?key|password|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*["']?\s*[:=]\s*["']([^"'\s]{12,})["']""")
URL = re.compile(rb"/(?:g/g-p-([0-9a-f]{32})|c/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))")
FIXTURES = set("2f01d2b4fdc69303b92dea0b2e6fca19cd0a240573cc3f3238c3b242cee91b67 36bf00e4b6775480395d28e98fbf2447cd32279f098c4cfdd6425a7a7e0315fe 38bc141f14dbc1e7d9a4885702d0a3dbe7670f51b311ae448ddc6e73889f94c4 e936761b03bb37fa88b71ee76b5301721cccfc825a9b5604cb60f10df4933e0f".split())
PINNED = {"src/ui/web-check-images.json", "extension-id.txt", "extension-public-key.txt"}
SKIP = {".git", "node_modules", "dist", "release", ".cache", "coverage", "__pycache__"}
SOURCE_DIRS = {"src", "native", "tests", "scripts", "docs", "assets"}
SOURCE_EXTS = set(".ts .tsx .js .cjs .mjs .cs .css .html .ps1 .py .json .md .txt .csv .tsv .yaml .yml .glb".split())
def table(path, header, rows):
    with path.open("x", newline="", encoding="utf-8-sig") as stream:
        writer = csv.writer(stream, delimiter="\t", lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)

def approved():
    pairs = {}
    with ALLOW.open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            n, h = row["path"], row["sha256"]
            p = PurePosixPath(n)
            if (n in pairs or p.as_posix() != n or p.is_absolute() or ".." in p.parts
                    or any(k.startswith(".") or ":" in k or "\\" in k for k in p.parts)
                    or not re.fullmatch(r"[a-f0-9]{64}", h) or p.suffix not in SOURCE_EXTS
                    or (len(p.parts)>1 and p.parts[0] not in SOURCE_DIRS)):
                raise ValueError("Invalid allowlist entry: " + n)
            pairs[n] = h
    return pairs

def reparse(p):
    return p.is_symlink() or bool(p.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) if os.name == "nt" else p.is_symlink()

def inventory(source, allow):
    found, excluded, unknown = {}, [], []
    def raise_error(e):
        raise e
    for base, dirs, files in os.walk(source, onerror=raise_error):
        for name in list(dirs):
            p = Path(base, name)
            if name in SKIP or reparse(p):
                excluded.append((p.relative_to(source).as_posix()+"/", "excluded directory"))
                dirs.remove(name)
        for name in files:
            p = Path(base, name)
            n = p.relative_to(source).as_posix()
            if n not in allow:
                excluded.append((n, "outside allowlist"))
                if n.split("/")[0] in {"src","tests","native","scripts","docs"} and p.suffix in SOURCE_EXTS:
                    unknown.append(n)
                continue
            if reparse(p) or not p.is_file() or p.stat().st_size > LIMIT:
                raise ValueError("Unsafe link/type/size: " + n)
            found[n] = p.read_bytes()
    return found, sorted(excluded), sorted(unknown)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["scan","export"])
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    args = parser.parse_args()
    source, out = args.source.resolve(strict=True), args.output.resolve()
    if any(out == d or out.is_relative_to(d) or d.is_relative_to(out) for d in (source,ROOT)):
        raise ValueError("Select a new output directory outside both trees")
    if out.exists():
        raise ValueError("Output already exists")
    allow = approved()
    files, excludes, unknown = inventory(source,allow)
    replacements = {}
    for n,b in files.items():
        if n.startswith("tests/") and HASH(b) != allow[n]:
            for m in URL.finditer(b):
                old=m[1] or m[2]
                v=HASH(old).encode()[:32]
                replacements[old]=v if len(old)==32 else b"-".join([v[:8],v[8:12],v[12:16],v[16:20],v[20:]])
    cleaned, issues, rows = {}, [], []
    for n in sorted(files):
        b=files[n]
        if not n.endswith(".glb") and HASH(b)!=allow[n]:
            for old,new in replacements.items():
                b=b.replace(old,new)
        h=HASH(b)
        if PREFIX.search(b) or any(not(n.startswith("tests/") and HASH(m[1]) in FIXTURES) for m in LITERAL.finditer(b)):
            issues.append((n,"suspected credential"))
        if h!=allow[n]:
            issues.append((n,"pinned resource changed" if n in PINNED else "content differs; review before updating allowlist"))
        cleaned[n]=b
        rows.append((n,len(b),h))
    issues.extend((n,"approved file missing") for n in sorted(allow.keys()-files.keys()))
    issues.extend((n,"new source path; classify explicitly") for n in unknown)
    again, other_excludes, other_unknown = inventory(source,allow)
    if files!=again or excludes!=other_excludes or unknown!=other_unknown:
        issues.append((".","source changed during snapshot"))
    out.mkdir(parents=True,exist_ok=False)
    table(out/"candidates.tsv",["path","bytes","sha256"],rows)
    table(out/"excluded.tsv",["path","reason"],excludes)
    table(out/"review.tsv",["path","risk"],issues)
    tree=HASH(json.dumps(rows,ensure_ascii=False,separators=(",",":")).encode())
    (out/"snapshot.sha256").write_text(tree+"\n",encoding="ascii")
    if issues:
        raise SystemExit("Review required; see review.tsv. No source exported.")
    if args.mode=="export":
        for n,b in cleaned.items():
            p=out/"source"/n
            p.parent.mkdir(parents=True,exist_ok=True)
            with p.open("xb") as f:f.write(b)
            if HASH(p.read_bytes())!=allow[n]:raise IOError(n)
    print(f"{len(rows)} files verified; SHA256 {tree}")
if __name__=="__main__":
    main()
