from pathlib import Path
import sys, gzip, json, re, hashlib, shutil
sha, root, destination = sys.argv[1:]
src=Path(root)/sha
dst=Path(destination)/('evidence-'+sha[:7])
dst.mkdir(parents=True,exist_ok=True)
def pack(name):
 raw=(src/name).read_bytes()
 text=raw.decode('utf-16' if raw.startswith((b'\xff\xfe',b'\xfe\xff')) else 'utf-8-sig')
 stats={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)',text,re.M)}
 if not stats.get('tests') or stats['pass']!=stats['tests'] or stats['skipped'] or stats['fail']:raise SystemExit(f'{name}: {stats}')
 (dst/(name+'.gz')).write_bytes(gzip.compress(raw,mtime=0))
 return stats
def copy(path,filename=None):
 shutil.copyfile(path,dst/(filename or path.name))
def fingerprint(directory):
 paths=sorted((p for p in directory.rglob('*') if p.is_file()),key=lambda p:p.relative_to(directory).as_posix())
 return {p.relative_to(directory).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
def dump(name,obj): (dst/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
checks={name:pack(name) for name in ['targets.tap','full.tap']}
for n in ['check.txt','build.txt','fixture.txt']:copy(src/n)
for n in ['d1-stock','d1-offline','c-stock','c-offline','b-original','b-offline','b-retry-fails','b-pending-cancel','b-rollback','panel-config','history-identities','commit','reordered']:
 f=src/(n+'.json');data=json.loads(f.read_text(encoding='utf-8-sig'))
 assert not data.get('failure') and not data.get('externalRequests') and not data.get('pageErrors') and data['candidate']==sha,(n,data.get('failure'))
 copy(f)
for f in (src/'regressions').glob('*.json'):copy(f)
s0=next((src/'s0').glob('chromium-*/result.json'));copy(s0,'s0.json')
for n,path in [('stock',src/'source'/'dist'/'extension'),('offline',src/'offline'),('retry-fails',src/'retry-fails'),('pending-cancel',src/'pending-cancel')]:
 files=fingerprint(path)
 assert 'background.js' in files and 'ui.js' in files and len(files)==49,(n,list(files))
 case={'stock':'d1-stock','offline':'d1-offline','retry-fails':'b-retry-fails','pending-cancel':'b-pending-cancel'}[n]
 browser=json.loads((src/(case+'.json')).read_text(encoding='utf-8-sig'))
 assert browser['workerDigest']==files['background.js'] and browser['uiDigest']==files['ui.js'],n
 dump('files-'+n+'.json',files)
dump('engineering.json',{'productSha':sha,'tests':checks,'runDirectory':str(src),'verifiedLoadedArtifacts':4})
names=[f for f in dst.iterdir() if f.name!='SHA256.txt']
(dst/'SHA256.txt').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+f.name+'\n' for f in sorted(names)),encoding='ascii')
print(checks)
