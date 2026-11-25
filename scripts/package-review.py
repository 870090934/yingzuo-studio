"""Generate an immutable external-review ZIP from the current checkout."""
import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
ROOT_FILES = {".gitignore", "AGENTS.md", "README.md", "package.json", "package-lock.json",
              "tsconfig.json", "extension-id.txt", "extension-public-key.txt"}
TEXT = {".ts", ".tsx", ".mjs", ".cjs", ".js", ".jsx", ".html", ".css", ".cs", ".json",
        ".md", ".py", ".ps1", ".txt", ".csv", ".tsv", ".yml", ".yaml"}
SKIP = {".git", ".cache", "dist", "node_modules", "__pycache__", ".venv", "coverage"}
SENSITIVE = re.compile(r"(?i)(?:^\.env|^\.npmrc$|credential|private[-_]key|cookies?\.(?:txt|json|db)|secrets?\.(?:txt|json|ya?ml)|^local-web-settings)")
SECRET = re.compile(rb"-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{28,})")
LITERAL = re.compile(rb'''(?i)(?:api[_-]?key|password|access[_-]?token|refresh[_-]?token)\s*["']?\s*[:=]\s*["']([^"'\s]{12,})["']''')
FIXTURES = {
    "2f01d2b4fdc69303b92dea0b2e6fca19cd0a240573cc3f3238c3b242cee91b67",
    "36bf00e4b6775480395d28e98fbf2447cd32279f098c4cfdd6425a7a7e0315fe",
    "38bc141f14dbc1e7d9a4885702d0a3dbe7670f51b311ae448ddc6e73889f94c4",
    "e936761b03bb37fa88b71ee76b5301721cccfc825a9b5604cb60f10df4933e0f",
}
SOURCE = "项目源码/"
OLD_IDS = re.compile(rb"/(?:g/g-p-([0-9a-f]{32})|c/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))")

def sha(data):
    return hashlib.sha256(data).hexdigest()

def bucket(name):
    p = PurePosixPath(name)
    if p.is_absolute() or ".." in p.parts or "\\" in name or set(p.parts) & SKIP or any(SENSITIVE.search(s) for s in p.parts):
        return False
    if name in ROOT_FILES:
        return True
    return (p.parts[0] in {"src", "native", "scripts", "tests"} and p.suffix in TEXT
            or p.parts[0] == "docs" and p.suffix == ".md")

