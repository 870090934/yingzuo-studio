import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {currentGrant,currentProfile} from './host-authority.mjs';
import {exactGrant,ledgerCoordinates} from './grant-key.mjs';
import {createHash} from 'node:crypto';

// Only the verification launcher supplies an immutable S02 archive. No injectable compiler callback.
const root=process.env.PORTRAIT_FIXTURE_ROOT;
const shared=file=>import(pathToFileURL(join(root,'src/shared',file+'.ts')));
export const {builtinLibraries:libs}=await shared('parameter-catalog');
export const {blank,preview,effective,fromPreset}=await shared('configurator');
export const {makeSnapshot,generationPrompt,snapshotReferences}=await shared('domain');
export const {DEFAULT_PREFS}=await shared('defaults');
export const art=JSON.parse(readFileSync(join(root,'art.json')));
export const S02='7e9314bf03709e67e10840bdcd463c700659fbdc', D1='ec6053fd46be75c6bec06ba4e148fc126cb7bf32';
export const must=(ok,reason)=>{if(!ok)throw Error(reason);};
export const ref=v=>typeof v==='string'&&v.trim().length>0;
export const revision=v=>Number.isSafeInteger(v)&&v>0;
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
export const libraryDigests=Object.freeze(Object.fromEntries(Object.entries({...libs,ArtStyle:art}).map(([id,library])=>[id,hash(library)])));

export const semantics={
  LS04:['lighting','LS','lamp.source','lamp',['flash']],
  HI05:['image_quality','highlights','sensor.highlights','frame',['highlights']],
  HI06:['image_quality','highlights','sensor.highlights','frame',['highlights','flash']],
  SE03:['image_quality','sensor','sensor.medium','frame',['sensor']],
  CS11:['image_quality','color_science','camera.science','frame',['output.hue']],
  CG02:['image_quality','grading','grade.shadow','frame',['grade.shadow','output.hue']],
  PP07:['image_quality','post','image.retouch','frame',['retouch','appearance.makeup']],
  TX02:['skin_surface','texture','skin.microtexture','person',['texture']],
  MK05:['skin_surface','makeup','makeup.finish','person',['appearance.makeup']],
  PC_F02_TONAL_BLUE_VIOLET_PINK:['photographic_color','PC_F02_TONAL','grade.palette','frame',['output.hue','grade.shadow']],
  PC_A01_HUE_BIAS_ROSE:['photographic_color','PC_A01_HUE_BIAS','grade.hueBias','frame',['output.hue']],
  PC_H01_SKIN_POLICY_BASE:['photographic_color','PC_H01_SKIN_POLICY','grade.protectSkin','person',['baseSkin.protection']],
  R02:['camera_variation','aspect_ratio','camera.aspect','frame',['camera.aspect','task.ratio']],
  BT03:['female_body','base_type','body.base_type','person',['body.base_type']],
  BF03:['female_body','frame','body.frame','person',['body.frame']],
};

