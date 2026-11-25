import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=process.env.PORTRAIT_FIXTURE_ROOT;
// Retained R02 historical suite. replay.py extracts this suite and its original implementation from d075f5e.
const {Ledger,resolveTechnique,readHistory,vocabulary,checkAttachments}=await import(pathToFileURL(join(root,'contract.mjs')));
const shared=name=>import(pathToFileURL(join(root,'src/shared',name+'.ts')));
const {builtinLibraries:libs}=await shared('parameter-catalog');
const {blank,preview}=await shared('configurator');
const {makeSnapshot,generationPrompt,snapshotReferences}=await shared('domain');
const {DEFAULT_PREFS}=await shared('defaults');
const art=JSON.parse(readFileSync(join(root,'art.json')));
const versions={camera_variation:'1.0.0',female_body:'1.0.0',lighting:'1.0',
  image_quality:'2.0',skin_surface:'2.0',photographic_color:'1.0.0-s02'};
const look={id:'test-night',revision:'synthetic-1'};
const evidence={versions,artVersion:art.libraryVersion,cases:{}};
const person=(id)=>({kind:'person',rev:1,shot:'S1',scope:[id],card:id+'-card',cardRev:1,wardrobeRev:1});
function context(){
  const selected=['A','B'].map(target=>({asset:target+'photo',revision:1,target,role:'identity',
    card:target+'-card',cardRev:1,shot:'S1'}));
  const assets=Object.fromEntries(selected.map(r=>[r.asset,{card:r.card,revision:1,
    uses:[{channel:'offline',role:'identity',target:r.target}]}]));
  return {draftId:'offline',epoch:1,shot:'S1',shotRev:2,channel:'offline',grants:[],
    modules:Object.fromEntries(Object.entries(versions).map(([id,version])=>[id,{version,userRevision:0,adapter:1}])),
    selected,assets:{...assets,otherCostume:{revision:2,uses:[{channel:'offline',role:'pose',target:'A'}]}},locks:[],
    targets:{frame:{kind:'frame',shot:'S1',scope:['*']},flash:{kind:'lamp',shot:'S1',scope:['A','B']},
      A:person('A'),B:person('B'),brooch:{kind:'object',rev:1,shot:'S1'},
      XS:{kind:'leaf',parent:'brooch',rev:1,shot:'S1'},CH:{kind:'leaf',parent:'A',rev:1,shot:'S1'},
      CH2:{kind:'leaf',parent:'B',rev:1,shot:'S1'}}};
}
const cards=['A','B'].map(id=>({id:id+'-card',name:'合成角色'+id,tags:[],description:'',
  mainSourceId:id+'photo',sourceIds:[id+'photo'],referenceAssetIds:[id+'photo'],versions:[],createdAt:1,updatedAt:1}));
const baseText='指定 Cosplay 服装按角色各自的原设定保留。A 的领口、纹章与道具固定，B 的衣装独立。保留二人脸形、姿态及背景青灰。';
function compile(active, text=baseText, styleForMode=()=>[]){
  const result={};
  for(const compact of [false,true]){
    const groups=Map.groupBy(active,r=>JSON.stringify([r.owner,r.target]));
    const blocks=[];
    for(const rows of groups.values()){
      const {owner,target}=rows[0], lib=libs[owner], choice=blank();
      let selections=choice.selections;
      if(owner==='lighting'){
        choice.layers=[{enabled:true,selections:{},custom_values:{}}];selections=choice.layers[0].selections;
      }
      for(const r of rows)selections[r.variable]=[r.option];
      const out=preview(lib,choice,compact);
      assert.deepEqual(out.codes.map(s=>s.split('·').at(-1)).sort(),rows.map(r=>r.option).sort());
      assert.deepEqual(out.issues,[]);
      blocks.push({id:owner+'-'+target,name:lib.name+' · '+target,text:out.text});
    }
    blocks.push(...styleForMode(compact));
    const inputs={source:false,identity:true,recipe:true,decompose:false,white:false,additionalCardIds:['B-card'],parameters:blocks};
    const snap=makeSnapshot({kind:'generate',mode:'reference',characterId:'A-card',prompt:text,
      sourceId:'otherCostume',inputs},cards,[],DEFAULT_PREFS,[]);
    result[compact?'short':'full']={text:generationPrompt(snap),attachments:snapshotReferences(snap),blocks,
      roles:[snap.identity,...snap.additionalIdentities].map(p=>[p.cardId,p.referenceIds])};
  }
  return result;
}
function row(option,target){
  const [owner,variable]=vocabulary[option];
  return {id:option,owner,version:versions[owner],variable,option,target,shot:'S1'};
}
const nightRows=()=>[row('LS04','flash'),row('HI06','frame'),row('HI05','frame'),row('CS11','frame'),
  row('PC_F02_TONAL_BLUE_VIOLET_PINK','frame'),row('SE03','frame'),row('TX02','A'),
  row('MK05','A'),row('PP07','frame'),row('PC_H01_SKIN_POLICY_BASE','A')];
