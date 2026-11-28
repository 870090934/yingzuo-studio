"""核对固定版本的 Git 对象、构建和工作台回执，再归档原始测试日志。"""
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

host = Path(__file__).resolve().parent
run = Path(sys.argv[1]).resolve()
revision = sys.argv[2]
fixed = run / revision
evidence = host / 'evidence'
evidence.mkdir(exist_ok=True)
source = fixed / 'source'
def sha(data):
    return hashlib.sha256(data).hexdigest()
def git(*args):
    return subprocess.check_output(['git', '-C', str(host), *args])
def load_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

verified = 0
entries = git('ls-tree','--full-tree','-rz',revision,'--','src','tests','scripts','native','package.json','package-lock.json','tsconfig.json','extension-public-key.txt')
for row in entries.split(b'\0'):
    if not row:
        continue
    entry, name = row.split(b'\t',1)
    data = (source / name.decode()).read_bytes()
    def blob(data):
        return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
    assert entry.split()[-1].decode() in {blob(data),blob(data.replace(b'\r\n',b'\n'))},name
    verified += 1
assert verified > 0

def archive_tap(name,path,green=True):
    data = path.read_bytes()
    text = data.decode('utf-8-sig')
    counts = {k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$',text,re.M)}
    assert counts['tests'] > 0
    if green:
        assert counts['pass']==counts['tests'] and all(counts[k]==0 for k in ['fail','skipped','cancelled','todo'])
    (evidence / (name+'.tap.gz')).write_bytes(gzip.compress(data,mtime=0))
    return {**counts,'sha256Uncompressed':sha(data)}

stats = {name:archive_tap(name,fixed/(name+'.tap')) for name in ['full','p06','reference']}
first = run/'5e7747c9dbe6e43b6db610cbaacf5ce231b6a442'/'full.tap'
if first.is_file():
    archive_tap('before-rights-and-fixtures',first,False)
for name in ['full-first','reverse-ui','startup-ui']:
    path = fixed/(name+'.tap')
    if path.is_file():
        archive_tap(name,path,green=name!='full-first')
for name in ['check.txt','build.txt']:
    shutil.copyfile(fixed/name,evidence/name)
browser_path, = (fixed/'host-rights').glob('mixed-*/result.json')
legacy_path, = (fixed/'s0').glob('chromium-*/result.json')
browser, legacy = map(load_json,[browser_path,legacy_path])
dist = source/'dist'
fingerprints = {p:sha((dist/p).read_bytes()) for p in ['extension/background.js','extension/ui.js','extension/manifest.json','native/host.cjs','native/PortraitStudioHost.exe']}
worker,ui = fingerprints['extension/background.js'],fingerprints['extension/ui.js']
assert browser['revision']==revision and browser['passed'] and (browser['worker'],browser['ui'])==(worker,ui)
assert not browser['external'] and not browser['pageErrors'] and not legacy['external'] and not legacy['pageErrors']
assert [i['phase'] for i in legacy['launches']]==['old-baseline','candidate','old-rollback','candidate-return']
assert all((x['workerSha256'],x['uiSha256'])==(worker,ui) for x in legacy['launches'][1::2])
assert len(legacy['cases'])==4 and legacy['fork']['overwriteRejected'] and legacy['abort']['originalExact']
cases = {item['case']:item for item in browser['checks']}
assert len(browser['toolbar'])==6 and sum(r['conflict'] for r in browser['toolbar'])==3
assert len(cases['mixed-confirm']['calls'])==9 and sum(i['reply']['ok'] for i in cases['mixed-confirm']['calls'])==1
assert all(cases['guard-new-reference-'+mode]['mixedRefusals']==5 and cases['guard-new-reference-'+mode]['restoredSaved'] for mode in ['existing-profile','ledger'])
for path,name in [(browser_path,'mixed-host.json'),(legacy_path,'p06-s0-browser.json'),(browser_path.parent/'工作台混批删除.png','工作台混批删除.png'),(legacy_path.parent/'回退后原稿与副本分叉.png','回退后原稿与副本分叉.png')]:
    shutil.copyfile(path,evidence/name)
report = {'revision':revision,'verifiedGitFiles':verified,'node':subprocess.check_output(['node','-v']).decode().strip(),'tests':stats,
          'chromium':browser['chromium'],'fingerprints':fingerprints,'hostChecks':list(cases),'toolbarChecks':len(browser['toolbar']),
          's0OldSource':'05decb897db999839a080b9d74c151b0b2b22ef6',
          'files':{p.name:sha(p.read_bytes()) for p in sorted(evidence.iterdir()) if p.name!='run.json'}}
(evidence/'run.json').write_bytes((json.dumps(report,indent=2,ensure_ascii=False)+'\n').encode('utf8'))
print('verified',verified,stats['full']['pass'],stats['p06']['pass'])
