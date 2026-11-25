import {bindHost} from './host-authority.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {libs,art,S02,D1,hash,libraryDigests} from './owners.mjs';

// Only non-executable protection facts from #24 are used in this synthetic scene.
const delta=JSON.parse(readFileSync(join(process.env.PORTRAIT_FIXTURE_ROOT,'research.json')));
const profile=delta.protections.profiles.find(p=>p.id==='COS-WARDROBE');
export const factKeys=profile.anchors.map(a=>a.key);

// Construct the trusted revision directly from fixed #24 bytes and the host's
// shot/subject binding, before any draft view or mutable fact cache exists.
function wardrobeArchive(shot){
  const bindings=profile.anchors.map(a=>({
    key:a.key,text:a.key==='cos.prop.folding-shape'?a.phrase+'（折扇）':a.phrase,
    person:'A',personRev:4,wardrobeRev:2,shot,shotRev:3,source:a.src.sourceId,sourceRev:a.src.revision
  }));
  return {id:profile.id,revision:1,person:'A',wardrobeRev:2,shot,shotRev:3,bindings};
}
const fixtureAuthorities=new WeakMap();
export function scene(shot='S1',hostEditor){
  const cards=['A','B'].map(id=>({id:'card-'+id,name:'合成角色'+id,description:'',tags:[],sourceIds:['ref-'+id],
    mainSourceId:'ref-'+id,referenceAssetIds:['ref-'+id],versions:[],createdAt:1,updatedAt:2}));
  const ctx={project:'studio',draft:'draft-1',draftRevision:1,epoch:1,shot,shotRev:3,channel:'codex',mode:'full',
    look:{id:'offline-case',revision:2},handwritten:'二人同框。',reviewedText:{[hash('二人同框。')]:[]},
    targets:{},layers:{},sources:{},assets:{},grants:[],locks:[],facts:{},requiredFacts:[],
    modules:{},blocks:[],initial:[],selected:[],cards,request:{kind:'generate',mode:'reference',characterId:'card-A',ratio:'1:1',
      inputs:{source:false,identity:true,recipe:true,decompose:false,white:false,additionalCardIds:['card-B']}}};
  for(const [owner,l] of Object.entries({...libs,ArtStyle:{version:art.libraryVersion}}))
    ctx.modules[owner]={sourceCommit:owner==='ArtStyle'?D1:S02,libraryVersion:l.version,libraryDigest:libraryDigests[owner],
      userRevision:4,adapterVersion:'offline-r03.1'};
  for(const [id,kind] of Object.entries({A:'person',B:'person',frame:'frame',flash:'lamp',CH:'leaf',CH2:'leaf',pin:'object',XS:'leaf'})){
    ctx.targets[id]={kind,shot,rev:4,layerId:'layer-'+id};
    ctx.layers['layer-'+id]={target:id,rev:1};
  }
  Object.assign(ctx.targets.CH,{parent:'A'});Object.assign(ctx.targets.CH2,{parent:'B'});Object.assign(ctx.targets.XS,{parent:'pin'});
  for(const [i,person] of ['A','B'].entries()){
    const card=cards[i],asset='ref-'+person,bytes='synthetic-image-'+person,content=hash(bytes);
    Object.assign(ctx.targets[person],{card:card.id,cardRev:card.updatedAt,cardContent:hash(card),wardrobeRev:2,
      bodyProfile:person==='A'?'adult-female':'unspecified',bodyOptIn:person==='A'});
    const use={asset,assetRev:3,content,role:'identity',purposes:['identity'],target:person,targetRev:4,region:'*',
      card:card.id,cardRev:2,shot,shotRev:3,channel:'codex'};
    ctx.assets[asset]={rev:3,card:card.id,bytes,content,rights:[use]};
    ctx.selected.push({...use,index:i+1});
  }
  const archive=wardrobeArchive(shot);
  const publish=bindHost(ctx,archive);
  ctx.protection=structuredClone(archive);
  ctx.requiredFacts=structuredClone(archive.bindings);
  for(const f of archive.bindings){
    ctx.facts[f.key]=structuredClone(f);
    ctx.sources[f.source]={person:f.person,shot,rev:f.sourceRev};
  }
  fixtureAuthorities.set(ctx,{...publish,version:0,issued:new Map()});
  if(hostEditor)Object.assign(hostEditor,publish);
  return ctx;
}

// Compatibility driver for existing scenario assertions. An empty input is an
// explicit fixture withdrawal; repeated old data is a read of its original envelope.
export function fixtureGrants(ctx,records){
  const host=fixtureAuthorities.get(ctx);
  if(!records.length){
    for(const {grantId,grantRev} of ctx.grants){
      host.readGrant(host.grantEnvelope(++host.version,'revoke',{grantId,grantRev}));
    }
    return;
  }
  const key=hash(records);
  if(!host.issued.has(key)){
    const envelope=host.grantEnvelope(host.version+1,'snapshot',records);
    host.readGrant(envelope);host.version++;host.issued.set(key,envelope);
  }else host.readGrant(host.issued.get(key));
}

export function permit(ctx){
  const p=ctx.targets.A,n=ctx.targets.CH;
  return {grantId:'host-grant-A',grantRev:1,status:'active',draftRevision:ctx.draftRevision,owner:'ArtStyle',project:ctx.project,draft:ctx.draft,shot:ctx.shot,shotRev:ctx.shotRev,instance:'A',instanceRev:p.rev,
    leaf:'CH',leafRev:n.rev,layerId:n.layerId,layerRev:ctx.layers[n.layerId].rev,property:'overlayMedium',
    card:p.card,cardRev:p.cardRev,wardrobeRev:p.wardrobeRev,channel:ctx.channel,epoch:ctx.epoch,
    option:'V05.graphite',operation:'graphite'};
}