const lockContext=()=>{const ctx=context();ctx.locks=[
  {scope:['background'],claims:['output.hue']},{scope:['A'],claims:['appearance.makeup']}];return ctx;};
const engine=(ctx=context())=>new Ledger(ctx,libs,compile);
const pair=Object.entries;

test('fixed libraries, presets and genuine embedded options',()=>{
  assert.deepEqual(Object.fromEntries(pair(libs).map(([id,l])=>[id,l.version])),versions);
  assert.equal(art.libraryVersion,'d1-647074d-r3');
  for(const [owner,preset,options] of [
    ['image_quality','IQ07',['CS11','HI06']],['image_quality','IQ11',['CS11','HI06']],
    ['lighting','LIGHT18',['LS04']],['skin_surface','SKIN07',['TX02','MK05']],
    ['photographic_color','PC_PRE_PHOTO_019',['PC_F02_TONAL_BLUE_VIOLET_PINK']],
    ['photographic_color','PC_PRE_ART_002',['PC_A01_HUE_BIAS_ROSE']]]){
    const p=libs[owner].presets.find(x=>x.id===preset);
    const members=[p,...p.layers??[]].flatMap(part=>Object.values(part.selections).flat());
    for(const o of options)assert.ok(members.includes(o),preset+' '+o);
  }
});

test('night CCD, skin and background locks, physical flash versus clipping; actual final texts',()=>{
  const tx=engine(lockContext()),p=tx.preview(look,nightRows());
  assert.equal(tx.serial,0);
  const rejected=p.rows.filter(r=>r.state==='blocked').map(r=>r.id);
  assert.deepEqual(rejected,['CS11','PC_F02_TONAL_BLUE_VIOLET_PINK','MK05','PP07']);
  assert.ok(p.conflicts.some(([a,b])=>a==='LS04'&&b==='HI06'));
  assert.throws(()=>tx.apply(p.id,['LS04','HI06'],'bad'),/semantic-conflict/);
  assert.deepEqual(tx.values,{});
  const selected=['LS04','HI05','SE03','TX02','PC_H01_SKIN_POLICY_BASE'];
  tx.apply(p.id,selected,'night');
  const frozen=tx.freeze();
  for(const [mode,v] of pair(frozen.render)){
    assert.ok(v.text.includes(baseText));
    for(const id of selected){
      const [owner,variable]=vocabulary[id],o=libs[owner].variables.find(v=>v.id===variable).options.find(o=>o.id===id);
      const phrase=mode==='full'?o.prompt:(o.semantic?.phrase||o.short_prompt||o.prompt);
      assert.equal(v.text.split(phrase.replace(/[。；，、\s]+$/u,'')).length-1,1,id+' '+mode);
    }
    for(const no of ['缎面底妆','数码感的缎面','直闪局部过曝','复古CCD冷青倾向','专业美妆精修']) assert.ok(!v.text.includes(no));
    assert.deepEqual(v.attachments,['Aphoto','Bphoto']);
    assert.deepEqual(v.roles,[['A-card',['Aphoto']],['B-card',['Bphoto']]]);
  }
  evidence.cases.night={selected,rejected,conflicts:p.conflicts,...frozen.render};
});

test('without hue lock, mutually overlapping owners need explicit choice; Sugar Rot emits only selected palette intent',()=>{
  const tx=engine(),p=tx.preview(look,[row('CS11','frame'),row('PC_A01_HUE_BIAS_ROSE','frame')]);
  assert.throws(()=>tx.apply(p.id,p.rows.map(r=>r.id),'both'),/semantic-conflict/);
  tx.apply(p.id,['PC_A01_HUE_BIAS_ROSE'],'one');
  const {render}=tx.freeze();
  for(const v of Object.values(render)){
    assert.match(v.text,/玫瑰灰粉/);
    assert.doesNotMatch(v.text,/缎面底妆|复古CCD冷青|糖霜裂纹/);
  }
  evidence.cases.sugar=render;
});

