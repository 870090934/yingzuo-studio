"""Check the review ledger against pinned inputs and the local compiler capture."""
from pathlib import Path
from itertools import combinations
from collections import Counter
import csv
import json
import subprocess

here = Path(__file__).resolve().parent
out = here.parent
base = '1fb343f3b7f1e7a120f19ea91281453c54169df5'
research = '01da7c7efb63e892bb26aae012ffdea54a67e7a9'
research_path = 'collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1'
pack = '397caba527ed6292c025d077a9ddbbd24eac5792:collaboration/research/Yingzuo_Night_Research_Package_v1_2_1_20261126'
def git(*args):
    return subprocess.check_output(['git', *args]).decode('utf-8-sig')
def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

capture = read(here / '本地编译.json')
assert capture['base'] == base
actual = {r['id']: r for r in capture['rows']}
review = read(out / '逐项审查.json')
seed = list(csv.DictReader(git('show',pack+'/02_B_STYLE_AUDIT/style_audit_48.csv').splitlines()))
assert len(seed) == len(review) == 48 and len(actual) == 49
assert [r['coord'] for r in review] == [r['research_coordinate'] for r in seed]
assert len({r['displayId'] for r in review}) == 48
assert Counter(r['runtimeAvailability'] for r in review) == {'available':34, 'partial':14}
assert set(actual) - {r['displayId'] for r in review} == {'PS13'}
assert actual['PS13']['owners'] == [] and actual['PS13']['kind'] == 'layout'
raw_index = json.loads(git('show',research+':'+research_path+'/catalog.json'))['entries']
batches = {c['researchCoordinate']:c for b in {c['batch'] for c in raw_index}
           for c in json.loads(git('show',research+':'+research_path+'/'+b))['cards']}
valid = {r['coord'] for r in review}
def triples(fields):
    return {(o,k,i) for o,vs in fields.items() for k,ids in vs.items() for i in ids}
sets = {}
for r,s in zip(review,seed,strict=True):
    key = r['coord']
    row = actual[r['displayId']]
    source = batches[key]
    assert r['researchTitle'] == s['verified_name'] and r['researchStatus'] == s['source_content_status']
    assert row['coord'] == key and row['name'] == r['name'] and row['availability'] == r['runtimeAvailability']
    assert r['sourceVisualCriteria'] == source['visualChecks'] and len(r['sourceVisualCriteria']) >= 2
    assert r['sourceIntent']['status'] == 'pending' and r['realModelStatus'] == 'NOT_RUN'
    refs = [n['coord'] for n in r['twoWithinFamily']]
    assert len(set(refs)) == 2 and all(k in valid and k != key and k[:3] == key[:3] for k in refs)
    assert r['ownersAndOptions'] == {o['owner']:o['fields'] for o in row['owners']}
    assert r['runtimeLimitation'] == row['limitation']
    sets[key] = triples({o:vals for o,vals in r['ownersAndOptions'].items() if o!='female_body'})
    proposed = triples({o:{v['variableId']:v['optionIds'] for v in vs} for o,vs in source['adoptableModules'].items()})
    delta = r['deltaFromResearchExcludingOptionalBody']
    assert delta['researchOnly'] == sorted('/'.join(t) for t in proposed-sets[key])
    assert delta['runtimeOnly'] == sorted('/'.join(t) for t in sets[key]-proposed)
    assert [f['src'] for f in r['figures']] == row['figures']
    for fig in row['figures']:
        assert Path('src/ui',fig).is_file()
pairs = sorted(((len(sets[a]&sets[b])/len(sets[a]|sets[b]), len(sets[a]&sets[b]), len(sets[a]|sets[b]), a,b)
                for a,b in combinations(sorted(sets),2)),reverse=True)
assert len(pairs)==1128 and pairs[0][0]<1
with (here/'参数重合前十.csv').open(encoding='utf-8-sig',newline='') as f:
    top=list(csv.reader(f))[1:]
assert top == [[a,b,str(n),str(d),str(round(r,4))] for r,n,d,a,b in pairs[:10]]
with (out/'48套审查索引.csv').open(encoding='utf-8-sig',newline='') as f:
    assert [row['研究坐标'] for row in csv.DictReader(f)] == [r['coord'] for r in review]
print('48 styles + 1 layout; 96 same-family contrasts; 14 partial; 1128 pairs; source/owner/figure parity OK.')
