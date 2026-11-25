// Convert the pinned research exchange into workbench cards. Only reviewed module rows are writable.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';

const researchCommit='01da7c7efb63e892bb26aae012ffdea54a67e7a9';
const source='collaboration/specifications/s03-art-direction/portrait-first/portrait-library-v1/';
const read=path=>JSON.parse(execFileSync('git',['show',researchCommit+':'+source+path],{encoding:'utf8',maxBuffer:12_000_000}));
const catalog=read('catalog.json');
const families=new Map(catalog.families.map(x=>[x.id,x.title]));
const aliases={};
const cards=[];
const seen=new Set();
const classic=JSON.parse(readFileSync('src/shared/portrait-look-content.json','utf8'));
for(const batch of ['01-photography','02-fashion-lifestyle','03-retro-cinematic','04-dream-fantasy','05-character-art']){
  for(const c of read('batches/batch-'+batch+'.json').cards){
    const coord=c.researchCoordinate;
    assert(!seen.has(coord)&&catalog.entries.some(e=>e.researchCoordinate===coord&&e.family===c.family));
    seen.add(coord);
    const family=families.get(c.family);
    assert(family);
    if(c.existingContentId){
      assert(classic.some(k=>k.id===c.existingContentId)&&!aliases[c.existingContentId]);
      aliases[c.existingContentId]={family,researchCoordinate:coord};
      continue;
    }
    assert(['content-ready','content-ready-partial'].includes(c.contentStatus));
    assert(['integrated_portrait','photographic_portrait','local_art_technique'].includes(c.kind));
    const explicit=c.suggestions.filter(s=>s.adoption==='explicit-choice');
    const rowKey=(owner,row)=>JSON.stringify([owner,row.variableId,row.optionIds]);
    const rows=Object.entries(c.adoptableModules).flatMap(([owner,items])=>items.map(item=>rowKey(owner,item)));
    assert.deepEqual(rows.sort(),explicit.map(row=>rowKey(row.owner,row)).sort());
    const manual=c.suggestions.filter(s=>s.adoption==='manual-in-owner').flatMap(s=>s.labels);
    const limits=c.acceptance.currentLimitations.filter(s=>!s.startsWith('参数已核对'));
    if(manual.length)limits.push('请到对应专业配置器单独设置：'+manual.join('、')+'。');
    limits.push(...c.conflicts,'妆服、姿态及场景建议供拍摄参考，沿用当前确认设置。');
    cards.push({id:'PL-'+coord,revision:'1',name:c.title,description:c.definition,scene:c.scenes,
      category:c.kind==='local_art_technique'?'technique':'portrait',family,researchCoordinate:coord,
      availability:c.contentStatus==='content-ready-partial'?'partial':'available',limitation:limits.join(' '),
      modules:c.adoptableModules,expression:{full:c.expression.full,short:c.expression.short},illustrations:[],offerBodyPreservation:false});
  }
}
assert.equal(seen.size,48);
assert.equal(cards.length,41);
const supplemental={};
for(const item of read('assets/rights-manifest.json')){
  assert(item.bundled&&item.publicDisplay&&!item.modelInput&&!item.defaultSelected&&item.use==='supplemental-research-display');
  assert(/^assets\/[\w-]+\.webp$/.test(item.path));
  const filename=item.path.split('/').pop();
  const bytes=execFileSync('git',['show',researchCommit+':'+source+item.path]);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
  const imagePath='src/ui/portrait-look/figures/'+filename;
  if(process.argv.includes('--check'))assert(bytes.equals(readFileSync(imagePath)));
  else writeFileSync(imagePath,bytes);
  for(const coord of item.styles){
    assert(seen.has(coord));
    (supplemental[coord]??=[]).push({src:'portrait-look/figures/'+filename,alt:item.purpose,caption:item.purpose+' '+item.credit});
  }
}
const output=JSON.stringify({researchCommit,aliases,supplemental,cards},null,2)+'\n';
const path='src/shared/portrait-look-photography.json';
if(process.argv.includes('--check'))assert.equal(readFileSync(path,'utf8').replaceAll('\r\n','\n'),output);
else writeFileSync(path,output);

