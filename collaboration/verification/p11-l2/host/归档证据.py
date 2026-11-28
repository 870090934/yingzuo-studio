"""校验指定 Git 导出制品与两组真实浏览器回执，保留原始测试日志。"""
import gzip
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

run = Path(sys.argv[1]).resolve()
sha = sys.argv[2]
fixed = run / sha
host = Path(__file__).resolve().parent
evidence = host / 'evidence'
evidence.mkdir(exist_ok=True)
source = fixed / 'source'
def digest(data):
    return hashlib.sha256(data).hexdigest()
def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))
def git(*args):
    return subprocess.check_output(['git', '-C', str(host), *args])

# git archive can substitute line endings according to attributes.
verified = 0
for record in git('ls-tree','--full-tree','-rz',sha,'--','src','native','tests','scripts','package-lock.json','package.json','tsconfig.json','extension-public-key.txt').split(b'\0'):
    if not record:
        continue
    entry,name = record.split(b'\t',1)
    data = (source / name.decode()).read_bytes()
    def git_blob(x):
        return hashlib.sha1(b'blob '+str(len(x)).encode()+b'\0'+x).hexdigest()
    blob_id = entry.split()[-1].decode()
    assert blob_id in {git_blob(data),git_blob(data.replace(b'\r\n',b'\n'))},name
    verified += 1
assert verified > 0, '未找到受测提交的源码对象'

taps = {}
for name in ['full','p06']:
    data = (fixed / (name+'.tap')).read_bytes()
    lines = data.decode('utf-8-sig')
    stats = {k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$',lines,re.M)}
    assert stats['pass'] == stats['tests'] > 0 and all(stats[k]==0 for k in ['fail','skipped','cancelled','todo'])
    assert not re.search(r'^not ok ',lines,re.M)
    (evidence / (name+'.tap.gz')).write_bytes(gzip.compress(data,mtime=0))
    taps[name] = {**stats,'sha256Uncompressed':digest(data)}
for name in ['check','build']:
    shutil.copyfile(fixed/(name+'.log'),evidence/(name+'.txt'))
# The first run and the pre-fix control are separate, immutable observations.
# A clean repeat may reuse the copies checked into the evidence directory.
def preserve_prior(src, name, compress=False):
    dest = evidence/name
    if src.is_file():
        raw = src.read_bytes()
        dest.write_bytes(gzip.compress(raw,mtime=0) if compress else raw)
    elif not dest.is_file():
        raise FileNotFoundError(src)
preserve_prior(run/'0d276db959352463d99a0c46e13e25ccd1334ac5'/'full.tap','before-fixture-update.tap.gz',True)
preserve_prior(run/'6e73d2533d76fd64067e688b64fb7b6c3007ed96'/'p06-browser.log','before-s0-message-fix.txt')
preserve_prior(run/'bd63baeda4b7d544d8bc0cf26389bfdf3471a557'/'full.tap','before-job-race-fix.tap.gz',True)
preserve_prior(run/'ea834c190ad45fa8f5b86aa363937940ca9a39ce'/'mixed-v3-before-trace'/'rpc-browser.json','before-mixed-v3-fix.json')
browser = fixed/'browser'/'rpc-browser.json'
s0, = (fixed/'p06-browser').glob('chromium-*/result.json')
for src,name in [(browser,'rpc-browser.json'),(s0,'p06-s0-browser.json')]:
    shutil.copyfile(src,evidence/name)
preserve_prior(run/'0d276db959352463d99a0c46e13e25ccd1334ac5'/'abort-review'/'rpc-browser.json','before-store-fix.json')
preserve_prior(run/'0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2'/'baseline-characterized-v2'/'rpc-browser.json','baseline-browser.json')
worker = (source/'dist/extension/background.js').read_bytes()
ui = (source/'dist/extension/ui.js').read_bytes()
current = read_json(browser)
legacy = read_json(s0)
assert current['sha']==sha and current['passed'] and not current['baseline']
assert len(current['checks'])==10 and current['worker']==digest(worker) and current['ui']==digest(ui)
cases = {row['label']:row for row in current['checks']}
assert cases['import-abort-after-image-put']['aborted']=={'ok':False,'error':'资料库事务中断'}
race = cases['ordinary-keep-concurrent-job']
assert race['conflict']['ok'] is False and race['beforeRace']==race['afterExcludingOtherWritersJob']
mixed = cases['mixed-v3-existing-ordinary-job']
assert mixed['mixedKeep']['ok'] is False and mixed['beforeMixed']==mixed['afterMixed'] and mixed['copied']['creations']==3
assert not current['external'] and not current['pageErrors'] and not legacy['external'] and not legacy['pageErrors']
assert [i['phase'] for i in legacy['launches']]==['old-baseline','candidate','old-rollback','candidate-return']
assert all((x['workerSha256'],x['uiSha256'])==(digest(worker),digest(ui)) for x in legacy['launches'][1::2])
assert len(legacy['cases'])==4 and legacy['fork']['overwriteRejected'] and legacy['abort']['originalExact']
images=[(next((fixed/'browser').glob('chromium-*/旧作品归档参考未知.png')),'旧作品归档参考未知.png'),
        (s0.parent/'回退后原稿与副本分叉.png','回退后原稿与副本分叉.png')]
for src,name in images:
    shutil.copyfile(src,evidence/name)
built = source/'dist'
files = [f for f in (built/'extension').rglob('*') if f.is_file()]
critical = ['extension/manifest.json','extension/background.js','extension/ui.js','native/host.cjs','native/PortraitStudioHost.exe']
summary = dict(revision=sha, verifiedSourceFiles=verified, node=subprocess.check_output(['node','-v']).decode().strip(),
               extFiles=len(files), fingerprints={p:digest((built/p).read_bytes()) for p in critical},
               tests=taps, chromium=current['chromium'], lifecycleCases=len(cases),
               s0OldSource='05decb897db999839a080b9d74c151b0b2b22ef6',
               artifacts={p.name:digest(p.read_bytes()) for p in sorted(evidence.iterdir()) if p.is_file() and p.name!='run.json'})
(evidence/'run.json').write_bytes((json.dumps(summary,indent=2,ensure_ascii=False)+'\n').encode('utf-8'))
print(json.dumps(summary['tests'],indent=2))
