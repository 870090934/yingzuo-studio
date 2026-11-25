"""Verify an independently approved root commit and complete blob manifest for first push."""
import argparse
import csv
import hashlib
import re
import subprocess
from pathlib import Path

def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=Path(__file__).resolve().parents[2])

def verify(commit, manifest):
    if not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}",commit):
        raise ValueError("Provide the full approved commit hash")
    for ref in ("refs/heads/main","refs/heads/dev"):
        if git("rev-parse","--verify",ref).decode().strip()!=commit:
            raise ValueError("Ref differs from the approved first baseline: "+ref)
    if git("rev-parse","--is-shallow-repository").strip()!=b"false":
        raise ValueError("Shallow repository")
    if git("cat-file","-p",commit).split(b"\n\n",1)[0].startswith(b"parent ") or b"\nparent " in git("cat-file","-p",commit).split(b"\n\n",1)[0]:
        raise ValueError("Baseline must have zero parents")
    roots=git("rev-list","--parents","refs/heads/main","refs/heads/dev").decode().splitlines()
    if roots!=[commit]:
        raise ValueError("Unexpected reachable history")
    approved={}
    with manifest.open(encoding="utf-8-sig",newline="") as f:
        for row in csv.DictReader(f,delimiter="\t"):
            n,h=row["path"],row["sha256"]
            if n in approved or not re.fullmatch(r"[0-9a-f]{64}",h):raise ValueError("Invalid manifest")
            approved[n]=h
    observed={}
    for record in git("ls-tree","-rz","--full-tree",commit).split(b"\0"):
        if not record:continue
        meta,n=record.split(b"\t",1)
        mode,kind,oid=meta.split()
        if kind!=b"blob" or mode not in (b"100644",b"100755"):
            raise ValueError("Unapproved tree entry type")
        observed[n.decode("utf8")]=hashlib.sha256(git("cat-file","blob",oid.decode())).hexdigest()
    if observed!=approved:
        raise ValueError("Final tree differs from the approved path and blob SHA-256 manifest")
    print(f"One approved root, both branches, {len(observed)} verified blobs.")
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("commit")
    p.add_argument("manifest",type=Path)
    a=p.parse_args()
    verify(a.commit,a.manifest)
