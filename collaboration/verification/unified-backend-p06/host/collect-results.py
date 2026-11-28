"""Index the immutable build, TAP output, and browser records after the documented run."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
for name in ("repo","base","browser","preparation","output"):
    parser.add_argument(name,type=Path)
parser.add_argument("--sha",required=True)
args=parser.parse_args()
output=args.output.resolve()
output.mkdir(parents=True,exist_ok=True)
base=args.base.resolve()
fixed=base/"fixed"
def git(*args_git):
    return subprocess.check_output(["git","-C",str(args.repo),*args_git])
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

product="31351a7de0aeb8652dac9d379c00729428c357ee"
roots=["src","native","scripts","tests","package.json","package-lock.json","tsconfig.json",
       "extension-id.txt","extension-public-key.txt","collaboration/experience/packages/p06-draft/host"]
objects={p:git("rev-parse",args.sha+":"+p).decode().strip() for p in roots}
assert all(v==git("rev-parse",product+":"+p).decode().strip() for p,v in objects.items())
count=0
normalized=[]
for entry in git("ls-tree","-rz",args.sha,"--",*roots).split(b"\0"):
    if not entry:
        continue
    meta,path=entry.split(b"\t",1)
    path=path.decode()
    data=(fixed/path).read_bytes()
    expected=meta.split()[2].decode()
    if blob(data)!=expected:
        assert b"\0" not in data and blob(data.replace(b"\r\n",b"\n"))==expected,path
        normalized.append(path)
    count+=1

for name in ["typecheck.log","build.log","browser.log","combined-diagnostic.log","recipe.log"]:
    shutil.copyfile(base/name,output/(name+".txt"))
for path in sorted((base/"modules").iterdir()):
    if path.is_file():
        shutil.copyfile(path,output/path.name)
full=(base/"full.tap").read_bytes()
counts={line.split()[1]:int(line.split()[2]) for line in full.decode("utf-8").splitlines() if line.startswith(("# pass ","# tests ","# fail ","# skipped ","# cancelled "))}
assert counts["pass"]==counts["tests"] and counts["tests"]>0 and not counts["fail"] and not counts["skipped"]
(output/"full.tap.gz").write_bytes(gzip.compress(full,mtime=0))
mix=Path((base/"mix.log").read_text(encoding="utf-8-sig").strip())
records={"workbench":args.browser/"surface/installed-shell.json","director":args.browser/"director/installed-shell.json",
         "recipe":args.preparation,"mix":mix}
for tag,path in records.items():
    shutil.copyfile(path,output/(tag+".json"))
built=fixed/"dist"
ext={p.relative_to(built/"extension").as_posix():digest(p) for p in sorted((built/"extension").rglob("*")) if p.is_file()}
mounts={"workbench":args.browser/"extension","recipe":args.preparation.parent/"extension","mix":mix.parent/"extension"}
probes={tag:{name:digest(mount/name) for name in ["manifest.json","background.js","ui.js","index.html"]} for tag,mount in mounts.items()}
assert all(v["ui.js"]==ext["ui.js"] for v in probes.values())
native={name:digest(built/"native"/name) for name in ["host.cjs","PortraitStudioHost.exe","extension-id.txt"]}
report={"branch":"codex/unified-backend-p06-candidate","source":args.sha,"product":product,"gitObjects":objects,
        "checkedSourceFiles":count,"gitEolConversions":normalized,"extensionFiles":ext,"native":native,
        "browserArtifacts":probes,"fullTapSha256":hashlib.sha256(full).hexdigest(),"full":counts,
        "node":subprocess.check_output(["node","-v"]).decode().strip(),"verificationFiles":{p.name:digest(p) for p in sorted(output.iterdir()) if p.is_file() and p.name!="run.json"}}
(output/"run.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(count,"source files;",len(ext),"extension files;",counts)