def public_source():
    files = {n: (ROOT/n).read_bytes() for n in ROOT_FILES}
    for directory in ("src", "native", "scripts", "tests", "docs"):
        for p in (ROOT/directory).rglob("*"):
            n = p.relative_to(ROOT).as_posix()
            if bucket(n) and p.is_file():
                if p.is_symlink() or ROOT not in p.resolve().parents:
                    raise ValueError("外部链接需要人工检查 " + n)
                files[n] = p.read_bytes()
    # Personal project/conversation identifiers in historical test literals must agree
    # even when tested as standalone IDs rather than URLs. Only change the review copy.
    replacements = {}
    for n, data in files.items():
        if n.startswith("tests/"):
            for match in OLD_IDS.finditer(data):
                token = match[1] or match[2]
                digest = sha(token).encode()[:32]
                replacements[token] = digest if len(token) == 32 else b"-".join(
                    [digest[:8], digest[8:12], digest[12:16], digest[16:20], digest[20:32]])
    def clean(n, data):
        if PurePosixPath(n).suffix in TEXT:
            for old, new in replacements.items():
                data = data.replace(old, new)
        return data
    changed = [n for n, data in files.items() if data != clean(n, data)]
    return {n: clean(n, data) for n, data in files.items()}, clean, sorted(changed)

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for flag in ("stage", "notes", "spec", "previous", "evidence", "include", "output"):
        ap.add_argument("--" + flag, required=True, help="证据文件名列表（每行一个）" if flag == "include" else None)
    a = ap.parse_args()
    output = Path(a.output)
    if output.exists() or output.with_suffix(".sha256").exists():
        raise FileExistsError("审查包编号已存在 " + str(output))
    src, clean, redacted = public_source()
    version = json.loads(src["package.json"])["version"]
    previous = Path(a.previous)
    with previous.open("rb") as stream:
        previous_hash = hashlib.file_digest(stream, "sha256").hexdigest()
    with ZipFile(previous) as z:
        v2 = SOURCE + "package.json" in z.namelist()
        prefix = SOURCE if v2 else ""
        baseline = {}
        for member in z.namelist():
            if not member.startswith(prefix):
                continue
            name = member[len(prefix):]
            if bucket(name):
                data = z.read(member)
                baseline[name] = sha(data if v2 else clean(name, data))
        if "package.json" not in baseline:
            raise ValueError("缺少可比较的基线源码")
    hashes = {n: sha(d) for n, d in src.items()}
    changes = []
    for n in sorted(hashes.keys() | baseline.keys()):
        old, new = baseline.get(n), hashes.get(n)
        if old != new:
            changes.append(("新增" if not old else "删除" if not new else "修改", n, old or "", new or ""))
    files = {SOURCE+n: d for n, d in src.items()}
    def add(name, data):
        if name in files:
            raise ValueError("重复归档路径 " + name)
        files[name] = data
    spec = Path(a.spec)
    with ZipFile(spec) as z:
        for item in z.infolist():
            if item.is_dir():
                continue
            p = PurePosixPath(item.filename)
            if any(part in {"..", "."} for part in p.parts) or p.is_absolute() or p.suffix not in {".md", ".json"}:
                raise ValueError("规格包包含需复核的条目 " + item.filename)
            add("原开发规范/"+p.as_posix(), z.read(item))
    names = Path(a.include).read_text(encoding="utf-8-sig").splitlines()
    for name in filter(None, names):
        if Path(name).name != name or SENSITIVE.search(name) or Path(name).suffix.lower() not in {".png", ".jpg", ".log", ".json", ".md", ".txt"}:
            raise ValueError("需要复核证据路径 " + name)
        add("实测证据/"+name, (Path(a.evidence)/name).read_bytes())
    add("先读-阶段审查说明.md", Path(a.notes).read_bytes())
    add("版本对比/变更文件.tsv", ("状态\t路径\t上版SHA256\t本版SHA256\n" + "".join("\t".join(row)+"\n" for row in changes)).encode("utf-8-sig"))
    add("版本对比/阶段信息.json", json.dumps({
        "version":version, "stage":a.stage, "previous":previous.name,
        "previous_sha256":previous_hash,
        "development_spec_sha256":sha(spec.read_bytes()), "source_files":len(src), "files_changed":len(changes),
        "review_copy_fixture_identifiers_replaced":redacted,
        "code_diff_scope":"两个包中属于当前源码允许列表的路径；首包基线按相同标识替换规则比较；未纳入的原始模型、旧截图和机器配置不记作删除。"
    }, ensure_ascii=False, indent=2).encode())
    for n, data in files.items():
        if PurePosixPath(n).suffix in {".png", ".jpg", ".glb"}:
            continue
        # Known offline test sentinels, matched by value digest, never permit arbitrary test keys.
        literals = [m[1] for m in LITERAL.finditer(data)]
        unexpected = [v for v in literals if not (n.startswith(SOURCE+"tests/") and sha(v) in FIXTURES)]
        if unexpected or SECRET.search(data):
            raise ValueError("检测到疑似凭据，请在本机复核文件 " + n)
    add("版本对比/内容指纹.tsv", ("SHA256\t字节数\t路径\n"+"".join(
        f"{sha(d)}\t{len(d)}\t{n}\n" for n,d in sorted(files.items()))).encode("utf-8-sig"))
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "x", ZIP_DEFLATED) as z:
        for n, data in sorted(files.items()):
            z.writestr(n, data)
    with ZipFile(output) as z:
        if z.testzip() or any(sha(z.read(n)) != sha(d) for n,d in files.items()):
            raise ValueError("归档回读失败")
    output.with_suffix(".sha256").write_text(sha(output.read_bytes())+"  "+output.name+"\n", encoding="utf-8")
    print(json.dumps({"source":len(src),"changes":len(changes),"members":len(files),"size":output.stat().st_size},ensure_ascii=False))

if __name__ == "__main__":
    main()