export function resolve(ctx,option,target){
  const node=ctx.targets[target],tech=art.options.find(o=>o.id===option);
  let [owner,variable,property,kind,claims]=semantics[option]??[];
  // Only two audited offline operations have adapters here; a research catalog is never a registry.
  if(tech){
    must(['V05.graphite','V05.screen-ink'].includes(option),'unsupported-technique');
    owner='ArtStyle';variable=tech.variableId;property=tech.typedMeaning.property;kind='leaf';claims=[property];
  }
  must(owner && node?.kind===kind && node.shot===ctx.shot,'target-or-option');
  const m=ctx.modules[owner], lib=libs[owner];
  const version=tech?art.libraryVersion:lib.version, commit=tech?D1:S02;
  must(m?.sourceCommit===commit && m.libraryVersion===version && m.libraryDigest===libraryDigests[owner] && Number.isSafeInteger(m.userRevision) &&
    m.userRevision>=0 && m.adapterVersion==='offline-r03.1','owner-version');
  const layer=ctx.layers[node.layerId];
  must(ref(ctx.project)&&ref(ctx.draft)&&ref(ctx.shot)&&ref(ctx.channel)&&revision(ctx.epoch)&&revision(ctx.shotRev) &&
    revision(node.rev)&&ref(target)&&ref(node.layerId)&&layer?.target===target&&revision(layer.rev),'address');
  const parent=kind==='leaf'?ctx.targets[node.parent]:node;
  must(parent?.shot===ctx.shot&&revision(parent.rev),'parent');
  const subject=parent.kind==='person';
  if(subject)must(ref(parent.card)&&revision(parent.cardRev)&&revision(parent.wardrobeRev),'subject-revisions');
  const address={project:ctx.project,draft:ctx.draft,shot:ctx.shot,shotRev:ctx.shotRev,
    instance:kind==='leaf'?node.parent:target,instanceRev:parent.rev,leaf:kind==='leaf'?target:'*',
    leafRev:node.rev,layerId:node.layerId,layerRev:layer.rev,property};
  let authorization=null;
  if(tech){
    const hostType=subject?'personRegion':parent.kind;
    const preset=subject?'AS31':'AS07', source=art.presets.find(x=>x.presetId===preset);
    must(tech.typedMeaning.targetTypes.includes(hostType)&&
      [...source.editableOptionIds??[],...source.selections.map(s=>s.optionId)].includes(option),'technique-binding');
    if(subject){
      const operation=tech.requiresContext?.requiredValues.operation;
      must(ref(operation),'grant-operation');
      authorization={...address,card:parent.card,cardRev:parent.cardRev,wardrobeRev:parent.wardrobeRev,
        channel:ctx.channel,epoch:ctx.epoch,draftRevision:ctx.draftRevision,owner,option,operation};
      const request=ledgerCoordinates(authorization);
      const grants=ctx.grants.filter(g=>currentGrant(ctx,g)&&ref(g.grantId)&&revision(g.grantRev)&&g.status==='active'
        &&g.project===ctx.project&&g.layerId===node.layerId&&g.layerRev===layer.rev);
      const decision=exactGrant(request,[request],grants.map(record=>({...ledgerCoordinates(record),record})));
      must(decision.grant,'grant-stale-authority:'+decision.reason);
      authorization=decision.grant.record;
    }
  }else{
    const o=lib.variables.find(v=>v.id===variable)?.options.find(x=>x.id===option);
    must(o,'unsupported-option');
    if(owner==='female_body'){
      must(parent.bodyProfile==='adult-female'&&parent.bodyOptIn===true,'body-applicability');
      claims=[...claims,...Object.keys(o.defaults??{}).map(k=>'body.'+k)];
    }
  }
  // IQ and palette instructions are global even when the host's display selection is narrowed.
  const scope=kind==='frame'||kind==='lamp'?['*']:kind==='leaf'?[target,node.parent]:[target];
  const ticket={owner,variable,option,target,...m,address,grantRef:authorization?[authorization.grantId,authorization.grantRev]:null,
    ...(authorization?{authorizedKey:ledgerCoordinates(authorization)}:{}),
    subject:subject?{card:parent.card,cardRev:parent.cardRev,wardrobeRev:parent.wardrobeRev}:null};
  return {ticket,key:JSON.stringify(Object.values(address)),claims,scope,authorization};
}

