import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Ledger} from './contract.mjs';
import {scene,permit,factKeys,fixtureGrants} from './r03.fixture.mjs';
import {hash} from './owners.mjs';

const old=process.env.PORTRAIT_COUNTEREXAMPLE==='yes';
const evidence={input:old?'662426a103f421d110790c3d79ba3de4331ea929':'working-tree',results:{}};
function accept(tx,rows,id,del=[]){
  const p=tx.preview(rows.map(a=>tx.ticket(...a)),del);
  return tx.apply(p.id,p.confirmations,id);
}
function result(label,fn,expect){
  let status='allowed';
  try{fn();}catch(e){status=e.message;}
  evidence.results[label]=status;
  if(expect==='allowed')assert.equal(status,expect,label);
  else {assert.notEqual(status,'allowed',label);assert.match(status,expect,label);}
}
test('P1-02/04: repair only named stale rows; delayed active readback cannot undo revocation',()=>{
  for(const repair of ['clear','clear-after-regrant','rebind']){
    const c=scene(),grant=permit(c);fixtureGrants(c,[grant]);const tx=new Ledger(c);
    accept(tx,[['TX02','A'],['V05.graphite','CH']],'start');
    const first=tx.freeze(),key=first.render.full.keys.find(k=>k.includes('overlayMedium'));
    fixtureGrants(c,[]);result(repair+'/revoked',()=>tx.freeze(),/grant/);
    fixtureGrants(c,[structuredClone(grant)]);
    result(repair+'/late-active',()=>tx.freeze(),old?'allowed':/grant/);
    fixtureGrants(c,repair==='clear'?[]:[{...grant,grantRev:2}]);
    result(repair,()=>{
      const p=tx.preview(repair==='rebind'?[tx.ticket('V05.graphite','CH')]:[],repair==='rebind'?[]:[key]);
      assert.equal(p.changes.length,1);assert.equal(p.changes[0].key,key);
      assert.throws(()=>tx.apply(p.id,[],'partial'),/confirm/);
      tx.apply(p.id,p.confirmations,'repair');
    },old?/grant|stale-authority/:'allowed');
    if(!old){
      assert.ok(Object.keys(tx.occupied()).some(k=>k.includes('skin.microtexture')));
    }
    assert.equal(tx.revision,old?1:2);
    if(!old){
      const done=tx.freeze();assert.ok(done.accepted.some(r=>r.option==='TX02'));
      assert.deepEqual(done.authorizations.map(g=>g.grantRev),repair==='rebind'?[2]:[]);
      evidence.results[repair+'/accepted']=done.accepted;
      result(repair+'/undo-cannot-revive',()=>tx.undo('repair','bad-undo'),/grant|stale-authority/);
    }
  }
});
test('P1-03: real owner output, current user text and both identity slots',()=>{
  const source=new Ledger(scene());accept(source,[['HI06','frame']],'real');
  for(const [mode,built] of Object.entries(source.freeze().render)){
    const c=scene();c.mode=mode;c.blocks=[built.blocks[0]];c.reviewedText[hash(c.blocks[0].text)]=[];
    const tx=new Ledger(c);
    result('existing HI06 + LS04/'+mode,()=>{accept(tx,[['LS04','flash']],'new');const v=tx.freeze();
      assert.ok(v.send.text.includes(c.blocks[0].text));assert.ok(v.accepted.some(t=>t.option==='LS04'));
      evidence.results['legacy-body/'+mode]=v.send.text;},
      old?'allowed':/semantic-conflict|rebuild/);
    assert.equal(tx.revision,old?1:0);
    if(!old){accept(tx,[['TX02','A']],'compatible');assert.ok(tx.freeze().send.text.includes(c.blocks[0].text));
      c.blocks[0].text+=' 自定义未绑定效果';c.reviewedText[hash(c.blocks[0].text)]=[];
      result('opaque module/'+mode,()=>tx.freeze(),/rebuild/);}
  }
  const c=scene(),tx=new Ledger(c);
  c.handwritten='面部身份来自人物卡，沿用目标图的小麦肤色、短黑发、清淡妆容。';
  c.reviewedText[hash(c.handwritten)]=[];
  for(const [i,card] of c.cards.entries()){
    card.description='历史'+i+'冷白肤色、瓷釉肤质、丰盈身形、长卷发、舞台妆容';
    c.targets[i?'B':'A'].cardContent=hash(card);
  }
  const before=hash(c.cards);accept(tx,[['LS04','flash']],'new');
  for(const [mode,v] of Object.entries(tx.freeze().render)){
    for(const card of c.cards)assert.equal(v.text.includes(card.description),old);
    assert.ok(v.text.includes(c.handwritten));assert.deepEqual(v.attachments.map(x=>x.asset),['ref-A','ref-B']);
    evidence.results['identity/'+mode]=v.text;
  }
  assert.equal(hash(c.cards),before);
});
const purposes=['pose','body-layout','scene','composition','clothing','lighting'];
function putWhite(c,uses){
  const bytes='synthetic-white', content=hash(bytes),asset='white-ref';
  const use={asset,assetRev:1,content,role:'white',purposes:uses,target:'frame',targetRev:4,region:'*',card:null,cardRev:null,shot:c.shot,shotRev:c.shotRev,channel:c.channel};
  c.assets[asset]={rev:1,bytes,content,rights:[use]};
  Object.assign(c.request.inputs,{white:true,whiteId:asset});
  c.selected.unshift({...use});c.selected.forEach((r,i)=>r.index=i+1);
}
test('P1-05/06: actual white uses and correlated profile omissions at freeze',()=>{
  for(const shot of ['S1','S2'])for(const mode of ['full','short']){
    for(const omit of (old?['composition']:[null,...purposes])){
      const c=scene(shot);c.mode=mode;putWhite(c,purposes.filter(x=>x!==omit));
      const tx=new Ledger(c);
      result([shot,mode,'white',omit??'complete'].join('/'),()=>{
        const f=tx.freeze();assert.match(f.send.text,/场景、构图、服装与光照/);
        evidence.results[[shot,mode,'sent-white'].join('/')]={text:f.send.text,attachments:f.send.attachments,keys:f.render[mode].keys};
        assert.deepEqual(f.send.attachments[0].purposes,c.selected[0].purposes);
      }, old||!omit?'allowed':/asset-rights/);
    }
    for(const key of factKeys){
      const c=scene(shot);c.mode=mode;
      c.protection.bindings=c.protection.bindings.filter(f=>f.key!==key);
      c.requiredFacts=c.requiredFacts.filter(f=>f.key!==key);delete c.facts[key];
      const tx=new Ledger(c);
      result([shot,mode,key,'freeze'].join('/'),()=>tx.freeze(),old?'allowed':/required-fact-profile/);
      result([shot,mode,key].join('/'),()=>{
        accept(tx,[['TX02','A']],'test');const f=tx.freeze();assert.ok(!f.render[mode].facts.some(v=>v.key===key));
      },old?'allowed':/required-fact-profile/);
      assert.equal(tx.revision,old?1:0);
    }
  }
});
if(!old)test('a delayed pristine read cannot revive a revoked generation even before a reader observes the gap',()=>{
  const ctx=scene(),g=permit(ctx);fixtureGrants(ctx,[g]);const tx=new Ledger(ctx);
  accept(tx,[['V05.graphite','CH']],'start');
  fixtureGrants(ctx,[]);fixtureGrants(ctx,[g]);result('unobserved-withdrawal',()=>tx.freeze(),/grant/);
  result('same-host new reader',()=>new Ledger(ctx).ticket('V05.graphite','CH'),/grant/);
  assert.throws(()=>ctx.grants.splice(0),TypeError);
});
if(!old)test('changed wardrobe and chosen card attribute require fresh, scoped confirmation',()=>{
  const editor={},c=scene('S1',editor),tx=new Ledger(c);
  accept(tx,[['TX02','A']],'start');
  const previous=structuredClone(c.protection),next=structuredClone(previous);
  next.revision++;next.wardrobeRev++;
  next.bindings=next.bindings.filter(f=>f.key!=='cos.prop.folding-shape').map(f=>({...f,wardrobeRev:next.wardrobeRev}));
  c.targets.A.wardrobeRev=next.wardrobeRev;c.requiredFacts=structuredClone(next.bindings);
  c.facts=Object.fromEntries(next.bindings.map(f=>[f.key,structuredClone(f)]));c.protection=next;
  const row=tx.ticket('TX02','A');
  result('unpublished wardrobe revision',()=>tx.preview([row]),/required-fact-profile/);
  editor.publishProfile(previous.revision,next);
  assert.throws(()=>editor.publishProfile(previous.revision,next),/wardrobe-revision/);
  result('wardrobe change before reconfirm',()=>tx.freeze(),/stale-authority|reconfirm/);
  const plan=tx.preview([row]);
  assert.throws(()=>tx.apply(plan.id,plan.confirmations.slice(0,-1),'too-few'),/confirm-every/);
  tx.apply(plan.id,plan.confirmations,'confirmed');
  const f=tx.freeze();assert.ok(!f.send.text.includes('折叠扇原形'));
  evidence.results.wardrobeRevision={before:previous.revision,after:next.revision,text:f.send.text};
  for(const person of ['A','B']){
    const cardEditor={},h=scene('S1',cardEditor),ledger=new Ledger(h),p=h.targets[person],card=h.cards.find(v=>v.id===p.card);
    card.description='杂糅历史描述';card.portraitFacts={发型:'短直黑发',妆容:'浓妆'};
    p.cardContent=hash(card);
    h.cardSelections=[{person,personRev:p.rev,card:p.card,cardRev:p.cardRev,cardContent:p.cardContent,
      epoch:h.epoch,draft:h.draft,shot:h.shot,shotRev:h.shotRev,attribute:'发型',valueDigest:hash('短直黑发')}];
    cardEditor.reviewCardFact(hash({...h.cardSelections[0],project:h.project,draftRevision:h.draftRevision,wardrobeRev:p.wardrobeRev}),[]);
    assert.throws(()=>ledger.freeze(),/reconfirm/);
    accept(ledger,[],'selected');const result=ledger.freeze();
    for(const v of Object.values(result.render)){
      assert.ok(v.text.includes('发型：短直黑发'));assert.ok(!v.text.includes('杂糅历史描述')&&!v.text.includes('浓妆'));
    }
    h.cardSelections[0].shot='S2';assert.throws(()=>ledger.freeze(),/stale-identity-selection/);
  }
});
test.after(()=>writeFileSync(process.env.PORTRAIT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n'));
