import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Ledger,readHistory} from './contract.mjs';
import {resolve,libs,preview,fromPreset,hash,verifyFacts,makeSnapshot,snapshotReferences,generationPrompt,DEFAULT_PREFS} from './owners.mjs';
import {scene,permit,factKeys,fixtureGrants} from './r03.fixture.mjs';

const evidence={baseline:'d075f5ebf83e23a1887d1062baecc12f3f3c5cb0',negative:{},cases:{}};
const cp=structuredClone;
function reject(label,fn,pattern){
  assert.throws(fn,e=>{assert.match(e.message,pattern);evidence.negative[label]=e.message;return true;});
}
function adopt(tx,options,id,remove=[]){
  const p=tx.preview(options.map(([o,t])=>tx.ticket(o,t)),remove);
  return tx.apply(p.id,p.confirmations,id);
}
const hi5=['HI05','frame'],hi6=['HI06','frame'],flash=['LS04','flash'],texture=['TX02','A'];
const green=['PC_F02_TONAL_BLUE_VIOLET_PINK','frame'],iq=['CG02','frame'];

test('P1-01: the complete authority address and all module revisions are mandatory',()=>{
  const c=scene(),tx=new Ledger(c),a=tx.ticket(...texture),ok=tx.ticket(...hi5);
  for(const [key,value] of Object.entries({sourceCommit:'bogus',libraryVersion:'stale',userRevision:0,adapterVersion:'unsupported'})){
    for(const kind of ['forged','missing']){
      const t=cp(a);if(kind==='forged')t[key]=value;else delete t[key];
      reject(kind+key,()=>tx.preview([ok,t]),/forged-or-stale/);
    }
  }
  for(const k of Object.keys(a.address)){
    const t=cp(a);delete t.address[k];reject('address-'+k,()=>tx.preview([ok,t]),/forged-or-stale/);
  }
  reject('forged layer',()=>tx.preview([{...a,layerId:'other'}]),/forged/);
  const p=tx.preview([ok,a]);c.modules.skin_surface.userRevision++;
  reject('CAS changes one of two',()=>tx.apply(p.id,p.confirmations,'r'),/stale-preview/);
  assert.equal(tx.revision,0);
  for(const k of ['sourceCommit','libraryVersion','userRevision','adapterVersion']){
    const bad=scene();delete bad.modules.skin_surface[k];reject('missing host '+k,()=>new Ledger(bad).ticket(...texture),/owner-version/);
  }
});

test('P1-02: explicit replacement, atomic remove + add and reverse semantic validation',()=>{
  const c=scene();
  c.initial=[resolve(c,...hi6).ticket];const tx=new Ledger(c);
  const p=tx.preview([tx.ticket(...hi5)]);
  assert.equal(Object.keys(p.existing).length,1);
  assert.equal(p.changes[0].action,'replace');assert.equal(p.changes[0].before.option,'HI06');assert.equal(p.changes[0].after.option,'HI05');
  reject('unchecked replacement',()=>tx.apply(p.id,[],'one'),/confirm-every/);
  const receipt=tx.apply(p.id,p.confirmations,'one');
  assert.deepEqual(tx.apply(p.id,p.confirmations,'one'),receipt);
  adopt(tx,[flash],'add-light');const before=tx.freeze();
  reject('HI06 undo after LS04',()=>tx.undo('one','reverse'),/semantic-conflict/);
  assert.deepEqual(tx.freeze(),before);assert.equal(tx.revision,2);
  for(const v of Object.values(before.render)){assert.ok(!v.text.includes('直闪局部过曝'));assert.match(v.text,/数码高光截断/);}
  const u=new Ledger(scene());adopt(u,[iq],'iq');
  reject('existing IQ versus S02',()=>u.preview([u.ticket(...green)]),/semantic-conflict/);
  const old=u.freeze().render.full.keys[0],sw=u.preview([u.ticket(...green)],[old]);
  assert.deepEqual(sw.changes.map(d=>d.action).sort(),['add','remove']);
  reject('unchecked old owner removal',()=>u.apply(sw.id,sw.confirmations.slice(1),'switch'),/confirm-every/);
  u.apply(sw.id,sw.confirmations,'switch');u.undo('switch','undo');
  assert.equal(u.freeze().accepted[0].option,'CG02');
  reject('HI05 plus HI06 same leaf',()=>u.preview([u.ticket(...hi5),u.ticket(...hi6)]),/choose-one/);
  evidence.cases.undo={receipt,afterRejectedUndo:before,switchDifferences:sw.changes};
});

