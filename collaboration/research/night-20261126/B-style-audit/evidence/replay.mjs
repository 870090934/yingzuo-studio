// Run from the repository root using tsx. Synthetic stock libraries; no storage, provider or assets are opened.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {catalog, compileOwner, readOwners} from '../../../../../src/background/look-owners.ts';
import {protectedKeys, monochromeConflict} from '../../../../../src/background/portrait-look.ts';
import {createHash} from 'node:crypto';

const stock = await readOwners(async () => undefined);
const entries = catalog(stock).filter(entry => !entry.archived);
assert.equal(entries.length,49);
const hash = value => createHash('sha256').update(value).digest('hex');
const results = [];
for (const {summary, modules} of entries) {
  const groups = [];
  for (const [owner, choice] of Object.entries(modules)) {
    const data = stock[owner];
    const frozen = structuredClone(choice);
    const full = compileOwner(data,choice,false);
    const short = compileOwner(data,choice,true);
    assert.deepEqual(choice,frozen);
    assert.deepEqual(full.issues,[],summary.id+'/'+owner);
    assert.deepEqual(short.issues,[],summary.id+'/'+owner);
    const ids = Object.values(choice.selections).flat().sort();
    assert.deepEqual(full.block.optionIds.toSorted(),ids);
    assert.deepEqual(short.block.optionIds.toSorted(),ids);
    assert.ok(full.block.text.trim() && short.block.text.trim());
    groups.push({owner,version:data.lib.version,fields:choice.selections,full:full.block.text,short:short.block.text});
  }
  assert.equal(summary.referenceAssetIds.length,0);
  results.push({id:summary.id,coord:summary.researchCoordinate ?? null,name:summary.title,
    kind:summary.catalogKind,availability:summary.availability,limitation:summary.limitation,
    brief:summary.brief,figures:summary.illustrations.map(i=>i.src),owners:groups});
}
const context={protections:[{key:'服装固有色'},{key:'镜头'},{key:'肤质'},{key:'布光'}]};
for (const [owner,key] of [['camera_variation','shot_size'],['skin_surface','texture'],['lighting','CR']])
  assert.ok(protectedKeys(context,owner,key).length);
assert.match(monochromeConflict({context},'image_quality',['CS14']),/服装固有色/);
const layout=results.find(r=>r.id==='PS13');
assert.equal(layout.availability,'reference');
assert.equal(layout.owners.length,0);
const cardAt = coord => results.find(r => r.coord === coord);
const fieldAt = (coord, owner, key) => cardAt(coord).owners.find(g => g.owner === owner)?.fields[key];
assert.deepEqual(fieldAt('F03-01','image_quality','highlights'),['HI05']);
assert.equal(fieldAt('F03-01','lighting','LH'),undefined);
assert.throws(() => compileOwner(stock.image_quality,{selections:{highlights:['HI05','HI06']},custom_values:{}},false));
assert.deepEqual(fieldAt('F01-04','lighting','SD'),['SD05']);
assert.deepEqual(fieldAt('F01-05','lighting','CR'),['CR02']);
assert.match(cardAt('F05-01').brief.short,/尺度锚/);
assert.match(cardAt('F06-02').limitation,/非皮肤饰件/);
assert.match(cardAt('F08-02').limitation,/背景叶区/);
for (const coord of ['F07-01','F07-02']) {
  for (const text of Object.values(cardAt(coord).brief)) {
    for (const anchor of ['双层袖口','单枚圆胸针','左襟原位','折叠扇原形','A 右手持握']) assert.ok(text.includes(anchor));
  }
}
assert.match(cardAt('F07-02').brief.full,/合成例/);
assert.doesNotMatch(cardAt('F07-02').brief.short,/合成例/);

const report={base:'1fb343f3b7f1e7a120f19ea91281453c54169df5',catalogSize:results.length,ownerGroups:results.reduce((n,r)=>n+r.owners.length,0),
  referenceInputs:0, bodyOffer:results.filter(r=>r.owners.some(g=>g.owner==='female_body')).map(r=>r.id),
  lockProbes:['camera_variation/shot_size','skin_surface/texture','lighting/CR','image_quality/CS14 + 服装固有色'],rows:results};
const content=JSON.stringify(report,null,2)+'\n';
writeFileSync(new URL('./本地编译.json',import.meta.url),content);
console.log(JSON.stringify({catalogSize:report.catalogSize,ownerGroups:report.ownerGroups,bodyOffers:report.bodyOffer.length,digest:hash(content)}));
