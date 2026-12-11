import {generationPrompt} from '../shared/domain';
import {effective, type Choice} from '../shared/configurator';
import {blockRatio} from '../shared/camera-ratio';
import type {Ratio,Snapshot} from '../shared/types';
import {portraitLookSchema,type Context,type Difference,type Inspection,type InspectChoice,type Origin,
 type Owner,type PortraitLookAPI,type Reason,type Receipt,type Value} from '../shared/portrait-look';
import {compileOwner,digest,optionGroups,owners,recoverChoice,visibleLooks} from './look-owners';
import type {LookHost} from './look-context';

const reason=(code:Reason['code'],message:string,keys:string[]=[]):Reason=>({code,message,keys});

const legacy:Origin={kind:'draft'};
function subjectOwner(owner:Owner){return owner==='skin_surface'||owner==='female_body';}
export function protectedKeys(context:Context,owner:Owner,variable:string,changesHue=false){
 const rule=changesHue?/色彩|色调|肤色|白平衡/:
  owner==='lighting'?/光照|光影|光比|光线|布光|高光|阴影/:
  owner==='skin_surface'?/肤质|皮肤纹理|毛孔|磨皮|修饰|妆容|妆面/:
  owner==='image_quality'?/画质|成像|锐度|颗粒|清晰度/:
  owner==='camera_variation'?(variable==='aspect_ratio'||variable==='task.ratio'?/画幅|宽高比/:/镜头|机位|构图|景别|透视/):undefined;
 return context.protections.filter(item=>rule?.test(item.key));
}
// Both the sensor and rendering choice can independently remove final image colour.
export function monochromeConflict(host:LookHost,owner:Owner,ids:readonly string[]|undefined){
 if(owner!=='image_quality'||!ids?.some(id=>id==='CS14'||id==='SE07'))return;
 const protectedColour=host.context.protections.find(p=>/颜色|色彩|色调|肤色|发色|固有色|妆色|服装|衣装/.test(p.key));
 if(protectedColour)return '黑白成像会移除当前保留项的颜色：'+protectedColour.key;
 const blocks=host.snapshot?.inputs?.parameters??[];
 const colorBlock=blocks.find(b=>b.id==='photographic_color');
 if(blocks.some(b=>b.adoptedPalette?.palette.colors.some(c=>c.locked)||b.designPalette?.colors.some(c=>c.locked)))
  return '黑白成像与当前色板的锁定色块冲突';
 const color=host.libraries.photographic_color;
 if(colorBlock&&color.lib.variables.some(v=>color.locks.includes(v.id)&&(colorBlock.lookChoice?.custom_values[v.id]||
    colorBlock.lookChoice?.selections[v.id]?.length||v.options.some(o=>colorBlock.optionIds?.includes(o.id)))))
  return '请先在摄影色彩中核对当前已锁定的色彩参数';
 const notes=[host.snapshot?.prompt,host.snapshot?.panelPrompt,host.snapshot?.modifications,host.snapshot?.generationExtraPrompt];
 if(notes.some(s=>s&&/(保留|保持|锁定|维持)[^。；\n]{0,12}(彩色|肤色|固有色|原色|服装颜色)|不要黑白|禁止黑白/.test(s)))
  return '黑白成像与当前手写颜色要求冲突';
}
export const address=(c:Context,owner:Owner,key:string)=>JSON.stringify([c.workspaceId,c.creationKey,c.shot.id,subjectOwner(owner)?'subject/'+c.person?.id:'frame',owner,key]);