test('P1-03: whole-frame compiled footprint, draft text and owner block scope',()=>{
  const c=scene();c.targets.frame.scope=['A'];c.locks.push({scope:['background'],claims:['output.hue']});
  const tx=new Ledger(c);reject('shrunken frame',()=>tx.preview([tx.ticket('CS11','frame')]),/locked-effect/);
  assert.equal(tx.revision,0);
  for(const field of ['handwritten','blocks']){
    const h=scene(),v=new Ledger(h),p=v.preview([v.ticket('CS11','frame')]);
    const text='全图保持中性色彩，不要冷青';h.reviewedText[hash(text)]=[];
    if(field==='handwritten')h.handwritten=text;else h.blocks=[{id:'legacy',name:'原模块要求',text}];
    reject(field+' changed during preview',()=>v.apply(p.id,p.confirmations,'apply'),/stale-preview/);
    reject(field+' conflict',()=>v.preview([v.ticket('CS11','frame')]),/handwritten-or-block-hue/);
    assert.ok(v.freeze().send.text.includes(text));
  }
  const h=scene(),v=new Ledger(h);adopt(v,[['CS11','frame']],'color');h.handwritten='全图保持中性色彩，不要冷青';
  reject('same gate at freeze for new handwriting',()=>v.freeze(),/handwritten-or-block-hue/);
  h.handwritten='未由原编辑器核对的要求';reject('unresolved free text',()=>v.freeze(),/text-needs-review/);
});

test('P1-04 + 06: both shots actually freeze, each gets scoped grants, ordered identities and locked facts',()=>{
  for(const shot of ['S1','S2']){
    const c=scene(shot);c.mode=shot==='S1'?'full':'short';
    fixtureGrants(c,[permit(scene('S1'))]);
    const v=new Ledger(c),style=['V05.graphite','CH'],ink=['V05.screen-ink','XS'];
    if(shot==='S2')reject('S1 grant cannot authorize S2',()=>v.ticket(...style),/grant/);
    const options=shot==='S1'?[style,ink,texture]:[ink,texture];
    adopt(v,options,'look');
    const f=v.freeze();
    assert.equal(f.authorizations.length,shot==='S1'?1:0);
    assert.equal(f.send.text,f.render[c.mode].text);
    for(const [mode,view] of Object.entries(f.render)){
      assert.equal(view.text.includes('A/CH'),shot==='S1');assert.ok(!view.text.includes('B/CH'));
      assert.ok(view.text.includes('pin/XS'));assert.match(view.text,/折扇/);
      assert.deepEqual(view.attachments.map(a=>[a.index,a.shot,a.card,a.purposes]),[[1,shot,'card-A',['identity']],[2,shot,'card-B',['identity']]]);
      assert.deepEqual(view.facts.map(f=>f.key),factKeys);
      for(const fact of c.requiredFacts){
        const remaining=view.facts.filter(f=>f.key!==fact.key);
        reject([shot,mode,fact.key,'key'].join('/'),()=>verifyFacts(c.requiredFacts,remaining,view.text),/missing-fact-key/);
        reject([shot,mode,fact.key,'text'].join('/'),()=>verifyFacts(c.requiredFacts,view.facts,view.text.replaceAll(fact.text,'')),/fact-text-lost/);
      }
    }
    for(const k of factKeys){
      const save=c.facts[k];delete c.facts[k];reject(shot+' drop '+k,()=>v.freeze(),/required-fact-binding/);c.facts[k]=save;
    }
    const f0=c.facts[factKeys[0]];
    for(const [field,value] of [['person','B'],['wardrobeRev',3],['shot','other']]){
      const old=f0[field];f0[field]=value;reject(shot+' misbound '+field,()=>v.freeze(),/required-fact-binding/);f0[field]=old;
    }
    evidence.cases[shot]=f;
    if(shot==='S1'){
      const p=v.preview([v.ticket(...hi5)]);fixtureGrants(c,[]);
      reject('revoked before apply',()=>v.apply(p.id,p.confirmations,'late'),/stale-preview/);
      reject('revoked after apply before freeze',()=>v.freeze(),/grant/);
      fixtureGrants(c,[{...permit(c),grantRev:2}]);
      reject('new grant cannot silently revive old applied record',()=>v.freeze(),/stale-authority/);
    }
  }
  for(const [obj,k] of [['A','rev'],['A','card'],['A','cardRev'],['A','wardrobeRev'],['CH','rev'],['ctx','shotRev']]){
    const c=scene();delete (obj==='ctx'?c:c.targets[obj])[k];fixtureGrants(c,[permit(c)]);
    reject('missing '+obj+'.'+k,()=>new Ledger(c).ticket('V05.graphite','CH'),/address|parent|subject-revisions/);
  }
  const c=scene();fixtureGrants(c,[permit(c)]);const tx=new Ledger(c);
  for(const k of Object.keys(c.grants[0])){
    const isolated=scene(),incomplete=permit(isolated);delete incomplete[k];
    reject('missing grant '+k,()=>{fixtureGrants(isolated,[incomplete]);new Ledger(isolated).ticket('V05.graphite','CH');},/grant/);
  }
  fixtureGrants(c,[permit(c)]);
  adopt(tx,[['V05.graphite','CH']],'host-grant');
  c.draftRevision++;
  reject('superseded host draft revision',()=>tx.freeze(),/grant/);
  fixtureGrants(c,[{...permit(c),grantRev:2}]);
  reject('fresh grant cannot replace frozen key',()=>tx.freeze(),/stale-authority/);
  reject('other person',()=>tx.ticket('V05.graphite','CH2'),/grant/);
  reject('whole object expansion',()=>tx.ticket('V05.graphite','A'),/target-or-option/);
  reject('unregistered research option',()=>tx.ticket('V04.ps37-digital-semireal','CH'),/target-or-option/);
});

