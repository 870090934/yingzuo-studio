import {draftSignature} from './draft-comparison';
import {validateChoice,preview,type ConfigState,type Library,type Choice} from './configurator';
import {retainLockedFields} from './parameter-locks';
import {clearChangedPoseTarget,previewPose,poseTargetRequired,type PoseContext} from './pose-expression';
import type {MakeupPresetScope} from './makeup-styling';
import type {Template} from './types';

const policies={
 camera_variation:{options:['focal_length','shot_size','height'],text:[]},
 makeup_styling:{options:['eyeliner','hair_part','hair_color'],text:[]},
 pose_expression:{options:['base','weight','pose_source','head_turn'],text:['support_target']}
} satisfies Record<string,{options:string[];text:string[]}>;
type ApprovedOwner=keyof typeof policies;
export const isExtensionOwner=(id:string):id is ApprovedOwner=>Object.hasOwn(policies,id);
export const MAX_EXTENSION_BYTES=256*1024;

type Definition={ownerId:string;definitionVersion:string;definitionDigest:string};
type ValueChoice={kind:'options';variableId:string;optionIds:string[]}
 |{kind:'custom-text';variableId:string;value:string}
 |{kind:'custom-number';variableId:string;value:number};
type Entry={kind:'owner-preset';entryId:string;title:string;definition:Definition;choices:ValueChoice[]}
 |{kind:'composition-ref';entryId:string;title:string;schemeRef:{schemeId:string;revision:number;digest:string};requestedOwners:string[]}
 |{kind:'reference-note';entryId:string;title:string;text:string;effect:'display-only'};
export type ExtensionPackage={packageId:string;packageVersion:string;title:string;
 origin:{sourceKind:'user'|'organization'|'builtin';issuerId:string;licenseNote?:string};
 dependencies:{packageId:string;packageVersion:string;packageDigest:string}[];entries:Entry[]};
export type ExtensionContext={owner:string;version:number;library:Library;config:ConfigState;
 makeupScope?:MakeupPresetScope;poseContext?:PoseContext;hasBoundSupport?:boolean};

function require(value:unknown,message:string):asserts value{
 if(!value)throw Error(message);
}
function object(value:unknown,requiredKeys:readonly string[],optional:readonly string[]=[]):Record<string,unknown>{
 require(value&&typeof value==='object'&&!Array.isArray(value),'内容包字段应为对象');
 const item=value as Record<string,unknown>;
 require(requiredKeys.every(key=>Object.hasOwn(item,key))&&Object.keys(item).every(key=>requiredKeys.includes(key)||optional.includes(key)),
  '内容包缺少字段或包含未登记字段');
 return item;
}
function string(value:unknown,max:number,message:string):string{
 require(typeof value==='string'&&value.trim()&&[...value].length<=max,message);
 return value;
}
function matching(value:unknown,re:RegExp,message:string):string{
 require(typeof value==='string'&&re.test(value),message);
 return value;
}
function list(value:unknown,min:number,max:number):unknown[]{
 require(Array.isArray(value)&&value.length>=min&&value.length<=max,'内容包列表长度无效');
 return value;
}
function unique(values:readonly string[],message:string){
 require(new Set(values).size===values.length,message);
}
const id=(value:unknown)=>matching(value,/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/,'内容标识无效');
const packageId=(value:unknown)=>matching(value,/^(user|organization|builtin)\.[a-z0-9][a-z0-9._-]{1,90}$/,'包编号无效');
const version=(value:unknown)=>matching(value,/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/,'内容包版本格式不兼容');
const hex=(value:unknown)=>matching(value,/^[a-f0-9]{64}$/,'内容摘要无效');