test('stale group, modified asset or user module version, explicit selection, idempotent undo and ABA',()=>{
  for(const change of [ctx=>ctx.assets.Aphoto.revision++,ctx=>ctx.modules.lighting.userRevision++,ctx=>ctx.locks.push({scope:['A'],claims:['texture']})]){
    const tx=engine(),p=tx.preview(look,nightRows());change(tx.ctx);
    assert.throws(()=>tx.apply(p.id,['TX02','LS04'],'old'),/stale-preview/);assert.equal(tx.serial,0);
  }
  const tx=engine(),p=tx.preview(look,[row('HI05','frame'),row('TX02','A')]);
  const first=tx.apply(p.id,['TX02'],'a');
  assert.deepEqual(tx.apply(p.id,['TX02'],'a'),first);
  assert.throws(()=>tx.apply(p.id,['HI05'],'a'),/request-reuse/);
  assert.throws(()=>tx.apply(p.id,['HI05'],'b'),/stale-preview/);
  const f=tx.freeze(),undo=tx.undo('a','u');
  assert.deepEqual(tx.undo('a','u'),undo);assert.deepEqual(tx.values,{});
  tx.apply(tx.preview(look,[row('TX02','A')]).id,['TX02'],'new');
  assert.throws(()=>tx.undo('a','old-undo'),/stale-generation/);
  tx.ctx.epoch++;tx.ctx.targets.A.cardRev++;
  assert.throws(()=>tx.freeze(),/reconfirm-context/);assert.throws(()=>tx.undo('new','u2'),/stale-context/);
  assert.equal(f.subjects.find(([id])=>id==='A')[1].cardRev,1);
  assert.equal(readHistory(f,[]),'opaque-readonly');
  assert.equal(readHistory(f,['portrait-look.r02']),'frozen-readonly');
  assert.equal(readHistory({prompt:'历史原文'},[]),'legacy-reader');
});

test('same shadow grade, two real owners: confirm one, trace its final text and protect other edits on undo',()=>{
  const shade=row('CG02','frame'),palette=row('PC_F02_TONAL_BLUE_VIOLET_PINK','frame');
  const decisions={};
  for(const winner of [shade,palette]){
    const tx=engine(),p=tx.preview(look,[shade,palette]);
    assert.throws(()=>tx.apply(p.id,[shade.id,palette.id],'collision'),/semantic-conflict/);
    const receipt=tx.apply(p.id,[winner.id],'chosen');
    assert.equal(tx.preview(look,[winner]).rows[0].state,'unchanged');
    const v=tx.freeze().render;
    for(const mode of ['full','short']){
      const {blocks,text}=v[mode];assert.equal(blocks.length,1);
      assert.equal(blocks[0].id,winner.owner+'-frame');assert.ok(text.includes(blocks[0].text));
      assert.ok(!text.includes(winner===shade?'灰紫':'冷青阴影'));
    }
    tx.apply(tx.preview(look,[row('TX02','B')]).id,['TX02'],'other');
    tx.undo('chosen','undo');
    assert.deepEqual(Object.values(tx.values).map(r=>r.option),['TX02']);
    decisions[winner.owner]={winningKey:receipt.changes[0].key,full:v.full.blocks,short:v.short.blocks};
  }
  evidence.cases.shadow=decisions;
});

test('owner or version forgery, immutable identity, missing bindings and discussion options all fail closed',()=>{
  const tx=engine(),r=row('TX02','A');
  for(const patch of [{owner:'lighting'},{version:'7e9314b'},{variable:'identity'},{option:'replace-wardrobe'},
     {target:'flash'},{target:'unknown'},{shot:'S2'}]){
    const p=tx.preview(look,[{...r,...patch}]);assert.equal(p.rows[0].state,'blocked');
    assert.throws(()=>tx.apply(p.id,['TX02'],'attempt'),/blocked-selection/);assert.deepEqual(tx.values,{});
  }
});