test('R02 invariants on R03: semantic locks, ABA undo, context switch and hand edits during undo',()=>{
  const c=scene(),v=new Ledger(c);c.locks=[{scope:['A'],claims:['appearance.makeup']}];
  for(const [o,t] of [['PP07','frame'],['MK05','A']])reject('cosplay makeup '+o,()=>v.preview([v.ticket(o,t)]),/locked-effect/);
  adopt(v,[texture],'a');v.undo('a','u');adopt(v,[texture],'b');
  reject('undo after equal-value ABA',()=>v.undo('a','u2'),/undo-generation/);
  adopt(v,[hi5],'c');c.handwritten='两位角色维持指定站位。';c.reviewedText[hash(c.handwritten)]=[];
  reject('changed safe wording requires final confirmation',()=>v.freeze(),/reconfirm-final-plan/);
  v.undo('c','u3');reject('undo did not authorize new text',()=>v.freeze(),/reconfirm-final-plan/);
  const p=v.preview();assert.ok(p.reconfirm);v.apply(p.id,p.confirmations,'reconfirm');
  const frozen=v.freeze();assert.ok(frozen.send.text.includes(c.handwritten));
  assert.deepEqual(frozen.accepted.map(t=>t.option),['TX02']);
  c.epoch++;reject('returning after a context switch',()=>v.undo('b','u4'),/undo-context/);
});