export function attachments(ctx,snap,text){
  must(snap.provider===ctx.channel,'snapshot-channel');
  const actual=[];
  function add(asset,role,purposes,target,card=null){
    const node=ctx.targets[target],a=ctx.assets[asset];
    must(a&&revision(a.rev)&&ref(a.content)&&a.content===hash(a.bytes)&&node?.shot===ctx.shot&&revision(node.rev),'asset-revision');
    if(role==='identity')must(node.card===card&&a.card===card&&revision(node.cardRev)&&
      ctx.cards.some(c=>c.id===card&&c.updatedAt===node.cardRev&&hash(c)===node.cardContent),'identity-asset');
    const expected={index:actual.length+1,asset,assetRev:a.rev,content:a.content,role,purposes,target,
      targetRev:node.rev,region:'*',card,cardRev:card?node.cardRev:null,shot:ctx.shot,shotRev:ctx.shotRev,channel:ctx.channel};
    must(a.rights.some(r=>hash(r)===hash({...expected,index:undefined})),'asset-rights');
    actual.push(expected);
  }
  if(snap.inputs.white){
    const header='逐图用途：\n', start=text.indexOf(header);
    must(start>=0,'missing-role-text');
    const lines=text.slice(start+header.length).split('\n');
    const offset=snap.identity?.referenceIds?.length?0:1;
    for(const [i,id] of [snap.inputs.whiteId,...snap.inputs.extraWhiteIds??[]].entries()){
      const slot=actual.length+1;
      const line=lines[offset+slot-1];
      const prefix=i===0?'是白模图，用于':'也是白模参考，仅参考对应';
      const labels=i===0?[['姿势','pose'],['身体布局','body-layout'],['场景','scene'],['构图','composition'],['服装','clothing'],['光照','lighting']]:
        [['姿态','pose'],['空间','space'],['服装','clothing'],['光照','lighting']];
      const phrase=labels.slice(0,-1).map(([word])=>word).join('、')+'与'+labels.at(-1)[0];
      const expected='第'+slot+'张图'+prefix+phrase+(i===0?'参考；':'。');
      must(line?.startsWith(expected),'unmapped-white-instruction');
      add(id,'white',labels.map(([,purpose])=>purpose),'frame');
    }
  }
  for(const identity of [snap.identity,...snap.additionalIdentities??[]].filter(Boolean)){
    const bindings=Object.entries(ctx.targets).filter(([,n])=>n.shot===ctx.shot && n.kind==='person'&&n.card===identity.cardId);
    must(bindings.length===1,'identity-binding');
    for(const id of identity.referenceIds)add(id,'identity',['identity'],bindings[0][0],identity.cardId);
  }
  must(hash(actual.map(x=>x.asset))===hash(snapshotReferences(snap)),'unmapped-slot');
  must(hash(actual)===hash(ctx.selected),'attachment-manifest');
  return actual;
}

export function clothing(ctx){
  must(sameProfile(ctx),'required-fact-profile');
  return ctx.requiredFacts.map(binding=>{
    const {key}=binding,f=ctx.facts[key],p=ctx.targets[f?.person],s=ctx.sources[f?.source];
    must(f && hash(binding)===hash(f),'required-fact-binding');
    must(f&&ref(f.text)&&f.key===key&&p?.kind==='person'&&p.shot===ctx.shot&&p.rev===f.personRev&&
      revision(f.personRev)&&f.shot===ctx.shot&&revision(f.shotRev)&&f.shotRev===ctx.shotRev&&
      revision(f.wardrobeRev)&&p.wardrobeRev===f.wardrobeRev&&s?.person===f.person&&
      s.shot===ctx.shot&&ref(f.sourceRev)&&s.rev===f.sourceRev,'locked-fact');
    return f;
  });
}

function sameProfile(ctx){
  const p=ctx.protection;
  if(!p||!ref(p.id)||!revision(p.revision)||p.shot!==ctx.shot||p.shotRev!==ctx.shotRev)return false;
  const authoritative=currentProfile(ctx);
  return !!authoritative && hash(authoritative)===hash(p) && hash(p.bindings)===hash(ctx.requiredFacts)&&ctx.requiredFacts.every(f=>f.person===p.person&&f.wardrobeRev===p.wardrobeRev);
}

export function verifyFacts(required,actual,text){
  must(hash(required)===hash(actual),'missing-fact-key');
  for(const f of required)must(text.includes(f.person+' · '+f.text),'fact-text-lost');
}

