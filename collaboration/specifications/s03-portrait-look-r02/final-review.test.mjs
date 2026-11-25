import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Ledger} from './contract.mjs';
import {scene,permit} from './r03.fixture.mjs';
import {hash} from './owners.mjs';
const old=process.env.REVIEW_BASELINE==='yes';
const evidence={results:{}};
function adopt(tx,pairs,id){
  const p=tx.preview(pairs.map(args=>tx.ticket(...args)));
  return tx.apply(p.id,p.confirmations,id);
}
function probe(id,fn,expected){
  let result='allowed';
  try{fn();}catch(e){result=e.message;}
  evidence.results[id]=result;
  if(expected==='allowed')assert.equal(result,expected,id);
  else {assert.notEqual(result,'allowed',id);assert.match(result,expected,id);}
}
function select(ctx,person,attribute,value){
  const p=ctx.targets[person],card=ctx.cards.find(c=>c.id===p.card);
  card.portraitFacts={...card.portraitFacts,[attribute]:value};p.cardContent=hash(card);
  const choice={person,personRev:p.rev,card:p.card,cardRev:p.cardRev,cardContent:p.cardContent,
    epoch:ctx.epoch,draft:ctx.draft,shot:ctx.shot,shotRev:ctx.shotRev,attribute,valueDigest:hash(value)};
  ctx.cardSelections=[choice];return choice;
}
test('old Camera block is checked against the actual task field',()=>{
  const original=new Ledger(scene());adopt(original,[['R02','frame']],'camera');
  for(const [mode,v] of Object.entries(original.freeze().render)){
    const c=scene();c.mode=mode;c.blocks=[{...v.blocks[0],ratio:'16:9'}];
    c.locks=[{scope:['*'],claims:['task.ratio']}];const tx=new Ledger(c);
    probe('wrong-ratio/'+mode,()=>{
      const receipt=adopt(tx,[['TX02','A']],'skin'),f=tx.freeze();
      evidence.results['mixed/'+mode]={text:f.send.text,ratio:f.send.ratio,impacts:receipt.impacts};
      assert.equal(f.send.ratio,'16:9');assert.ok(f.send.text.includes('3:4'));
    },old?'allowed':/rebuild/);
    assert.equal(tx.revision,old?1:0);
  }
});
test('card makeup cannot override protected styling',()=>{
  for(const mode of ['full','short']){
    const c=scene();c.mode=mode;c.locks=[{scope:['A'],claims:['appearance.makeup']}];
    select(c,'A','妆容','取消指定眼妆分区，改用纯黑眼妆');
    const tx=new Ledger(c);
    probe('makeup/'+mode,()=>{
      adopt(tx,[],'card');const f=tx.freeze();assert.match(f.send.text,/纯黑眼妆/);assert.match(f.send.text,/原眼妆/);
      evidence.results['mixed-makeup/'+mode]=f.send.text;
    },old?'allowed':/locked-effect|protected-fact/);
    assert.equal(tx.revision,old?1:0);
  }
});
test('late r1 read after adoption of r2',()=>{
  const editor={},c=scene('S1',editor),tx=new Ledger(c),one=permit(c),two={...one,grantRev:2};
  const send=(rev,g)=>{if(old)c.grants=[g];else editor.readGrant(editor.grantEnvelope(rev,'snapshot',[g]));};
  send(1,one);adopt(tx,[['V05.graphite','CH']],'one');
  send(2,two);assert.throws(()=>tx.freeze(),/stale-authority/);
  adopt(tx,[['V05.graphite','CH']],'two');const current=tx.freeze();
  send(1,one);send(2,two);
  probe('r2-after-delayed-reads',()=>assert.deepEqual(tx.freeze(),current),old?/grant/:'allowed');
  assert.equal(tx.revision,2);
});
function certify(editor,ctx,choice,additional=[]){
  editor.reviewCardFact(hash({...choice,project:ctx.project,draftRevision:ctx.draftRevision,
    wardrobeRev:ctx.targets[choice.person].wardrobeRev}),additional);
}