// The caller supplies receipts in commit order, never the currently displayed catalog item.
// Reconfirming the same value still changes its origin. Undo carries the restored origin.
export function currentOrigins(creationKey:string,receipts:readonly Receipt[]){
 const result=new Map<string,Origin>();
 for(const r of receipts){
  if(r.creationKey!==creationKey)continue;
  for(const {difference:d} of r.writes){
   if(!d.after){result.delete(d.effectiveKey);continue;}
   if(r.action==='undo'){result.set(d.effectiveKey,d.afterOrigin??legacy);continue;}
   result.set(d.effectiveKey,{kind:'look',look:r.look,receiptId:r.id});
  }
 }
 return result;
}
async function value(display:string,ids?:readonly string[]):Promise<Value>{
 return {display,digest:await digest([display,ids]),optionIds:ids};
}
export async function inspectLook(host:LookHost&{resolvedReferenceRatio?:Ratio},req:InspectChoice,receipts:readonly Receipt[]=[], authoritativeOrigins?:ReadonlyMap<string,Origin>):Promise<Inspection>{
 const {context,libraries,snapshot}=host;
 const entry=host.entries.find(e=>e.summary.id===req.look?.id);
 const staleLook=!entry||entry.summary.revision!==req.look.revision;
 if(!Array.isArray(req.picked)||!req.picked.every(id=>typeof id==='string')||!['full','short'].includes(req.mode))throw Error('预览请求格式无效');
 const look=req.look;
 if(!look||typeof look.id!=='string'||typeof look.revision!=='string')throw Error('风格引用无效');
 let stopReason=staleLook?reason('STALE_PLAN','风格目录版本已变化，请重新打开'):host.stopReason;
 let reliable=!!snapshot&&!host.stopReason&&!staleLook&&req.creationKey===context.creationKey;
 const boundBody=snapshot?.inputs?.parameters?.find(b=>b.id==='female_body')?.bodySubject;
 if(boundBody&&(boundBody.cardId!==context.person?.card.id||boundBody.revision!==context.person.card.revision)){
  stopReason??=reason('SCOPE_UNSUPPORTED','当前身材配置属于其他人物或旧人物版本，请重新应用或移除该配置');
 }
 const currentKeys:Inspection['effective'][number][]=[];
 if(req.creationKey!==context.creationKey)stopReason=reason('STALE_CONTEXT','创作或人物已切换，请重新打开');
 const origins=authoritativeOrigins??currentOrigins(context.creationKey,receipts);
 const suggestions:Inspection['suggestions'][number][]=[], rows:Difference[]=[];
 const choices:Partial<Record<Owner,Choice>>={}, baseline:Partial<Record<Owner,Choice>>={};
 const blocks=snapshot?.inputs?.parameters??[];
 for(const owner of owners){
  const data=libraries[owner], block=blocks.find(b=>b.id===owner);
  const current=recoverChoice(data,block);
  if(!current&&(owner==='photographic_color'||owner==='camera_variation')){reliable=false;stopReason??=reason('REBUILD_OWNER',data.lib.name+'旧块与编译结果不一致，请在原编辑器重建');}
  else if(block&&current){baseline[owner]=current;choices[owner]=structuredClone(current);}
  if(block&&current){
   for(const variable of data.lib.variables){
    const ids=effective(data.lib,current)[variable.id]??[], custom=current.custom_values[variable.id];
    if(!ids.length&&!custom)continue;
    const key=address(context,owner,variable.id);
    currentKeys.push({effectiveKey:key,value:await value(custom||ids.map(id=>variable.options.find(o=>o.id===id)?.name??id).join('、'),ids),origin:origins.get(key)??legacy});
   }
  }
  const desired=staleLook?undefined:entry?.modules[owner];if(!desired)continue;
  const old=current?effective(data.lib,current):{};
  for(const {v,ids:proposed} of optionGroups(data,desired)){
   const body=owner==='female_body',target=subjectOwner(owner)?'subject':'frame';
   // Preserve other physical constraints selected in the body editor.
   const ids=body?[...new Set([...(old[v.id]??[]).filter(id=>id!=='@original'),...proposed])]:proposed;
   const field=owner+'/'+v.id, key=address(context,owner,v.id), group=JSON.stringify([look.id,look.revision,key]);
   const caption=(keys:string[])=>keys.map(id=>v.options.find(o=>o.id===id)?.name??id).join('、');
   const beforeText=current?.custom_values[v.id]||caption(old[v.id]??[]);
   const before=beforeText?await value(beforeText,old[v.id]):null, after=await value(caption(ids),ids);
   const identical=before?.digest===after.digest;
   const beforeOrigin=before?(origins.get(key)??legacy):null;
   const neutralText=[snapshot?.prompt,snapshot?.panelPrompt,snapshot?.modifications,snapshot?.generationExtraPrompt,
    ...blocks.filter(b=>b.id!==owner).map(b=>b.text)].filter(Boolean).join('\n');
   const changesHue=v.options.some(o=>ids.includes(o.id)&&o.semantic?.scope==='overall'&&o.semantic?.concept==='hue_bias'&&!o.id.endsWith('_NEUTRAL'));
   const neutralConflict=changesHue&&/(保持|保留|维持|锁定)[^。；\n]{0,8}中性(色彩|色调|灰|白平衡)?/.test(neutralText);
   const protectedFields=protectedKeys(context,owner,v.id,changesHue);
   const mono=monochromeConflict(host,owner,ids);
   const issue=mono?reason('CONFLICT',mono,[key]):!current?reason('REBUILD_OWNER','请先在'+data.lib.name+'编辑器重新应用当前配置',[key]):
    body&&(!block?.bodySubject||block.bodySubject.cardId!==context.person?.card.id||block.bodySubject.revision!==context.person.card.revision)?reason('SCOPE_UNSUPPORTED','请先在身材编辑器为当前人物应用女性身材参数，再选用保形约束',[key]):
    owner==='lighting'&&old.LM?.includes('LM10')&&!identical?reason('LOCKED','当前草稿锁定原布光',[key]):
    protectedFields.length&&!identical?reason('LOCKED','当前保留项要求保护'+protectedFields.map(p=>p.key).join('、'),[key]):
    data.locks.includes(v.id)&&!identical?reason('LOCKED','该参数已在原编辑器锁定',[key]):
    neutralConflict?reason('CONFLICT','当前画面要求保留中性色彩',[key]):undefined;
   const row:Difference={id:group,group,suggestionId:group,owner,name:v.name,target,effectiveKey:key,before,after,
    beforeOrigin,afterOrigin:{kind:'look',look},kind:before?(identical?'reconfirm':'replace'):'add',
    state:issue?(issue.code==='LOCKED'?'locked':issue.code==='SCOPE_UNSUPPORTED'||issue.code==='REBUILD_OWNER'?'unsupported':'conflict'):identical?'adopted':'available',reason:issue,source:'selection'};
   rows.push(row);suggestions.push({id:group,look,owner,variableId:v.id,optionIds:ids,operation:identical?'reconfirm':'set',target,scope:[subjectOwner(owner)?'subject/'+context.person?.id:'frame'],dependsOn:[]});
   if(owner==='camera_variation'&&v.id==='aspect_ratio'){
    const ratio=blockRatio(data.lib,{selections:{[v.id]:ids},custom_values:{}}), prev=snapshot?.ratio??host.defaultRatio;
    if(ratio){
     const derived=address(context,owner,'task.ratio');
     rows.push({...row,id:group+'/ratio',effectiveKey:derived,name:'实际任务画幅',source:'derived',before:await value(prev),after:await value(ratio),
      beforeOrigin:origins.get(derived)??legacy,kind:prev===ratio?'reconfirm':'replace'});
    }
   }
  }
 }
 if(snapshot){const key=address(context,'camera_variation','task.ratio');
  currentKeys.push({effectiveKey:key,value:await value(snapshot.ratio),origin:origins.get(key)??legacy});}
 const groups=new Set<string>();
 for(const id of req.picked){
  const row=rows.find(r=>r.id===id);
  if(!row){stopReason??=reason('STALE_PLAN','所选差异已失效，请刷新');continue;}
  if(row.source==='derived'){stopReason??=reason('DEPENDENCY','派生画幅随相机主项确认',[row.effectiveKey]);continue;}
  groups.add(row.group);
 }
 const picked=rows.filter(r=>groups.has(r.group));
 stopReason??=picked.find(r=>r.reason)?.reason;
 for(const s of suggestions){
  if(!groups.has(s.id))continue;
  const c=choices[s.owner]??={selections:{},custom_values:{}};
  delete c.custom_values[s.variableId];if(c.colors)delete c.colors[s.variableId];
  c.selections[s.variableId]=[...s.optionIds];
 }
 function render(config:Partial<Record<Owner,Choice>>,compact:boolean,check:boolean){
  if(!snapshot)return {text:'',ratio:host.defaultRatio};
  const next:Snapshot=structuredClone(snapshot), output=[...blocks];
  for(const owner of owners){
   if(!config[owner])continue;
   const {block,issues}=compileOwner(libraries[owner],config[owner],compact);
   if(check&&issues.length&&picked.some(r=>r.owner===owner))throw Error(issues.join('；'));
   const idx=output.findIndex(b=>b.id===owner);
   if(idx<0)output.push(block);else output[idx]=block;
  }
  next.inputs={...next.inputs!,parameters:output};
  const cameraRatio=output.find(b=>b.id==='camera_variation')?.ratio;
  next.ratio=cameraRatio&&cameraRatio!=='auto'?cameraRatio:host.defaultRatio;
  if(next.ratio==='auto'&&host.resolvedReferenceRatio)next.ratio=host.resolvedReferenceRatio;
  return {text:generationPrompt(next),ratio:next.ratio};
 }
 let full='',short='',taskRatio=snapshot?.ratio??host.defaultRatio;
 let bodyState:Inspection['bodyState']='unavailable';
 try{
  if(!reliable)throw Error(stopReason?.message??'当前稿不可编译');
  const selected=stopReason?baseline:choices;
  const a=render(selected,false,!stopReason), b=render(selected,true,!stopReason);
  full=a.text;short=b.text;taskRatio=a.ratio;bodyState=stopReason?'fallback':picked.length?'candidate':'current';
 }catch(e){
  stopReason??=reason('CONFLICT',(e as Error).message,picked.map(r=>r.effectiveKey));
  if(reliable)try{
   const a=render(baseline,false,false),b=render(baseline,true,false);full=a.text;short=b.text;taskRatio=a.ratio;bodyState='fallback';
  }catch{bodyState='unavailable';}
 }
 const selectedIds=picked.map(r=>r.id);
 return {context,look,suggestions,differences:rows,mode:req.mode,bodyState,effective:currentKeys,picked:[...groups],confirmationIds:selectedIds,full,short,taskRatio:bodyState==='unavailable'?null:taskRatio,attachments:bodyState==='unavailable'?[]:context.references,
  receipts:receipts.filter(r=>r.creationKey===context.creationKey),stopReason,
  previewDigest:await digest([context.basis,look,selectedIds,req.mode,full,short,taskRatio])};
}
export function createLookAPI(read:()=>Promise<LookHost>):Pick<PortraitLookAPI,'open'|'inspect'>{
 return {
  async open(){const h=await read();return {schema:portraitLookSchema,readOnly:true,operations:['open','inspect'],context:h.context,creationKey:h.context.creationKey,
   pending:[],capabilities:owners,looks:visibleLooks(h.entries),stopReason:h.stopReason??(!h.entries.length?reason('EMPTY_CATALOG','当前没有可用联调条目'):undefined)};},
  async inspect(req){return inspectLook(await read(),req);},

 };
}
