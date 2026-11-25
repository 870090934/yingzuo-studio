import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Ledger} from './contract.mjs';
import {scene,permit} from './r03.fixture.mjs';
import {hash,libs} from './owners.mjs';

const baseline=process.env.SYNC_BASELINE==='yes', evidence={};
function adopt(tx,items,id){
  const p=tx.preview(items.map(([option,target])=>tx.ticket(option,target)));
  return tx.apply(p.id,p.confirmations,id);
}
function choose(ctx,host,person,attribute,value){
  const p=ctx.targets[person],card=ctx.cards.find(c=>c.id===p.card);
  card.portraitFacts={[attribute]:value};p.cardContent=hash(card);
  const selection={person,personRev:p.rev,card:p.card,cardRev:p.cardRev,cardContent:p.cardContent,
    epoch:ctx.epoch,draft:ctx.draft,shot:ctx.shot,shotRev:ctx.shotRev,attribute,valueDigest:hash(value)};
  ctx.cardSelections=[selection];
  host.reviewCardFact(hash({...selection,project:ctx.project,draftRevision:ctx.draftRevision,wardrobeRev:p.wardrobeRev}),[]);
}
test('owner-emitted fixed preservation and the additional character card in S2',()=>{
  const source=new Ledger(scene());adopt(source,[['R02','frame']],'camera');
  for(const [mode,render] of Object.entries(source.freeze().render)){
    const host={},ctx=scene('S2',host),tx=new Ledger(ctx),value='将原图的短黑直发改成亮红长卷发。';
    ctx.mode=mode;ctx.blocks=[render.blocks[0]];choose(ctx,host,'B','发型',value);
    if(baseline){
      const receipt=adopt(tx,[],'apply'),f=tx.freeze();
      assert.ok(f.send.text.includes(value)&&f.send.text.includes(libs.camera_variation.template.prefix));
      evidence[mode]={actualText:f.send.text,impacts:receipt.impacts};
    }else{
      const preview=exercise(()=>tx.preview()),freeze=exercise(()=>tx.freeze());
      for(const check of [preview,freeze]){assert.equal(check.ok,false);assert.match(check.reason,/camera-preserves-card-attribute/);}
      assert.equal(tx.revision,0);assert.deepEqual(tx.occupied(),{});
      evidence[mode]={preview,freeze,revision:tx.revision,template:libs.camera_variation.template.prefix,value};
    }
  }
});
function exercise(fn){
  try{return {ok:true,value:fn()};}catch(e){return {ok:false,reason:e.message};}
}
test('confirmed r1 remains readable through a known hole but cannot produce new protected operations',()=>{
  const host={},c=scene('S1',host),g=permit(c),tx=new Ledger(c);
  const one=host.grantEnvelope(1,'snapshot',[g]),two=host.grantEnvelope(2,'snapshot',[g]);
  const three=host.grantEnvelope(3,'revoke',{grantId:g.grantId,grantRev:g.grantRev});
  host.readGrant(one);adopt(tx,[['V05.graphite','CH']],'one');
  const p=tx.preview([tx.ticket('TX02','A')]);
  assert.throws(()=>host.readGrant(three),/grant-version-gap/);
  function check(label,mixed){
    const rows={
      freeze:exercise(()=>tx.freeze().authorizations[0].grantRev),
      newTicket:exercise(()=>new Ledger(c).ticket('V05.graphite','CH').grantRef),
      ...(mixed?{pending:exercise(()=>tx.apply(p.id,p.confirmations,'skin').revision)}:{})
    };
    for(const [op,result] of Object.entries(rows)){
      assert.equal(result.ok,baseline,label+'/'+op);
      if(!baseline)assert.match(result.reason,/grant-sync-pending|stale-preview/);
    }
    assert.deepEqual(c.grants,[g]);assert.ok(Object.keys(tx.occupied()).length);
    evidence[label]={rows,revision:tx.revision};
  }
  check('future-withdrawal',true);host.readGrant(two);check('partially-caught-up',false);
  assert.equal(tx.revision,baseline?2:1);
  host.readGrant(three);assert.throws(()=>tx.freeze(),/grant/);assert.deepEqual(c.grants,[]);
});
if(!baseline){
  test('preservation follows old and fresh camera blocks, both roles, and either application order',()=>{
    const counts={legacy:0,fresh:0};
    const original=new Ledger(scene());adopt(original,[['R02','frame']],'source');
    for(const shot of ['S1','S2'])for(const who of ['A','B'])
      for(const attribute of ['发型','身材','肤色','肤质','妆容'])for(const [mode,view] of Object.entries(original.freeze().render)){
        // A's wardrobe already protects its makeup, independently of the camera.
        const error=who==='A'&&attribute==='妆容'?/protected-fact/:/camera-preserves-card-attribute/;
        for(const legacy of [true,false]){
          const host={},c=scene(shot,host),tx=new Ledger(c);c.mode=mode;
          choose(c,host,who,attribute,'本镜指定的新外观');
          if(legacy)c.blocks=[view.blocks[0]];
          const tickets=legacy?[]:[tx.ticket('R02','frame')];
          assert.throws(()=>tx.preview(tickets),error);assert.equal(tx.revision,0);
          counts[legacy?'legacy':'fresh']++;
        }
      }
    const host={},c=scene('S1',host),tx=new Ledger(c);
    choose(c,host,'B','发型','亮红长发');adopt(tx,[],'card');const expected=tx.freeze();
    assert.throws(()=>tx.preview([tx.ticket('R02','frame')]),/camera-preserves-card-attribute/);
    assert.deepEqual(tx.freeze(),expected);assert.equal(tx.revision,1);
    c.cardSelections=[];adopt(tx,[['R02','frame']],'use-camera');
    const approved=tx.freeze();assert.equal(approved.send.ratio,'3:4');assert.deepEqual(approved.send.attachments,c.selected);
    choose(c,host,'B','发型','亮红长发');assert.throws(()=>tx.freeze(),/camera-preserves-card-attribute/);
    assert.throws(()=>tx.preview(),/camera-preserves-card-attribute/);
    evidence.coverage=counts;
  });
  test('several gaps, duplicate delivery, historic receipts, stale CAS, unrelated drafts and recovery',()=>{
    const host={},c=scene('S1',host),tx=new Ledger(c),g=permit(c);
    const snap=v=>host.grantEnvelope(v,'snapshot',[g]);
    host.readGrant(snap(1));const initial=tx.preview([tx.ticket('V05.graphite','CH')]);
    const first=tx.apply(initial.id,initial.confirmations,'one');
    const frozen=tx.freeze(),occupied=tx.occupied(),before=tx.preview([tx.ticket('TX02','A')]);
    const five=snap(5),four=snap(4);
    for(const event of [five,four,five])assert.throws(()=>host.readGrant(event),/grant-version-gap/);
    assert.throws(()=>host.readGrant(host.grantEnvelope(4,'revoke',{grantId:g.grantId,grantRev:1})),/grant-version-conflict/);
    assert.deepEqual(tx.apply(initial.id,initial.confirmations,'one'),first);
    assert.deepEqual(tx.occupied(),occupied);assert.equal(tx.revision,1);
    assert.throws(()=>tx.undo('one','undo'),/grant-sync-pending/);
    const plain=new Ledger(c);adopt(plain,[['TX02','A']],'unrelated');assert.ok(plain.freeze().send.text);
    for(const event of [snap(2),snap(3),four]){
      assert.equal(host.readGrant(event),'accepted');
      assert.throws(()=>tx.ticket('V05.graphite','CH'),/grant-sync-pending/);
      assert.throws(()=>tx.apply(before.id,before.confirmations,'mixed'),/grant-sync-pending/);
      assert.throws(()=>tx.freeze(),/grant-sync-pending/);
    }
    assert.equal(host.readGrant(five),'accepted');assert.deepEqual(tx.freeze(),frozen);
    assert.throws(()=>tx.apply(before.id,before.confirmations,'mixed'),/stale-preview/);
    assert.equal(tx.revision,1);const updated=adopt(tx,[['TX02','A']],'mixed');
    assert.equal(updated.revision,2);assert.equal(host.readGrant(four),'stale');
    assert.equal(tx.freeze().authorizations[0].grantRev,1);
    evidence.caughtUp={unchangedGrant:1,confirmedRevision:updated.revision,unrelatedRevision:plain.revision};
  });
}
test.after(()=>writeFileSync(process.env.PORTRAIT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n'));
