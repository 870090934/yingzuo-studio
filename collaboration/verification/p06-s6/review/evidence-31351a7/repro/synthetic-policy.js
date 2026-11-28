export const historyFields=['jobIdentity','attemptIdentity','frozenOrigin','frozenText','frozenImages','sentText','sentImages'];
const PNG=atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWM4Eqb9H4QZYAwAUJYJEcFzbAAAAAAASUVORK5CYII=');
const fixtureImage=new Uint8Array(Array.from(PNG,c=>c.charCodeAt(0)));
const state={revision:1,trace:[],attempts:new Map(),denyAssetIds:[],denyStages:[],mode:'complete',showIds:null,metadata:true,evidenceRef:true,authorizedJobIds:null,fields:null,layerVisibility:null};
globalThis.independentS5=state;
const summarize=(id,row,s)=>({...row,id,state:s,createdAt:row.createdAt,stage:s});
const bridge={
 async upload(blob){
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
   state.trace.push({call:'upload',sha});return sha;
 },
 async submit(id,kind,prompt,images,ratio,options){
   state.trace.push({call:'submit',id,kind,prompt,images:structuredClone(images),ratio,options});
   const row={kind,createdAt:Date.now(),...((state.mode==='missing-evidence')?{}:{inputRoles:images}),
    ...(kind==='reverse'?{text:'隔离反推本次合成输出 S5-DEP'}:{outputs:[{key:'s5-local-pixel',mime:'image/png',size:fixtureImage.length}]})};
   state.attempts.set(id,row);
   if(state.mode==='response-lost')throw Error('隔离回包未知，待核对');
   if(state.mode==='hold')return summarize(id,row,'running');
   return summarize(id,row,'done');
 },
 async query(id,recover){
   state.trace.push({call:'query',id,recover});
   const row=state.attempts.get(id);if(!row)throw Error('无对应的隔离原号');
   return summarize(id,row,state.mode==='hold'?'running':'done');
 },
 async cancel(id){state.trace.push({call:'cancel',id});const row=state.attempts.get(id);if(!row)throw Error('无对应的隔离原号');return summarize(id,row,'cancelled');},
 async download(output){state.trace.push({call:'download',key:output.key});if(output.key!=='s5-local-pixel')throw Error('隔离输出不匹配');return new Blob([fixtureImage],{type:'image/png'});}
};
export const executionAdapter={
 domain:'p06-independent-local',get revision(){return state.revision;},bridge,
 model(stage){return 'local-s5-'+stage;},
 allow(_action,stage,ids){return !state.denyStages.includes(stage)&&ids.every(id=>!state.denyAssetIds.includes(id));},
 history(job){
  if(state.authorizedJobIds&&!state.authorizedJobIds.includes(job.id))return;
  const metadata=typeof state.metadata==='boolean'?Object.fromEntries(['ordinal','role','count','coverage'].map(k=>[k,state.metadata])):state.metadata;
  return {fields:state.fields??historyFields,images:(layer,asset)=>{const list=state.layerVisibility?.[layer]??state.showIds;return !list||list.includes(asset.assetId);},
    ...metadata,evidenceRef:state.evidenceRef};
 }
};