// Recognize complete phrases from the pinned owners, including S02's compact semantic.phrase.
// Unstructured edits still need an independent, content-bound review in contract.mjs.
export function emittedOptions(text){
  return Object.entries(semantics).filter(([id,[owner,variable]])=>{
    const o=libs[owner].variables.find(v=>v.id===variable).options.find(o=>o.id===id);
    return [o.prompt,o.short_prompt,o.semantic?.phrase].filter(Boolean).some(value=>{
      const phrase=value.trim().replace(/[。；，、\s]+$/u,'');
      for(let offset=text.indexOf(phrase);offset>=0;offset=text.indexOf(phrase,offset+1)){
        if((offset===0||/[：:；。、\s]/u.test(text[offset-1])) &&
          (offset+phrase.length===text.length||/[；。、\s]/u.test(text[offset+phrase.length])))return true;
      }
      return false;
    });
  }).map(([id])=>id);
}

// Rebuild a legacy block with its pinned owner. Matching some words cannot
// license additional prose, custom values, unknown variables or mixed scopes.
export function recoverBlock(ctx,block){
  const ids=emittedOptions(block.text);
  const rows=[];
  for(const id of ids){
    const [owner,, ,kind]=semantics[id];
    const candidates=Object.keys(ctx.targets).filter(target=>ctx.targets[target].kind===kind &&
      block.id===(['camera_variation','female_body'].includes(owner)?owner:owner+'-'+target));
    must(candidates.length===1,'rebuild-owner-block');
    rows.push(resolve(ctx,id,candidates[0]));
  }
  must(rows.length>0&&new Set(rows.map(r=>r.ticket.owner)).size===1,'rebuild-owner-block');
  const owner=rows[0].ticket.owner,choice=blank();
  let fields=choice.selections;
  if(owner==='lighting'){choice.layers=[{enabled:true,selections:{},custom_values:{}}];fields=choice.layers[0].selections;}
  for(const {ticket:t} of rows)(fields[t.variable]??=[]).push(t.option);
  must([false,true].some(compact=>{
    const result=preview(libs[owner],choice,compact);
    return !result.issues.length&&result.text===block.text;
  }),'rebuild-owner-block');
  return rows;
}

function projectIdentities(ctx,snap){
  const selections=ctx.cardSelections??[];
  const used=new Set();
  for(const id of [snap.identity,...snap.additionalIdentities??[]].filter(Boolean)){
    const target=Object.entries(ctx.targets).find(([,p])=>p.kind==='person'&&p.card===id.cardId&&p.shot===ctx.shot);
    must(target,'identity-binding');
    const [instance,p]=target,card=ctx.cards.find(c=>c.id===id.cardId);
    const facts=[];
    for(const choice of selections.filter(x=>x.person===instance)){
      must(choice.shot===ctx.shot&&choice.shotRev===ctx.shotRev&&choice.draft===ctx.draft&&choice.epoch===ctx.epoch&&
        choice.card===card.id&&choice.cardRev===p.cardRev&&choice.cardContent===p.cardContent&&choice.personRev===p.rev,
        'stale-identity-selection');
      const fact=card.portraitFacts?.[choice.attribute];
      must(['肤色','肤质','身材','发型','妆容'].includes(choice.attribute)&&ref(fact)&&hash(fact)===choice.valueDigest,
        'identity-attribute');
      facts.push(choice.attribute+'：'+fact);used.add(choice);
    }
    id.description='人物卡用于面部身份结构（基础脸型、五官比例和正侧轮廓）。'+
      (facts.length?'本镜明确选用的附加属性：'+facts.join('；'):'其他外观依本镜创作要求。');
  }
  must(used.size===selections.length,'unbound-identity-selection');
  // Broad keep switches would reintroduce card-wide appearance. Only per-person
  // fact selections above can contribute that text to this offline adapter.
  must(!(snap.preserveFrom?.identity??[]).some(x=>!['人物','五官'].includes(x)),'select-card-attribute-per-person');
}