test('P1-05: compare actual snapshot slot meaning, individual versions and per-shot rights',()=>{
  for(const s of ['S1','S2']){
    const c=scene(s),tx=new Ledger(c);assert.equal(tx.freeze().send.attachments.length,2);
    for(const field of Object.keys(c.selected[0])){
      const was=c.selected[0][field];c.selected[0][field]='incorrect';
      reject(s+' attachment '+field,()=>tx.freeze(),/attachment-manifest/);
      c.selected[0][field]=was;
    }
    c.assets['ref-A'].bytes='changed';reject(s+' stale bytes',()=>tx.freeze(),/asset-revision/);
    c.assets['ref-A'].bytes='synthetic-image-A';
    const rights=c.assets['ref-A'].rights; c.assets['ref-A'].rights=rights.map(r=>({...r,shot:'another-shot'}));
    reject(s+' rights valid only in another shot',()=>tx.freeze(),/asset-rights/);
    c.assets['ref-A'].rights=rights;
    const bytes='synthetic-pose-in-other-costume',content=hash(bytes);
    const pose={asset:'wrong-outfit',assetRev:1,content,role:'pose',purposes:['pose'],target:'frame',targetRev:4,region:'*',
      card:null,cardRev:null,shot:s,shotRev:3,channel:c.channel};
    c.assets[pose.asset]={rev:1,bytes,content,rights:[pose]};
    Object.assign(c.request.inputs,{white:true,whiteId:pose.asset});c.selected.unshift({...pose,index:1});
    c.selected.forEach((r,i)=>r.index=i+1);
    const snap=makeSnapshot({...c.request,prompt:c.handwritten},c.cards,[],DEFAULT_PREFS,[]);
    assert.equal(snapshotReferences(snap)[0],pose.asset);assert.match(generationPrompt(snap),/服装与光照参考/);
    reject(s+' pose-only in white slot',()=>tx.freeze(),/asset-rights/);
  }
});

test('P2-02: independent whole-preset compilation and six-owner joint adoption are measured separately',()=>{
  const independent={};
  for(const [owner,preset] of Object.entries({camera_variation:'CAM04',female_body:'BODY03',lighting:'LIGHT18',
    image_quality:'IQ07',skin_surface:'SKIN07',photographic_color:'PC_PRE_PHOTO_019'})){
    const lib=libs[owner],ch=fromPreset(lib.presets.find(p=>p.id===preset));
    independent[owner]=Object.fromEntries(['full','short'].map(m=>{
      const out=preview(lib,ch,m==='short');assert.ok(out.text&&out.codes.length);
      const snap=makeSnapshot({kind:'generate',mode:'prompt',prompt:'单库摄影测试。',inputs:{recipe:true,source:false,identity:false,
        decompose:false,white:false,parameters:[{id:owner,name:lib.name,text:out.text}]}},[],[],DEFAULT_PREFS,[]);
      const text=generationPrompt(snap);assert.ok(text.includes(out.text));assert.deepEqual(snapshotReferences(snap),[]);
      return [m,{text,codes:out.codes}];
    }));
  }
  evidence.cases.independentSix=independent;
  const c=scene(),v=new Ledger(c);
  const body=['BT03','A'],cam=['R02','frame'];
  reject('body on unspecified B',()=>v.ticket('BT03','B'),/body-applicability/);
  c.locks=[{scope:['A'],claims:['body.frame']}];
  reject('base body derived skeleton locked',()=>v.preview([v.ticket(...body)]),/locked-effect/);
  c.locks=[{scope:['*'],claims:['task.ratio']}];
  reject('camera ratio locked',()=>v.preview([v.ticket(...cam)]),/locked-effect/);c.locks=[];
  const all=[body,cam,flash,hi5,texture,['PC_H01_SKIN_POLICY_BASE','A']];
  const p=v.preview(all.map(args=>v.ticket(...args)));
  assert.ok(p.impacts.some(d=>d.key==='task.ratio'&&d.before==='1:1'&&d.after==='3:4'));
  assert.ok(p.impacts.some(d=>d.key==='body/A/frame'&&d.after.includes('BF04')));
  reject('missing derived confirmation',()=>v.apply(p.id,p.confirmations.slice(0,-1),'six'),/confirm-every/);
  v.apply(p.id,p.confirmations,'six');const f=v.freeze();
  for(const r of Object.values(f.render)){assert.equal(r.keys.length,6);assert.equal(r.ratio,'3:4');assert.equal(r.blocks.length,6);}
  evidence.cases.jointSix={impacts:p.impacts,freeze:f};
  const h=scene();h.initial=[resolve(h,'BT03','A').ticket];h.locks=[{scope:['A'],claims:['body.base_type']}];
  const old=new Ledger(h),key=old.freeze().render.full.keys[0];
  reject('remove existing locked body',()=>old.preview([],[key]),/locked-effect/);
  assert.equal(readHistory(f,[]),'opaque-readonly');assert.equal(readHistory(f,['portrait-look.r03']),'frozen-readonly');
});
test.after(()=>writeFileSync(process.env.PORTRAIT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n'));
