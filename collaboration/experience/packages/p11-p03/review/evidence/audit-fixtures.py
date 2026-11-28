from pathlib import Path
from collections import Counter
import base64, binascii, csv, hashlib, json, struct, subprocess, sys, zlib

pack = Path(sys.argv[1])
def read_json(name):
    return json.loads((pack / name).read_text(encoding='utf-8-sig'))
def rows(name):
    with (pack / name).open(encoding='utf-8-sig', newline='') as file:
        return list(csv.DictReader(file))
def digest(data):
    return hashlib.sha256(data).hexdigest()

p11 = read_json('p11/fixtures.json')
p03 = read_json('p03/合成用例.json')
p11_rows, p03_rows = rows('p11/acceptance.csv'), rows('p03/接口正反矩阵.csv')
assert len(p11_rows) == len({row['case'] for row in p11_rows}) == 24
assert len(p03_rows) == len({row['用例'] for row in p03_rows}) == 24
assert set().union(*(set(row['fixture'].split()) for row in p11_rows)) == set(p11['cases'])
assert all(row['product_run'] == 'NOT_RUN' for row in p11_rows)
assert {piece for row in p03_rows for piece in row['原编号'].replace('/04', ' P03-04').split()} == {f'P03-{i:02d}' for i in range(1,5)}
assert all(set(flow['matrix']) <= {row['用例'] for row in p03_rows} for flow in p03['flows'])
assert len(p03['flows']) == 6 and len(p03['capabilityVectors']) == 30

png = p11['resources']['png']
data = base64.b64decode(png['base64'], validate=True)
assert len(data) == png['bytes'] and digest(data) == png['sha256'] and png['mime'] == 'image/png'
assert data[:8] == b'\x89PNG\r\n\x1a\n'
pos, dims, idat = 8, None, []
while pos < len(data):
    size, kind = struct.unpack_from('>I4s',data,pos)
    body = data[pos+8:pos+8+size]
    assert struct.unpack_from('>I', data, pos+8+size)[0] == binascii.crc32(kind + body)
    if kind == b'IHDR':
        dims = struct.unpack('>IIBBBBB',body)
    if kind == b'IDAT':
        idat.append(body)
    pos += 12 + size
    if kind == b'IEND':
        break
assert pos == len(data)
width,height,depth,color,compression,filtering,interlace=dims
assert (width,height) == (png['width'],png['height'])
assert compression == filtering == interlace == 0 and depth == 8
channels = {0:1,2:3,3:1,4:2,6:4}[color]
raster = zlib.decompress(b''.join(idat))
assert len(raster) == (1+width*channels)*height
assert all(raster[i*(1+width*channels)] <= 4 for i in range(height))

def allowed(view, use):
    if view['classification'] != 'general':
        return False
    return any(right['use'] == use and right['status'] == 'allowed' and right.get('evidenceId')
               for right in view['rights'])

views = p11['external']['descriptorViews']
defs = read_json('p11/external-asset.schema.json')['$defs']
original = json.loads(subprocess.check_output(['git','show','b1f6fddbe531da146e00e63079f4fd81f483175d:collaboration/specifications/creation-system-b/v1/schema.json']))['$defs']
new_key = defs['ExternalAssetKey']
old_key = original['ExternalAssetKey']
for key in ('Id','Key','Digest'):
    assert defs[key] == original[key]
assert new_key['required'] == old_key['required']
assert new_key['properties']['collection'] == original['ExternalAssetCollection']
assert all(new_key['properties'][key] == old_key['properties'][key] for key in old_key['required'] if key != 'collection')
frozen_keys = [view['key'] for view in views if allowed(view,'local_freeze') and view.get('bytes')]
assert frozen_keys == [p11['external']['intentExample']['key']]
assert not any(allowed(view,'model_send') for view in views)
receipt = p11['external']['receiptExample']
assert receipt['key'] == frozen_keys[0] and receipt['contentSha256'] == digest(data)
assert receipt['draftRevision'] == receipt['target']['expectedRevision'] + 1
print(json.dumps({'p11Rows':len(p11_rows),'p03Rows':len(p03_rows),'p11FixtureIds':len(p11['cases']),'p03Flows':len(p03['flows']),
 'p03Capabilities':len(p03['capabilityVectors']),'B17KeyMatches':True,'PNG':{'bytes':len(data),'width':width,'height':height,'sha256':digest(data)},
 'referenceRightsOnly':{'localFreeze':len(frozen_keys),'modelSend':0},'fixtureSha256':digest((pack/'p11/fixtures.json').read_bytes())},ensure_ascii=False,indent=2));