function uniqueKeys(json:string){
 const stack:({keys:Set<string>;expectKey:boolean}|null)[]=[];
 for(const [token] of json.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],]/g)){
  const frame=stack.at(-1);
  if(token==='{')stack.push({keys:new Set(),expectKey:true});
  else if(token==='[')stack.push(null);
  else if(token==='}'||token===']')stack.pop();
  else if(token===','&&frame)frame.expectKey=true;
  else if(token[0]==='"'&&frame?.expectKey){
   const key=JSON.parse(token) as string;
   require(!frame.keys.has(key),'内容包 JSON 含重复键：'+key);
   frame.keys.add(key);
   frame.expectKey=false;
  }
 }
}
function definition(value:unknown):Definition{
 const item=object(value,['ownerId','definitionVersion','definitionDigest']);
 return {ownerId:id(item.ownerId),definitionVersion:version(item.definitionVersion),definitionDigest:hex(item.definitionDigest)};
}
function readChoice(value:unknown):ValueChoice{
 const kind=(value as {kind?:unknown}|null)?.kind;
 if(kind==='options'){
  const item=object(value,['kind','variableId','optionIds']);
  const optionIds=list(item.optionIds,1,36).map(id);
  unique(optionIds,'同字段内的选项编号重复');
  return {kind,variableId:id(item.variableId),optionIds};
 }
 const item=object(value,['kind','variableId','value']);
 const variableId=id(item.variableId);
 if(kind==='custom-text')return {kind,variableId,value:string(item.value,1500,'自定义内容无效')};
 require(kind==='custom-number'&&typeof item.value==='number'&&Number.isFinite(item.value),'未登记的字段值类型');
 return {kind,variableId,value:item.value};
}
function readEntry(value:unknown,definitions:Map<string,Definition>):Entry{
 const kind=(value as {kind?:unknown}|null)?.kind;
 const base=['kind','entryId','title'];
 if(kind==='owner-preset'){
  const item=object(value,[...base,'definition','choices']);
  const ref=definition(item.definition);
  require(draftSignature(definitions.get(ref.ownerId))===draftSignature(ref),'条目没有对应的完整定义');
  const choices=list(item.choices,1,80).map(readChoice);
  unique(choices.map(choice=>choice.variableId),'同条目内字段编号重复');
  return {kind,entryId:id(item.entryId),title:string(item.title,120,'条目标题无效'),definition:ref,choices};
 }
 if(kind==='composition-ref'){
  const item=object(value,[...base,'schemeRef','requestedOwners']);
  const scheme=object(item.schemeRef,['schemeId','revision','digest']);
  const revision=scheme.revision;
  require(typeof revision==='number'&&Number.isSafeInteger(revision)&&revision>0,'方案修订无效');
  const requestedOwners=list(item.requestedOwners,1,20).map(id);
  unique(requestedOwners,'方案的专业库重复');
  require(requestedOwners.every(owner=>definitions.has(owner)),'方案引用缺少对应的专业库定义');
  return {kind,entryId:id(item.entryId),title:string(item.title,120,'条目标题无效'),
   schemeRef:{schemeId:id(scheme.schemeId),revision,digest:hex(scheme.digest)},requestedOwners};
 }
 const item=object(value,[...base,'text','effect']);
 require(kind==='reference-note'&&item.effect==='display-only','未登记的内容条目');
 return {kind,entryId:id(item.entryId),title:string(item.title,120,'条目标题无效'),text:string(item.text,1500,'说明无效'),effect:'display-only'};
}
function satisfiesMinimum(appVersion:string,minimum:string){
 if(!/^\d+(?:\.\d+){2,3}$/.test(appVersion))return false;
 const actual=appVersion.split('.').map(Number),required=minimum.split('.').map(Number);
 for(let i=0;i<required.length;i++)if(actual[i]!==required[i])return actual[i]>required[i];
 return true;
}