test('target normalization preserves leaf boundaries, one person, one shot, one property; revoked grant stays unusable',()=>{
  const ctx=context(), t={selector:'personRegion',parent:'A',leaf:'CH',option:'V05.graphite',property:'overlayMedium',shot:'S1',preset:'AS31'};
  const grant={draft:'offline',epoch:1,channel:'offline',shot:'S1',shotRev:2,parent:'A',parentRev:1,card:'A-card',cardRev:1,
    wardrobeRev:1,leaf:'CH',leafRev:1,property:'overlayMedium',option:'V05.graphite',operation:'graphite'};
  assert.throws(()=>resolveTechnique(ctx,art,t),/leaf-grant/);ctx.grants.push(grant);
  assert.equal(resolveTechnique(ctx,art,t).hostType,'personRegion');
  for(const [mutation,patch,reason] of [
    [()=>{},{parent:'B',leaf:'CH2'},/leaf-grant/],[()=>{},{leaf:'CH2'},/leaf-binding/],
    [c=>{c.channel='other';},{},/leaf-grant/],[c=>{c.targets.A.cardRev++;},{},/leaf-grant/],
    [c=>{c.shot='S2';for(const n of Object.values(c.targets))n.shot='S2';},{shot:'S2'},/leaf-grant/],
    [c=>{c.grants=[];},{},/leaf-grant/],[()=>{},{option:'V04.ps37-garment-medium-r02',property:'baseMedium'},/unreviewed/],
    [()=>{},{option:'V04.photography',property:'baseMedium'},/unsupported-target/],
    [()=>{},{option:'V23.form-hatch',property:'strokeDirection'},/leaf-grant/]]){
      const c=structuredClone(ctx);mutation(c);assert.throws(()=>resolveTechnique(c,art,{...t,...patch}),reason);
  }
  const detail={selector:'objectRegion',parent:'brooch',leaf:'XS',option:'V05.screen-ink',property:'overlayMedium',shot:'S1',preset:'AS07'};
  assert.equal(resolveTechnique(ctx,art,detail).hostType,'object');
  assert.throws(()=>resolveTechnique(ctx,art,{...detail,option:'V05.cut-paper'}),/unsupported/);
  assert.throws(()=>resolveTechnique(ctx,art,{...detail,leaf:'CH'}),/leaf-binding/);
  const byShot={};
  for(const shot of ['S1','S2']){
    const current=structuredClone(ctx);current.shot=shot;
    for(const n of Object.values(current.targets))n.shot=shot;
    // Each shot explicitly confirms its own object effect; only S1 has the person grant.
    const offered=[{...t,shot},{...detail,shot}];
    const accepted=offered.filter(x=>{
      try {resolveTechnique(current,art,x);return true;}
      catch(e){if(e.message!=='leaf-grant')throw e;return false;}
    });
    const render=compile([],baseText,compact=>accepted.map(x=>({
      id:'art-'+x.leaf,name:'局部媒介',text:art.options.find(o=>o.id===x.option)[compact?'short':'full']
        .replace('{target}',x.parent+'/'+x.leaf)
    })));
    for(const v of Object.values(render)){
      assert.equal(v.text.includes('A/CH'),shot==='S1');assert.ok(!v.text.includes('B/CH'));
      assert.ok(v.text.includes('brooch/XS'));assert.deepEqual(v.attachments,['Aphoto','Bphoto']);
    }
    byShot[shot]={keys:accepted.map(x=>[shot,x.parent,x.leaf,x.property]),render};
  }
  evidence.cases.regions=byShot;
});

test('identity references require current role, person, channel and revision, including for Cosplay',()=>{
  const ctx=context();
  const selected=['A','B'].map(target=>({asset:target+'photo',revision:1,target,role:'identity',
    card:target+'-card',cardRev:1,shot:'S1'}));
  for(const r of selected)ctx.assets[r.asset]={card:r.card,revision:r.revision,uses:[{channel:ctx.channel,role:r.role,target:r.target}]};
  ctx.assets.otherCostume={revision:2,uses:[{channel:ctx.channel,role:'pose',target:'A'}]};
  const ids=compile([]).full.attachments;
  assert.deepEqual(checkAttachments(ctx,selected,ids),selected);
  assert.throws(()=>checkAttachments(ctx,selected,[...ids,'otherCostume']),/attachment-order/);
  assert.throws(()=>checkAttachments(ctx,[{...selected[0],target:'B'},selected[1]],ids),/attachment-permission/);
  assert.throws(()=>checkAttachments(ctx,[{...selected[0],cardRev:2},selected[1]],ids),/reference-person/);
  assert.throws(()=>checkAttachments(ctx,[{asset:'otherCostume',revision:2,target:'A',shot:'S1',role:'wardrobe'}],['otherCostume']),/attachment-permission/);
  ctx.channel='another-provider';assert.throws(()=>checkAttachments(ctx,selected,ids),/attachment-permission/);
});

test.after(()=>{
  if(process.env.PORTRAIT_EVIDENCE)writeFileSync(process.env.PORTRAIT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n');
});
