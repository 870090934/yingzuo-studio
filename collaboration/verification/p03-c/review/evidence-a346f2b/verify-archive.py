
from pathlib import Path
import hashlib,json,re,zipfile,sys
base=Path("collaboration/verification/p03-c/review")
ev=base/"evidence-a346f2b"
fixed="a346f2bae7838583c6003f8f75ee2305ff78e558"
def read(p):return json.loads(p.read_text(encoding="utf-8"))
prod,stub=read(ev/"proof.json"),read(ev/"offline-proof.json")
expect_workers={prod["worker"]:"original",stub["worker"]:"fixture"}
counts={"original":0,"fixture":0}
seen=[]
for f in sorted(ev.rglob("*.json")):
 if "fixtures" in f.parts:continue
 j=read(f)
 if "cases" not in j:continue
 assert (j.get("commit") or j.get("candidate"))==fixed, f
 w=j.get("worker") or j.get("workerDigest")
 assert w in expect_workers and (j.get("ui") or j.get("uiDigest"))==prod["ui"],f
 assert not j.get("failure") and not j.get("pageErrors") and not j.get("requests") and not j.get("externalRequests"),f
 for v in j["cases"].values():
  status=v.get("pass",v.get("passed"))
  if status is None:
   assert f.name=="offline-professional-rerun.json",f
  else:
   assert status is True,(f,v)
 if f.name!="offline-professional-rerun.json":
  counts[expect_workers[w]]+=len(j["cases"])
 seen.append(f.relative_to(ev).as_posix())
assert counts=={"original":5,"fixture":65},counts
for f,d in [(ev/"fixtures/classification-v2.zip",read(ev/"archive.json")["archives"]["sha256"]),
 (ev/"fixtures/mixed-classification-v3.zip",read(ev/"v3.json")["mixedArchive"]["combinedSha256"]),
 (ev/"fixtures/p11-source-v3.zip",read(ev/"v3.json")["mixedArchive"]["oldSha256"]),
 (ev/"fixtures/shared-assets.zip",read(ev/"fixtures/shared-assets.json")["archiveDigest"])]:
 assert hashlib.sha256(f.read_bytes()).hexdigest()==d,f
 with zipfile.ZipFile(f) as z: assert z.testzip() is None,f
if "--final" in sys.argv:
 for name,n in [("full.tap",907),("targeted.tap",128)]:
  lines=(ev/name).read_text(encoding="utf-8")
  for key,want in [("tests",n),("pass",n),("fail",0),("skipped",0),("cancelled",0)]:
   assert re.search(rf"(?m)^# {key} {want}$",lines),(name,key)
 report=(base/"最终独立验收.md").read_text(encoding="utf-8")
 rows=re.findall(r"(?m)^\| (0[1-9]|1[0-6]) ",report)
 assert len(rows)==16 and len(set(rows))==16
 for href in re.findall(r"\]\(([^)]+)\)",report):
  assert (base/href).exists(),href
 for line in (base/"SHA256.txt").read_text(encoding="utf-8").splitlines():
  digest,path=line.split("  ",1)
  assert digest==hashlib.sha256((base/path).read_bytes()).hexdigest(),path
print(len(seen),"Chromium reports,",counts,"ZIP byte digests and CRC verified")
