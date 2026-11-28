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

stats = {key: archive_tap(key,fixed/(key+'.tap')) for key in ['full','p06','reference','targets']}
ui_base = run/'7f01a84ac706a113cee0b8a0e1f1e44e1fd0f4c7'
if (ui_base/'full.tap').exists() and (ui_base/'ev-ui.tap').exists():
    archive_tap('7f01a84-full',ui_base/'full.tap',False)
    shutil.copyfile(ui_base/'ev-ui.tap',evidence/'7f01a84-ev-ui.txt')
before_tap = run/'g03-before.tap'
if before_tap.exists():
    archive_tap('g03-before',before_tap,False)
for previous in sorted(fixed.glob('full-*.tap')):
    archive_tap(previous.stem,previous,False)
for name in ['check.txt','build.txt']:
    shutil.copyfile(fixed/name,evidence/name)
dist = source/'dist'
fingerprints = {p:sha((dist/p).read_bytes()) for p in ['extension/background.js','extension/ui.js','extension/manifest.json','native/host.cjs','native/PortraitStudioHost.exe']}
worker,ui = fingerprints['extension/background.js'],fingerprints['extension/ui.js']
def chrome(name,path,rev='revision',sha_keys=('worker','ui')):
    report = load_json(path)
    assert report[rev] == revision, name
    assert tuple(report[k] for k in sha_keys) == (worker,ui), name
    assert not report.get('external',report.get('externalRequests')) and not report['pageErrors'],name
    shutil.copyfile(path,evidence/name)
    return report
g03_path, = (fixed/'g03').glob('chromium-*/result.json')
g03=chrome('g03.json',g03_path)
assert g03['passed'] and len(g03['cases'])==8 and all(c['before']==c['after'] and not c['reply']['ok'] for c in g03['cases'])
assert g03['extraCreate']['before']==g03['extraCreate']['after'] and g03['unreferencedRemoved']
baseline = 'e6b8c3d16638d3c3c61b68e19d53a3e4e2b6c99e'
old_path, = (run/baseline/'g03').glob('chromium-*/result.json')
old=load_json(old_path)
assert old['revision']==baseline and old['passed'] and sum(c['reply']['ok'] for c in old['cases'])==8
shutil.copyfile(old_path,evidence/'g03-before.json')
cat_path = fixed/'catalogue-expanded.json'
if not cat_path.exists(): cat_path=fixed/'catalogue.json'
cat=chrome('g01.json',cat_path,'candidate',('workerDigest','uiDigest'))
assert not cat.get('failure') and cat['cases']['closedDuringDelivery']['passed'] and cat['cases']['authorityChangedDuringDelivery']['passed']
cache=cat['cases']['cachedView']
assert not cache['cachedNameOnReopen'] and not cache['cachedNameOnSectionReopen']
l1=chrome('l1.json',fixed/'regressions/l1.json')
l2=chrome('l2.json',fixed/'regressions/l2.json','sha')
assert l1['passed'] and l2['passed']
legacy_path, = (fixed/'s0').glob('chromium-*/result.json')
legacy=load_json(legacy_path)
assert not legacy['external'] and not legacy['pageErrors'] and len(legacy['cases'])==4
assert [i['phase'] for i in legacy['launches']]==['old-baseline','candidate','old-rollback','candidate-return']
assert all((x['workerSha256'],x['uiSha256'])==(worker,ui) for x in legacy['launches'][1::2])
assert legacy['fork']['overwriteRejected'] and legacy['abort']['originalExact']
shutil.copyfile(legacy_path,evidence/'p06-s0.json')
report = {'revision':revision,'verifiedGitFiles':verified,'node':subprocess.check_output(['node','-v']).decode().strip(),'tests':stats,
          'chromium':l1['chromium'],'fingerprints':fingerprints,'g03Retained':len(g03['cases']),'g01':list(cat['cases']),
          'l1Checks':len(l1['checks']),'l1Toolbar':len(l1['toolbar']),'l2Checks':len(l2['checks']),
          's0OldSource':'05decb897db999839a080b9d74c151b0b2b22ef6',
          'files':{p.name:sha(p.read_bytes()) for p in sorted(evidence.iterdir()) if p.name!='run.json'}}
(evidence/'run.json').write_bytes((json.dumps(report,indent=2,ensure_ascii=False)+'\n').encode('utf8'))
print('verified',verified,stats['full']['pass'],stats['p06']['pass'])