export function parseExtensionPackage(bytes:Uint8Array,appVersion:string):ExtensionPackage{
 require(bytes.byteLength>0&&bytes.byteLength<=MAX_EXTENSION_BYTES,'内容包须为 256 KiB 以内的非空文件');
 let text:string;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('无法读取 UTF-8 内容包');}
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{throw Error('内容包不是有效的 JSON');}
 uniqueKeys(text);
 const data=object(raw,['schemaVersion','packageId','packageVersion','title','origin','compatibility','dependencies','entries','exportScope']);
 require(data.schemaVersion==='yz-x-content-proposal-1'&&data.exportScope==='text-and-references','内容包格式未登记');
 const origin=object(data.origin,['sourceKind','issuerId'],['licenseNote']);
 const sourceKind=origin.sourceKind,packId=packageId(data.packageId);
 require((sourceKind==='user'||sourceKind==='organization'||sourceKind==='builtin')&&packId.startsWith(sourceKind+'.'),'包编号与声明来源不符');
 const compatibility=object(data.compatibility,['minimumAppVersion','definitions']);
 require(satisfiesMinimum(appVersion,version(compatibility.minimumAppVersion)),'当前应用低于内容包要求的最低应用版本');
 const definitions=list(compatibility.definitions,1,40).map(definition);
 unique(definitions.map(ref=>ref.ownerId),'同一专业库定义重复');
 const map=new Map(definitions.map(ref=>[ref.ownerId,ref]));
 const dependencies=list(data.dependencies,0,40).map(value=>{
  const item=object(value,['packageId','packageVersion','packageDigest']);
  return {packageId:packageId(item.packageId),packageVersion:version(item.packageVersion),packageDigest:hex(item.packageDigest)};
 });
 unique(dependencies.map(ref=>ref.packageId+'@'+ref.packageVersion),'依赖包版本坐标重复');
 const entries=list(data.entries,1,50).map(value=>readEntry(value,map));
 unique(entries.map(entry=>entry.entryId),'条目标识重复');
 return {packageId:packId,packageVersion:version(data.packageVersion),title:string(data.title,120,'包标题无效'),
  origin:{sourceKind,issuerId:id(origin.issuerId),licenseNote:origin.licenseNote===undefined?undefined:string(origin.licenseNote,500,'许可说明无效')},
  dependencies,entries};
}