export function compile(ctx,rows){
  const facts=clothing(ctx), modes={};
  for(const mode of ['full','short']){
    const compact=mode==='short',blocks=structuredClone(ctx.blocks),keys=[],derived={};
    for(const group of Map.groupBy(rows,r=>JSON.stringify([r.ticket.owner,r.ticket.target])).values()){
      const {owner,target}=group[0].ticket;
      if(owner==='ArtStyle'){
        const text=group.map(r=>art.options.find(o=>o.id===r.ticket.option)[mode].replace('{target}',r.ticket.address.instance+'/'+target)).join('。');
        blocks.push({id:'art-'+target,name:'局部画法',text});
      }else{
        const lib=libs[owner],choice=blank();
        let fields=choice.selections;
        if(owner==='lighting'){choice.layers=[{enabled:true,selections:{},custom_values:{}}];fields=choice.layers[0].selections;}
        for(const {ticket:t} of group)fields[t.variable]=[t.option];
        const out=preview(lib,choice,compact);
        must(!out.issues.length&&group.every(r=>out.codes.some(s=>s.split('·').at(-1)===r.ticket.option)),'owner-compile');
        const block={id:['camera_variation','female_body'].includes(owner)?owner:owner+'-'+target,name:lib.name+' · '+target,text:out.text};
        if(owner==='camera_variation'){
          const selected=effective(lib,choice).aspect_ratio[0];
          const label=lib.variables.find(v=>v.id==='aspect_ratio').options.find(o=>o.id===selected).name;
          const ratio=label.match(/\d+(?:\.\d+)?:\d+/)?.[0];
          block.ratio=['1:1','3:4','4:3','9:16','16:9'].includes(ratio)?ratio:'auto';
          derived['task.ratio']=block.ratio;
        }
        if(owner==='female_body'){
          for(const [k,v] of Object.entries(effective(lib,choice)))derived['body/'+target+'/'+k]=v;
        }
        blocks.push(block);
      }
      keys.push(...group.map(r=>r.key));
    }
    const factLines=facts.map(f=>f.person+' · '+f.text);
    const prompt=[ctx.handwritten,...factLines].filter(Boolean).join('\n');
    const req={...ctx.request,prompt,inputs:{...ctx.request.inputs,parameters:blocks}};
    const snap=makeSnapshot(req,ctx.cards,[],DEFAULT_PREFS,[]);
    projectIdentities(ctx,snap);
    const text=generationPrompt(snap);
    const refs=attachments(ctx,snap,text);
    must(!ctx.handwritten||text.includes(ctx.handwritten),'handwritten-lost');
    for(const b of blocks)must(text.includes(b.text),'owner-text-lost');
    const activeIds=rows.map(r=>r.ticket.option);
    const compiledHue=emittedOptions(text).filter(id=>semantics[id][4].includes('output.hue'));
    if(compiledHue.length){
      must(!/中性(?:色彩|色调)|不要冷青/u.test([ctx.handwritten,...ctx.blocks.map(b=>b.text)].join('\n')),'final-hue-conflict');
      must(!ctx.locks.some(l=>l.claims.includes('output.hue')&&l.scope.length),'final-global-hue-lock');
    }
    const newlyEmitted=emittedOptions(blocks.slice(ctx.blocks.length).map(b=>b.text).join('\n'));
    for(const id of newlyEmitted){
      // A base body option may emit its real library defaults; these are listed as derived keys.
      must(activeIds.includes(id)||Object.values(derived).some(v=>Array.isArray(v)&&v.includes(id)),'unconfirmed-compiled-option:'+id);
    }
    verifyFacts(ctx.requiredFacts,facts,text);
    modes[mode]={text,attachments:refs,keys:keys.sort(),facts,derived,ratio:snap.ratio,blocks};
  }
  must(hash(modes.full.keys)===hash(modes.short.keys)&&hash(modes.full.derived)===hash(modes.short.derived),'mode-drift');
  return modes;
}