if(!old){
  test('owner reconstruction binds scalar, block identity, nested metadata, locks, CAS and receipt',()=>{
    const source=new Ledger(scene());
    adopt(source,[['R02','frame'],['TX02','A']],'source');
    for(const [mode,render] of Object.entries(source.freeze().render)){
      const block=render.blocks.find(b=>b.id==='camera_variation');
      const skin=render.blocks.find(b=>b.id.startsWith('skin_surface'));
      for(const [label,item] of Object.entries({
        missing:Object.fromEntries(Object.entries(block).filter(([k])=>k!=='ratio')),
        renamed:{...block,name:'其他镜头'},injectedRatio:{...skin,ratio:'16:9'},
        scope:{...skin,id:'skin_surface-B'},palette:{...skin,adoptedPalette:{version:2}},
        extraCodes:{...skin,optionIds:['HI06']},alias:{...skin,id:'photographic_color'},
        neutral:{id:'note-neutral',name:'备注',text:'保持中性色彩。',ratio:'16:9'}
      })){
        const c=scene();c.blocks=[item];const tx=new Ledger(c);
        probe('owner/'+mode+'/'+label,()=>tx.preview(),/rebuild/);
        assert.throws(()=>tx.freeze(),/rebuild/);assert.equal(tx.revision,0);
      }
      const withExisting=scene();withExisting.mode=mode;withExisting.blocks=[block];
      withExisting.initial=[new Ledger(withExisting).ticket('TX02','A')];
      const mixed=new Ledger(withExisting);
      assert.deepEqual(mixed.preview().impacts,[{key:'task.ratio',before:'1:1',after:'3:4'}]);
      assert.throws(()=>mixed.freeze(),/reconfirm/);
      const c=scene();c.mode=mode;c.blocks=[structuredClone(block)];const tx=new Ledger(c);
      c.locks=[{scope:['*'],claims:['task.ratio']}];
      probe('owner/'+mode+'/locked override',()=>tx.preview(),/locked-effect/);
      c.locks=[];const p=tx.preview(),impact={key:'task.ratio',before:'1:1',after:'3:4'};
      assert.deepEqual(p.impacts,[impact]);assert.throws(()=>tx.freeze(),/reconfirm/);
      assert.throws(()=>tx.apply(p.id,[],'camera'),/confirm-every/);
      c.blocks[0].ratio='16:9';assert.throws(()=>tx.apply(p.id,p.confirmations,'camera'),/stale-preview/);
      c.blocks=[block];const approved=tx.preview(),rec=tx.apply(approved.id,approved.confirmations,'camera');
      const f=tx.freeze();assert.equal(rec.taskRatio,'3:4');assert.deepEqual(rec.impacts,[impact]);
      assert.equal(rec.bodyDigest,hash(f.send.text));assert.equal(f.send.ratio,'3:4');
      for(const v of Object.values(f.render)){assert.equal(v.ratio,'3:4');assert.ok(v.text.includes('目标画幅：3:4。'));}
      evidence.results['verified-ratio/'+mode]={impact,receiptRatio:rec.taskRatio,send:f.send,keys:f.render[mode].derived};
      c.blocks=[{...block,ratio:'16:9'}];assert.throws(()=>tx.freeze(),/rebuild/);
      const same=scene();same.request.ratio='3:4';same.blocks=[block];
      same.locks=[{scope:['*'],claims:['task.ratio']}];const safe=new Ledger(same);
      adopt(safe,[],'same');assert.equal(safe.freeze().send.ratio,'3:4');
    }
  });
  test('legacy body derivation resolves the eligible subject and honors an existing local lock',()=>{
    const original=new Ledger(scene());adopt(original,[['BF03','A']],'body');
    for(const [mode,v] of Object.entries(original.freeze().render)){
      const c=scene();c.mode=mode;c.blocks=[v.blocks[0]];const tx=new Ledger(c);
      const p=tx.preview();assert.ok(p.impacts.some(d=>d.key==='body/A/frame'&&d.after.includes('BF03')));
      const rec=tx.apply(p.id,p.confirmations,'use-body'),f=tx.freeze();
      assert.ok(f.render[mode].keys.includes(v.keys[0]));assert.equal(rec.bodyDigest,hash(f.send.text));
      c.locks=[{scope:['A'],claims:['body.frame']}];assert.throws(()=>tx.freeze(),/locked-effect/);
      c.locks=[{scope:['B'],claims:['body.frame']}];assert.ok(tx.preview());
      c.targets.B.bodyOptIn=true;c.targets.B.bodyProfile='adult-female';
      probe('ambiguous-body/'+mode,()=>tx.preview(),/rebuild/);
    }
  });
  test('scoped card facts use owner conflicts, locks and authoritative protection in both shots',()=>{
    for(const shot of ['S1','S2'])for(const person of ['A','B']){
      for(const [attr,claim] of Object.entries({'肤色':'baseSkin.protection','肤质':'texture','身材':'body.frame','发型':'appearance.hair','妆容':'appearance.makeup'})){
        const editor={},c=scene(shot,editor),choice=select(c,person,attr,'合成局部属性');
        certify(editor,c,choice);c.locks=[{scope:[person],claims:[claim]}];
        const tx=new Ledger(c);
        for(const mode of ['full','short']){
          c.mode=mode;probe(['card-lock',shot,person,attr,mode].join('/'),()=>tx.preview(),/locked-effect/);
          assert.throws(()=>tx.freeze(),/locked-effect/);
        }
        assert.equal(tx.revision,0);
      }
      const editor={},c=scene(shot,editor),tx=new Ledger(c),choice=select(c,person,'发型','保留短直黑发');
      assert.throws(()=>tx.preview(),/review-card-fact-scope/);
      certify(editor,c,choice);c.locks=[{scope:[person==='A'?'B':'A'],claims:['appearance.hair']}];
      const rec=adopt(tx,[],'card');const frozen=tx.freeze();
      const key='card/'+person+'/发型';assert.ok(rec.impacts.some(d=>d.key===key));
      for(const [mode,v] of Object.entries(frozen.render)){
        assert.ok(v.keys.includes(key));assert.ok(v.text.includes('发型：保留短直黑发'));
        assert.equal(v.text.split('发型：保留短直黑发').length,2);
        assert.deepEqual(v.attachments,c.selected);
        evidence.results[['adopt-card',shot,person,mode].join('/')]={text:v.text,key,derived:v.derived[key],refs:v.attachments};
      }
      const second={},other=scene(shot==='S1'?'S2':'S1',second);
      select(other,person,'发型','保留短直黑发');other.cardSelections=[choice];
      assert.throws(()=>new Ledger(other).preview(),/stale-identity-selection/);
      c.cardSelections=[];c.locks=[{scope:[person],claims:['appearance.hair']}];
      assert.throws(()=>tx.preview(),/locked-effect:previous-card/);assert.throws(()=>tx.freeze(),/reconfirm/);
      c.cardSelections=[choice];c.locks=[];c.draftRevision++;
      assert.throws(()=>tx.freeze(),/review-card-fact-scope/);
      const e={},o=scene(shot,e),q=select(o,person,'肤质','合成肌理');
      certify(e,o,q);const owner=new Ledger(o);
      assert.throws(()=>owner.preview([owner.ticket('TX02',person)]),/semantic-conflict/);
      const m=select(o,person,'妆容','替换指定眼妆');certify(e,o,m);
      if(person==='A'){
        assert.throws(()=>owner.preview(),/protected-fact/);
        const h=select(o,person,'发型','短发，另换外套');certify(e,o,h,['appearance.wardrobe']);
        probe('protected-secondary/'+shot,()=>owner.preview(),/protected-fact/);
      }else{
        const extras=adopt(owner,[],'secondary-makeup');
        assert.ok(extras.impacts.some(x=>x.key==='card/B/妆容'));
        for(const v of Object.values(owner.freeze().render)){
          assert.ok(v.text.includes('替换指定眼妆'));assert.ok(v.text.includes('A · '));
          for(const f of o.requiredFacts)assert.ok(v.text.includes('A · '+f.text));
        }
      }
    }
  });
  test('trusted snapshots, stale reads, duplicate versions, real withdrawals and new readers',()=>{
    const host={},c=scene('S1',host),tx=new Ledger(c),g1=permit(c),g2={...g1,grantRev:2},g3={...g1,grantRev:3};
    const snap=(v,rows)=>host.grantEnvelope(v,'snapshot',rows);
    const s1=snap(1,[g1]),s2=snap(2,[g2]);const log={};
    host.readGrant(s1);adopt(tx,[['V05.graphite','CH']],'first');
    host.readGrant(s2);assert.throws(()=>tx.freeze(),/stale-authority/);
    adopt(tx,[['V05.graphite','CH']],'second');const expected=tx.freeze();
    log.stale=host.readGrant(s1);assert.equal(log.stale,'stale');assert.deepEqual(tx.freeze(),expected);
    log.duplicate=host.readGrant(snap(2,[g2]));assert.equal(log.duplicate,'duplicate');assert.deepEqual(tx.freeze(),expected);
    const foreign={};scene('S1',foreign);
    for(const [label,message,err] of [
      ['other source',foreign.grantEnvelope(3,'snapshot',[g3]),/grant-source/],
      ['forged',{},/grant-source/],
      ['divergent',snap(2,[g1]),/grant-version-conflict/],['silent omission',snap(3,[]),/explicit-revoke/],
      ['older data in new snapshot',snap(3,[g1]),/stale-or-conflicting/],
      ['invalid batch',snap(3,[{...g3,grantId:'other'},g1]),/stale-or-conflicting/]
    ]){
      probe('snapshot/'+label,()=>host.readGrant(message),err);assert.deepEqual(tx.freeze(),expected);
      assert.deepEqual(c.grants,[g2]);
    }
    // A trusted future event changes synchronization state. Keep the assertion
    // that its payload was not adopted, and require completion of its sequence.
    const future=snap(4,[g3]);
    probe('snapshot/gap',()=>host.readGrant(future),/grant-version-gap/);
    assert.throws(()=>tx.freeze(),/grant-sync-pending/);assert.deepEqual(c.grants,[g2]);
    const withdrawn=host.grantEnvelope(3,'revoke',{grantId:g2.grantId,grantRev:2});
    log.withdrawn=host.readGrant(withdrawn);log.repeatedWithdrawal=host.readGrant(withdrawn);
    assert.equal(log.repeatedWithdrawal,'duplicate');assert.deepEqual(c.grants,[]);
    assert.equal(host.readGrant(s2),'stale');assert.throws(()=>host.readGrant(snap(4,[g2])),/grant-version-conflict/);
    assert.throws(()=>tx.freeze(),/grant/);assert.throws(()=>new Ledger(c).ticket('V05.graphite','CH'),/grant/);
    log.updated=host.readGrant(future);
    assert.throws(()=>host.readGrant(snap(5,[g2])),/stale-or-conflicting/);assert.throws(()=>tx.freeze(),/stale-authority/);
    const p=tx.preview([tx.ticket('V05.graphite','CH')]);
    assert.throws(()=>tx.apply(p.id,[],'third'),/confirm-every/);const rec=tx.apply(p.id,p.confirmations,'third');
    assert.equal(tx.freeze().authorizations[0].grantRev,3);
    evidence.results.monotonic={...log,revisions:rec.revision,finalGrant:tx.freeze().authorizations};
  });
}
test.after(()=>writeFileSync(process.env.PORTRAIT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n'));
