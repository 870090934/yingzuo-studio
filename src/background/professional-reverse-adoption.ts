import {activeField,effective,selectAttribute,type Choice,type Library,type Variable} from '../shared/configurator';
import {validateSavedParameters,workspaceParameterLibraries,type SavedParameters} from '../shared/parameter-catalog';
import {normalizeGenerationInputs} from '../shared/preparation';
import {matchProfessionalObservation,type ProfessionalObservation} from '../shared/professional-reverse';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {WorkbenchDraft} from '../shared/types';
import {compileOwner,digest,recoverChoice} from './look-owners';
import {LookDraft,lookDraftId,same,type Ledger} from './look-draft';
import {guardedReader} from './look-write';
import {preferencesWithDefaults} from './preferences';
import {requireLocalAdoption} from './color-studio';
import type {Store} from './store';

type Request={jobId:string;selected:string[]};
type Status='ready'|'blocked'|'manual'|'observation';
type Row={id:string;before:string;after:string;status:Status;reason:string;libraryId?:string;variableId?:string;libraryName?:string;variableName?:string;optionId?:string};
type Checks=Parameters<Store['write']>[0];
type OwnerState={lib:Library;locks:string[];saved?:Choice;choice?:Choice;block?:ParameterBlock;compact:boolean};
const stale=()=>Error('专业反推预览已变化，请重新核对当前草稿、人物及参数');
const ordinaryFields:Record<string,readonly string[]>={
 camera_variation:['shot_size','height','tilt','composition','depth_of_field'],
 lighting:['CR','SD','SR','BG','EL'],
 skin_surface:['evenness','texture','pores','vellus','sheen','details','makeup','retouch'],
 image_quality:['resolution','sharpness','microcontrast','highlights','blacks','saturation','contrast','noise','grain','diffusion','halo','focus','motion','compression'],
 photographic_color:['PC_C04_CHROMA','PC_C03_VALUE','PC_C03_VALUE_SEP','PC_C05_CONTRAST','PC_C02_TRANSITION','PC_E01_CLARITY'],
 makeup_styling:['brow','eye_shadow','eyeliner','lashes','blush','contour','lip_color','lip_finish','face_art','hair_form','hair_part','hair_texture','hair_color'],
};
const overlaps:Record<string,string>={
 'photographic_color/PC_C04_CHROMA':'saturation','image_quality/saturation':'saturation',
 'photographic_color/PC_C05_CONTRAST':'contrast','image_quality/contrast':'contrast',
};
function preservation(owner:string,id:string){
 if(owner==='makeup_styling'){
  if(id==='hair_color')return /发色|髮色|头发|髮型|毛发颜色|hair|固有色/i;
  if(id.startsWith('hair_'))return /发型|发式|发长|头发|刘海|髮型|hair/i;
  return /妆|眉妆|眼线|眼影|睫毛|腮红|唇色|唇彩|makeup|make.up/i;
 }
 if(owner==='female_body')return /身材|体型|体态|骨架|身体比例|body/i;
 if(owner==='wardrobe_styling')return /服装|穿着|造型|衣装|配饰|饰件|costume|outfit/i;
 if(owner==='pose_expression')return /姿势|姿态|表演|动作|表情|pose/i;
 if(owner==='scene_styling')return /场景|背景|布景|道具|scene/i;
 if(owner==='visual_effects'||owner==='art_style')return /画风|画法|风格|艺术表现|特效|画面效果|style/i;
 if(owner==='skin_surface')return /皮肤|肤质|肤色|毛孔|肤理|磨皮|妆容|skin/i;
 if(owner==='camera_variation')return /景别|构图|镜头|机位|取景|景深|camera|composition|framing/i;
 if(owner==='lighting')return /布光|光影|光线|阴影|照明|高光|灯光|光照|lighting/i;
 if(owner==='photographic_color'||['saturation','contrast'].includes(id))return /色|彩度|饱和|影调|明度|对比|color|colour|contrast/i;
 return /画质|锐度|颗粒|清晰度|成像|quality/i;
}
function currentValue(state:OwnerState,variable:Variable){
 if(!state.choice)return state.block?'当前配置须在原编辑器查看':'未采用';
 const ids=effective(state.lib,state.choice)[variable.id]??[];
 return state.choice.custom_values[variable.id]?.trim()||ids.map(id=>variable.options.find(o=>o.id===id)?.name??id).join('、')||'未采用';
}
function note(row:Row,status:Status,reason:string){row.status=status;row.reason=reason;return row;}
function merge(state:OwnerState,rows:Row[]){
 if(!state.choice)throw Error('原配置缺少可复核的选择记录，请打开配置器');
 const choice=structuredClone(state.choice),previous=effective(state.lib,choice),changed=new Set(rows.map(r=>r.variableId));
 for(const row of rows){
  const variable=state.lib.variables.find(v=>v.id===row.variableId)!;
  const option=variable.options.find(o=>o.id===row.optionId)!;
  const current=previous[variable.id]??[];
  if(variable.selection_type==='multi'&&current.includes('@original'))throw Error('当前沿用原设定，请在配置器核对后更改');
  const ids=variable.selection_type==='multi'?selectAttribute(variable,current,option,true):[option.id];
  if(variable.selection_type==='multi'&&current.some(id=>!ids.includes(id)))throw Error('当前多选项将被替换，请在配置器逐项处理');
  choice.selections[variable.id]=ids;
 }
 const next=effective(state.lib,choice);
 for(const v of state.lib.variables){
  if(changed.has(v.id))continue;
  if(!same(previous[v.id],next[v.id])||((previous[v.id]?.length||choice.custom_values[v.id])&&activeField(v,previous,choice.custom_values)!==activeField(v,next,choice.custom_values)))
   throw Error('此选择还会改变其他字段，请在配置器核对');
 }
 const out=compileOwner(state,choice,state.compact);
 if(out.issues.length)throw Error(out.issues.join('；'));
 if(!out.block.text.trim()||rows.some(r=>!out.block.optionIds?.includes(r.optionId!)))throw Error('当前作用域未编译所选字段，请在配置器确认');
 // A changed field no longer represents the complete named preset.
 return out.block;
}
export class ProfessionalReverseAdoption{
 private plans=new Map<string,{basis:string;expires:number;ledger?:string}>();
 constructor(private workbench:LookDraft){}
 private async inspect(req:Request,ledger?:Ledger){
  if(!req||typeof req.jobId!=='string'||!req.jobId||!Array.isArray(req.selected)||req.selected.length>60||
   !req.selected.every(x=>typeof x==='string')||new Set(req.selected).size!==req.selected.length)throw Error('专业参数选择无效');
  const checks:Checks=[],db=guardedReader(this.workbench.db,checks);
  const observed=ledger??await this.workbench.current();
  const local=observed??await this.workbench.get(['draft','prefs','colorRevision']);
  const draft:WorkbenchDraft=local.draft??{},prefs=preferencesWithDefaults(local.prefs),quick=prefs.quick;
  const inputs=normalizeGenerationInputs(draft.inputs??quick.inputs,quick.mode),blocks=inputs.parameters??[];
  const job=await db.get('jobs',req.jobId),profile=job?.snapshot.professionalReverse,result=job?.professionalResult;
  if(job?.kind!=='reverse'||job.status!=='done'||job.snapshot.reverseMode!=='professional'||!profile||!result)throw Error('任务没有已完成的专业反推结果');
  const source=job.snapshot.sourceId&&await db.get('assets',job.snapshot.sourceId);
  const card=inputs.identity&&quick.characterId?await db.get('cards',quick.characterId):undefined;
  const contextError=!source||source.deletedAt||draft.sourceId!==job.snapshot.sourceId?'请先切回此次分析所用的主样片':
   inputs.identity&&quick.characterId&&(!card||card.deletedAt)?'当前选定人物卡已失效，请先在工作台核对':'';
  const frozen=job.snapshot.professionalSubject;
  const bound=card&&!card.deletedAt&&frozen?.cardId===card.id&&frozen.revision===card.updatedAt;
  const protectedItems=[...(card&&!card.deletedAt?quick.preserveFrom?.identity??[]:[]),...(bound?job.snapshot.preserveFrom?.identity??profile.preserve:[]),
   ...(quick.preserveFrom?.reference??[]),...(job.snapshot.preserveFrom?.reference??[])];
  const multipleSubjects=/多人|双人|两人|合影|合照|群像|团体|群体|人物[AB甲乙一二12]|左侧人物|右侧人物|第二[个名位]人物/i.test([result.imageType,...result.observations.map(o=>o.target)].join(' '));
  const libs:Record<string,Library>={...workspaceParameterLibraries},states=new Map<string,OwnerState>(),versions:Record<string,number>={};
  // Only these records can affect the match, field ownership or a colour conflict.
  const ids=new Set([...result.observations.map(o=>o.candidate?.libraryId).filter((x):x is string=>!!x),'image_quality','photographic_color']);
  await Promise.all([...ids].filter(id=>Object.hasOwn(libs,id)).map(async id=>{
   const record=(await db.get('meta','parameter-library:'+id))?.value as SavedParameters|undefined;
   if(record){validateSavedParameters(record);if(record.id!==id)throw Error('当前专业库记录不匹配');}
   const lib=libs[id]=record?.config.library??libs[id],block=blocks.find(b=>b.id===id);
   const state:OwnerState={lib,block,locks:record?.config.lockedVariables??[],saved:record?.config.choice,compact:record?.config.compact??false};
   if(Object.hasOwn(ordinaryFields,id)){
    state.choice=recoverChoice(state,block);
    if(block&&state.choice)state.compact=compileOwner(state,state.choice,false).block.text!==block.text;
   }
   versions[id]=record?.version??0;states.set(id,state);
  }));
  const selected=new Set(req.selected);
  if(req.selected.some(id=>!result.observations.some(o=>o.id===id)))throw Error('所选观察已失效，请重新预览');
  const inspectRow=(o:ProfessionalObservation):Row=>{
   const m=matchProfessionalObservation(o,profile,libs),id=m.libraryId,field=m.variableId,option=m.optionId;
   const state=id?states.get(id):undefined,v=state?.lib.variables.find(x=>x.id===field);
   const row:Row={id:o.id,libraryId:id,libraryName:state?.lib.name,variableName:v?.name,variableId:field,optionId:option,before:state&&v?currentValue(state,v):'未采用',
    after:v?.options.find(x=>x.id===option)?.name??o.candidate?.value??o.interpretation,reason:m.reason,status:'ready'};
   if(m.status==='observation'||!id||!field)return note(row,'observation',m.reason);
   if(contextError)return note(row,'blocked',contextError);

   if(['makeup_styling','skin_surface','female_body','pose_expression','wardrobe_styling'].includes(id)&&(inputs.identity&&inputs.additionalCardIds?.some(x=>x!==quick.characterId)||multipleSubjects))
    return note(row,'manual','当前画面涉及多位人物，请先在原配置器确认具体对象');
   const protection=protectedItems.find(p=>preservation(id,field).test(p));
   if(protection)return note(row,'blocked','已设置保留项「'+protection+'」');
   if(state&&(state.locks.includes(field)||state.locks.includes(v?.parent_variable??'')))return note(row,'blocked','此字段已在'+state.lib.name+'配置器锁定');
   if(m.status==='review'||!state||!v||!option)return note(row,'manual',m.reason);
   if(!ordinaryFields[id]?.includes(field)||v.scope&&v.scope!=='global'||v.parent_variable)return note(row,'manual','请在'+state.lib.name+'配置器核对字段、作用范围和实际绑定');
   if(!state.choice||state.choice.custom_values[field]?.trim()||state.choice.colors?.[field])return note(row,'manual','当前自定义内容需在原配置器核对和修改');
   if(id==='lighting'&&effective(state.lib,state.choice).LM?.includes('LM10'))return note(row,'blocked','当前草稿已锁定原布光');
   if(option==='SA01'&&(blocks.some(b=>b.adoptedPalette||b.designPalette?.colors.some(c=>c.locked))||protectedItems.some(p=>/色|彩|衣装|服装/i.test(p))))return note(row,'blocked','黑白成像与当前色彩保留项冲突');
   const attribute=overlaps[id+'/'+field];
   if(attribute){
    for(const [address,other] of Object.entries(overlaps)){
     if(other!==attribute||address===id+'/'+field)continue;
     const [libId,varId]=address.split('/'),peer=states.get(libId);
     if(peer?.locks.includes(varId)||peer?.block&&(!peer.choice||effective(peer.lib,peer.choice)[varId]?.length||peer.choice.custom_values[varId]||peer.choice.adoptedPalette||peer.choice.gradingRecipe))
      return note(row,'blocked','另一专业库已采用或锁定同一属性，请在原配置器选定唯一表达');
    }
   }
   try{
    const candidate=merge(state,[row]);
    if(v.selection_type==='multi'&&candidate.lookChoice)row.after=currentValue({...state,choice:candidate.lookChoice},v);
   }catch(error){return note(row,'manual',(error as Error).message);}
   return row;
  }
  const rows=result.observations.map(inspectRow),chosen=rows.filter(r=>selected.has(r.id));
  const byAttribute=new Map<string,Row[]>();
  for(const row of chosen.filter(r=>r.status==='ready')){
   const key=row.libraryId+'/'+row.variableId;
   const address=overlaps[key]??key,list=byAttribute.get(address)??[];
   list.push(row);byAttribute.set(address,list);
  }
  for(const group of byAttribute.values())if(group.length>1)for(const row of group)note(row,'blocked','所选观察描述同一属性，请只勾选其中一个');
  const updated=[...blocks];
  for(const id of new Set(chosen.filter(r=>r.status==='ready').map(r=>r.libraryId!))){
   const picked=chosen.filter(r=>r.libraryId===id&&r.status==='ready');
   try{
    const block=merge(states.get(id)!,picked);
    if(block.adoptedPalette)await requireLocalAdoption(db,block.adoptedPalette);
    const index=updated.findIndex(b=>b.id===id);if(index<0)updated.push(block);else updated[index]=block;
   }catch(e){for(const row of picked)note(row,'blocked',(e as Error).message);}
  }
  const valid=chosen.length>0&&chosen.every(r=>r.status==='ready');
  const next={...draft,inputs:{...inputs,parameters:updated}};
  const basis=await digest([req.jobId,req.selected.slice().sort(),draft,quick,card,source,profile,result,versions,local.colorRevision??'',rows,next]);
  const stamp=observed?observed.creationKey+'/'+observed.revision:undefined;
  return {rows,valid,next,basis,stamp,checks,prompt:result.prompt,colorChanged:chosen.some(r=>r.libraryId==='photographic_color')};
 }
 async preview(req:Request){
  const p=await this.inspect(req);let token='';
  if(p.valid){
   const now=Date.now();
   for(const [key,value] of this.plans)if(value.expires<=now)this.plans.delete(key);
   if(this.plans.size>=128)this.plans.delete(this.plans.keys().next().value!);
   token=crypto.randomUUID();this.plans.set(token,{basis:p.basis,ledger:p.stamp,expires:now+300000});
  }
  return {rows:p.rows,token,prompt:p.prompt};
 }
 async confirm(req:Request&{token:string}){
  const plan=this.plans.get(req.token);this.plans.delete(req.token);
  if(!plan||plan.expires<=Date.now())throw stale();
  const current=await this.workbench.current();
  if(!current){const before=await this.inspect(req);if(!before.valid||before.basis!==plan.basis||plan.ledger)throw stale();}
  const s=current??await this.workbench.start(),p=await this.inspect(req,s);
  if(!p.valid||p.basis!==plan.basis||(plan.ledger?p.stamp!==plan.ledger:s.revision!==0))throw stale();
  p.checks.push({table:'meta',id:lookDraftId,update:row=>{
   const current=row?.value as Ledger|undefined;
   if(!current||current.creationKey!==s.creationKey||current.revision!==s.revision)throw stale();
  }});
  await this.workbench.set({draft:p.next,...(p.colorChanged?{colorRevision:crypto.randomUUID()}:{})},p.checks);
  return {saved:true as const};
 }
}
