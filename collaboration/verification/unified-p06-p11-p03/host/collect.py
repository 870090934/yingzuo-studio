"""Run after verify.ps1, the shared-source probe, and all modules.ps1 suites."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

run = Path(sys.argv[1]).resolve()
sha = sys.argv[2]
host = Path(__file__).resolve().parent
repo = host.parents[3]
source = run / sha
out = host / ('evidence-' + sha[:7])
subprocess.run([sys.executable, '-X', 'utf8', str(repo / 'collaboration/verification/p03-d1/host/archive.py'), sha, str(run), str(host)], check=True)

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def capture(path, name):
    data = read(path)
    assert not data.get('failure') and not data.get('externalRequests') and not data.get('external') and not data.get('errors') and not data.get('pageErrors'), name
    shutil.copyfile(path, out / (name + '.json'))
    return data

def hashed(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def fingerprint(folder):
    return {str(p.relative_to(folder).as_posix()): hashed(p) for p in sorted(folder.rglob('*')) if p.is_file()}

root = run.parent
fe = root / 'full-experience-fe' / ('unified-p06-host-' + run.name)
workbench = capture(fe/'workbench/installed-shell.json', 'workbench')
director = capture(fe/'director/installed-shell.json', 'director')
assert workbench['sha'] == director['sha'] == sha
assert workbench['promptAndRecipe']['recipe']['sameVersionOnBothEntries'] and workbench['promptAndRecipe']['recipe']['concurrentVersionAtCommitRefused']
assetfile = next((root/('full-experience-assets-unified-'+run.name)).glob('surface-*/result.json'))
card = capture(assetfile,'character')
assert card['coverage']['p10']['existingPreviewConfirmed'] and card['coverage']['classifiedCardSourceDenied']
mixfile = Path((run/'mix.log').read_text(encoding='utf-8-sig').strip())
mix = capture(mixfile, 'mix')
assert mix['registered'] and mix['sourceSha']==sha and mix['staleWindowRejected']
recipefile = next((root/'full-experience-spec'/('unified-'+run.name)).glob('offline-loop-*/result.json'))
recipe = capture(recipefile, 'recipe')
assert recipe['commit']==sha
joint = capture(source/'joint.json', 'joint')
assert joint['candidate']==sha and joint['cases']['sharedSource']['additionalWritesOnDenied'] is False
for path in (source/'modules').iterdir():
    if path.is_file():
        shutil.copyfile(path,out/path.name)
modules = read(out/'modules.json')
assert len(modules)==10 and all(m['code']==0 and m['counts']['tests']==m['counts']['pass']>0 and m['counts']['skipped']==0 for m in modules.values())
files = {name:fingerprint(folder) for name,folder in {'experience':fe/'extension','character':assetfile.parent/'extension','mix':mixfile.parent/'extension','recipe':recipefile.parent/'extension'}.items()}
stock = read(out/'files-stock.json')
assert all(len(v)==49 and v['ui.js']==stock['ui.js'] for v in files.values())
assert workbench['checksums']['worker']==files['experience']['background.js'] and card['workerSha256']==files['character']['background.js']
product='93dc2ba3f39c624a601c460f892b40f306f2c070'
inputs=['src','native','scripts','tests','package.json','package-lock.json','tsconfig.json','extension-public-key.txt','extension-id.txt','collaboration/experience/packages/p06-draft/host']
def oid(revision,path):
    return subprocess.check_output(['git','-C',str(repo),'rev-parse',revision+':'+path],text=True).strip()
trees={path:oid(sha,path) for path in inputs}
assert all(oid(product,p)==v for p,v in trees.items())
report={'candidate':sha,'product':product,'trees':trees,'modules':{k:v['counts']['pass'] for k,v in modules.items()},'browserArtifacts':files,'nativeBuild':fingerprint(source/'source/dist/native')}
(out/'integration.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
if (run/'recipe-first.log').is_file():
    shutil.copyfile(run/'recipe-first.log',out/'recipe-first.txt')
for name in ['disconnect.json','jobs-recheck.tap']:
    shutil.copyfile(source/name,out/name)
(out/'SHA256.txt').write_text(''.join(hashed(p)+'  '+p.name+'\n' for p in sorted(out.iterdir()) if p.is_file() and p.name!='SHA256.txt'),encoding='ascii')
print(report['modules'])
