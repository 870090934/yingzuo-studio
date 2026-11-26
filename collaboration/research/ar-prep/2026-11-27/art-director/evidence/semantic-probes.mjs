// Offline editorial regression and one .67 identity-purpose probe.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {makeSnapshot,generationPrompt,snapshotReferences} from '../../../../../../src/shared/domain.ts';
import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../../../../../../src/shared/defaults.ts';

const examples=JSON.parse(readFileSync(new URL('./四例逐镜与参数.json',import.meta.url),'utf8'));
const primary={id:'synthetic-A',name:'合成人物甲',tags:[],description:'旧卡辅助文字：紫色眼线',sourceIds:['selected','not-selected'],mainSourceId:'selected',referenceAssetIds:['selected'],versions:[],createdAt:1,updatedAt:1};
const request={kind:'generate',characterId:primary.id,mode:'prompt',prompt:'沿用本镜的原衣及肤色。',inputs:{identity:true,source:false,recipe:true,decompose:false,white:false},preserveFrom:{identity:['人物'],reference:[]}};
const snap=makeSnapshot(request,[primary],DEFAULT_TEMPLATES,DEFAULT_PREFS,[]);
const actual=generationPrompt(snap);
assert.equal(snap.omitCardDescription,true);assert.ok(!actual.includes('紫色眼线'));
assert.ok(!JSON.stringify(snapshotReferences(snap)).includes('not-selected'));
const legacy=structuredClone(snap);delete legacy.omitCardDescription;
assert.ok(generationPrompt(legacy).includes('紫色眼线'));
const results=[];
function detects(label, accepts, good, bad){
  assert.equal(accepts(good),true,label);assert.equal(accepts(bad),false,label);
  results.push({label,baseline:'matched',mutated:'detected'});
}
for(const shot of examples[3].shots)for(const mode of ['full','short']){
  for(const anchor of ['双层袖口','主体左胸']){
    const text=shot[mode];
    detects(shot.id+'/'+mode+'/'+anchor, s=>s.includes(anchor),text,text.replaceAll(anchor,''));
  }
}
const pink=examples[1],commodity=examples[2];
for(const shot of pink.shots){
  const focus=shot.expectedVisible;
  detects(shot.id+'/本镜焦点',s=>s.includes(focus),shot.short,shot.short.replaceAll(focus,''));
}
for(const [card,option,ids] of [[pink,'C14',[1,2,7,9]],[commodity,'SD05',[4,6]],[commodity,'CR02',[3,5]],[commodity,'CR03',[4,6]]]){
  const p=card.proposals.find(r=>r.after.optionId===option);
  const expected=ids.map(i=>card.shots[i-1].id);
  detects(option+'/作用镜',v=>JSON.stringify(v)===JSON.stringify(expected),p.applicableShots,card.shots.map(s=>s.id));
}
for(const c of examples)for(const p of c.proposals){
  assert.ok(p.before===null && p.adoptable===false && p.versionBindings.authorizationRevision===null);
}
const record={scope:'离线语义抽查与既有冻结用途函数，不调用导演、模型或运行队列',newSnapshotSuppressesCardDescription:true,legacySnapshotRetainsFrozenDescription:true,unselectedIdAbsent:true,mutations:results};
writeFileSync(new URL('./负向抽查.json',import.meta.url),JSON.stringify(record,null,2)+'\n');
console.log(results.length+' 个语义删除或作用镜扩大均检出；.67 新旧卡用途与未选图探针通过。');