async function digest(value:unknown){
 const input=new TextEncoder().encode(draftSignature(value));
 const result=await crypto.subtle.digest('SHA-256',input);
 return Array.from(new Uint8Array(result),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function cells(choice:Choice,key:string){
 return {options:choice.selections[key]??[],text:choice.custom_values[key],color:choice.colors?.[key]};
}
function changeValue(choice:Choice,value:ValueChoice){
 const {variableId:key}=value;
 delete choice.custom_values[key];
 if(choice.colors)delete choice.colors[key];
 choice.selections[key]=value.kind==='options'?[...value.optionIds]:[];
 if(value.kind==='custom-text')choice.custom_values[key]=value.value.trim();
}
function compilePair(context:ExtensionContext,next:Choice){
 const {owner,library,poseContext,config}=context;
 const render=(compact:boolean)=>owner==='pose_expression'?previewPose(library,next,compact,poseContext):
  preview(library,next,compact,config.lockedVariables);
 const full=render(false),short=render(true);
 require(full.missing.length===0&&short.missing.length===0,(full.missing.concat(short.missing)).join('；'));
 return {full:full.text,short:short.text,warnings:[...new Set(full.issues.concat(short.issues))]};
}

export type ExtensionReview=Awaited<ReturnType<typeof reviewExtensionChoice>>;
export async function reviewExtensionChoice(pack:ExtensionPackage,entryId:string,context:ExtensionContext){
 const entry=pack.entries.find(item=>item.entryId===entryId);
 require(entry?.kind==='owner-preset','此条目仅供查看');
 require(pack.origin.sourceKind!=='builtin','声明为内置的内容包只供查看');
 require(!pack.dependencies.length,'内容包的依赖未经过本地核验，不能载入');
 const {owner,version:capturedVersion,library,config}=context;
 require(isExtensionOwner(owner)&&owner===entry.definition.ownerId&&owner===library.library_id,
  '此专业库未映射到当前配置器');
 require(library.version===entry.definition.definitionVersion,'专业库定义版本不同，请重新预检');
 const contextFingerprint=draftSignature(context);
 require(await digest(library)===entry.definition.definitionDigest,'专业库定义摘要不同，请重新预检');
 const policy:{options:readonly string[];text:readonly string[]}=policies[owner];
 const proposed=structuredClone(config.choice);
 const allowed=entry.choices.filter(value=>{
  const key=value.variableId;
  const variable=library.variables.find(v=>v.id===key);
  require(variable&&(value.kind==='options'?policy.options.includes(key)&&value.optionIds.every(code=>variable.options.some(o=>o.id===code)):
   value.kind==='custom-text'&&variable.allow_custom&&policy.text.includes(key)&&[...value.value].length<=160&&!/[\u0000-\u001f\u007f]/u.test(value.value)),
  '当前专业库未登记此字段或选项：'+key);
  return owner!=='makeup_styling'||!context.makeupScope||context.makeupScope==='all'||
   (context.makeupScope==='hair')===key.startsWith('hair_');
 });
 for(const choice of allowed)changeValue(proposed,choice);
 if(owner==='pose_expression'){
  require(context.poseContext,'缺少当前姿态场景或配方上下文');
  const supportFields=['base','weight','support_target'];
  const supportChanges=allowed.some(v=>supportFields.includes(v.variableId)&&
   draftSignature(cells(config.choice,v.variableId))!==draftSignature(cells(proposed,v.variableId)));
  if(supportChanges){
   require(!context.hasBoundSupport,'当前有已绑定场景支撑对象，请在姿态配置器重新确认');
   const explicitTarget=allowed.some(v=>v.variableId==='support_target');
   for(const controller of ['base','weight'])if(!explicitTarget)clearChangedPoseTarget(config.choice,proposed,controller,config.lockedVariables);
   const nextIds=['base','weight','support_contact','contact_response'].flatMap(key=>proposed.selections[key]??[]);
   if(!poseTargetRequired('support_target',nextIds)&&!config.lockedVariables?.includes('support_target'))
    delete proposed.custom_values.support_target;
  }
 }
 validateChoice(library,proposed);
 const result=retainLockedFields(library,config.choice,proposed,config.lockedVariables);
 validateChoice(library,result);
 const keys=new Set([...entry.choices.map(value=>value.variableId),...Object.keys(config.choice.custom_values),...Object.keys(result.custom_values)]);
 const rows=Array.from(keys).flatMap(key=>{
  const value=entry.choices.find(item=>item.variableId===key);
  const before=cells(config.choice,key),wanted=structuredClone(config.choice);
  if(value)changeValue(wanted,value);
  const candidate=value?cells(wanted,key):cells(proposed,key),after=cells(result,key);
  const changed=draftSignature(before)!==draftSignature(after);
  if(!value&&!changed)return [];
  const status=value&&!allowed.includes(value)?'outside-scope':config.lockedVariables?.includes(key)?'locked':changed?'changed':'unchanged';
  return [{id:key,label:library.variables.find(v=>v.id===key)?.name??key,before,candidate,after,status}];
 });
 return {owner,capturedVersion,contextFingerprint,entryId,rows,canSave:rows.some(row=>row.status==='changed'),
  next:{...structuredClone(config),choice:result,preset:''},...compilePair(context,result)};
}

export function verifyExtensionContext(review:ExtensionReview,context:ExtensionContext){
 require(review.owner===context.owner&&review.capturedVersion===context.version&&review.contextFingerprint===draftSignature(context),
  '配置器或本次上下文已变化，请重新预检');
 require(review.canSave,'没有可载入的差异');
}

export async function resolveExtensionComposition(entry:Entry,templates:readonly Template[]){
 if(entry.kind!=='composition-ref')return undefined;
 const ref=entry.schemeRef;
 const exact=templates.find(t=>!t.deletedAt&&t.kind==='generation'&&t.id===ref.schemeId&&t.version===ref.revision);
 if(!exact?.photography||!entry.requestedOwners.every(owner=>exact.photography!.modules.some(module=>module.id===owner))||
    await digest(exact.photography)!==ref.digest)return undefined;
 return exact.name;
}
