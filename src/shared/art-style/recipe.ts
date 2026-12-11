import {draftSignature} from '../draft-comparison';
import {selectCandidate} from './arbitrate';
import {ART_STYLE_ID, ART_STYLE_VERSION, artFusions, artModes, artOptions, artPreset, artPresetOptions, artVariables,
  type ArtMode, type ArtPreset, type ArtVariable} from './catalog';
import type {ParameterBlock} from '../parameter-blocks';
import {sceneAnchors, type SceneAdoption} from '../scene-styling';
import type {IdentitySnapshot,Snapshot} from '../types';

export type ArtTarget = {kind:'background'|'ornament'|'full'} |
  {kind:'object'|'person'|'area'; id:string; revision:string; label:string; leaf?:'clothing'|'hair'|'hands'};
export type ArtScope = ArtTarget['kind'];
export type ArtEntryId = 'primary'|'aux1'|'aux2';
type Picks = Partial<Record<ArtVariable, string | null>>;
export interface ArtLayer { preset: string; target: ArtTarget; picks: Picks }
export interface ArtChoice {
  mode: ArtMode;
  fusion: keyof typeof artFusions;
  primary: ArtLayer;
  auxiliaries: Partial<Record<Exclude<ArtEntryId,'primary'>, ArtLayer>>;
  winners: Record<string, ArtEntryId>;
  locks: Record<string, string>;
  protect: Array<'background'|'ornament'|'hands'|'hair'|'clothing'>;
  compact: boolean;
}
export interface ArtAdoption {version: typeof ART_STYLE_VERSION; choice: ArtChoice}
export interface ArtContext {
  baseId?: string;
  scene?: SceneAdoption;
  people?: readonly IdentitySnapshot[];
}
export interface ArtRow {
  key: string;
  target: ArtTarget;
  variable: ArtVariable;
  candidates: Array<{entry: ArtEntryId;value: string}>;
  value?: string;
}
const artBaseMedia:Record<string,string>={transparent:'watercolor',impasto:'oil',paletteknife:'oil',glaze:'oil',silkWash:'gongbi',celShade:'cel'};
export const artProtection = {background:'背景',ornament:'图面装饰',hands:'手部',hair:'头发',clothing:'服装与配饰'} as const;
const personLeaves = ['clothing','hair','hands'] as const;
const slotIds = ['aux1','aux2'] as const;
const commonTargets = ['background','ornament','full'] as const;
const targetLabels = {background:'背景表面',ornament:'图面独立装饰层',full:'整幅图面'} as const;
const propertyKey = (target:ArtTarget, variable:ArtVariable) =>
  JSON.stringify(['art_style', target.kind, 'id' in target ? target.id : target.kind, 'leaf' in target ? target.leaf ?? 'surface' : 'surface', variable]);

export function artTargets(context: ArtContext): ArtTarget[] {
  const objects = sceneAnchors(context.scene?.choice).map(object => ({
    kind:'object' as const, id:object.id, label:object.name,
    revision:draftSignature([context.scene?.version,context.scene?.choice,context.baseId ?? null])!,
  }));
  const people = (context.people ?? []).flatMap(person => personLeaves.map(leaf => ({
    kind:'person' as const, id:person.cardId, leaf, label:person.name + '的' + artProtection[leaf],
    revision:draftSignature([person.versionId,person.referenceIds,person.description,context.baseId ?? null])!,
  })));
  return [...commonTargets.map(kind=>({kind})), ...objects, ...people];
}
export function artSemanticTarget(label:string,context:ArtContext):ArtTarget|undefined {
  const text=label.trim();
  const baseId=context.baseId;
  if (!baseId||!boundedText(text,80)) return;
  return {kind:'area',id:text,label:text,revision:baseId};
}
export function artTargetLabel(target: ArtTarget) {
  return 'label' in target ? target.label : targetLabels[target.kind];
}
export function targetsForMode(targets: readonly ArtTarget[], mode: ArtMode, auxiliary = false): ArtTarget[] {
  switch (mode) {
    case 'background': return targets.filter(target=>target.kind==='background');
    case 'overlay': return targets.filter(target=>target.kind==='background'||target.kind==='ornament'||target.kind==='object'||target.kind==='area');
    case 'local': return targets.filter(target=>target.kind==='object'||target.kind==='person'||target.kind==='area'||auxiliary&&target.kind==='ornament');
    case 'full': return targets.filter(target=>target.kind==='full'||auxiliary);
  }
}
export function artChoices(choice: ArtChoice): Array<[ArtEntryId,ArtLayer]> {
  return [['primary',choice.primary],...slotIds.flatMap(slot=>choice.auxiliaries[slot] ? [[slot,choice.auxiliaries[slot]!] as [ArtEntryId,ArtLayer]] : [])];
}
export function newArtChoice(preset:ArtPreset,mode:ArtMode,target:ArtTarget):ArtChoice {
  return {mode, fusion:'by-target',primary:{preset:preset.id,target,picks:{}},auxiliaries:{},
    winners:{},locks:{},protect:[],compact:false};
}
export function artLayerVariables(preset:ArtPreset, choice:ArtChoice, auxiliary:boolean):ArtVariable[] {
  const keys = Object.keys(preset.picks) as ArtVariable[];
  if (auxiliary && choice.fusion==='property-borrow') return [...(preset.borrow??[])];
  const overlay=choice.mode==='overlay'||auxiliary&&choice.fusion==='process-overlay';
  return keys.filter(key=>!(key==='V04'&&overlay)&&!(key==='V05'&&preset.id==='watercolor'&&!overlay));
}
function displayedOptions(preset:ArtPreset,variable:ArtVariable) {
  return artPresetOptions(preset,variable);
}
const isRecord = (value: unknown): value is Record<string,unknown> => !!value&&typeof value==='object'&&!Array.isArray(value);
function boundedText(value:unknown,max:number):value is string {
  return typeof value==='string' && value.trim()===value && !!value && value.length<=max &&
    !/[\u0000-\u001f\u007f]/.test(value);
}
function readTarget(value:unknown):ArtTarget {
  if (!isRecord(value)) throw Error('艺术表现作用区无效');
  if (commonTargets.includes(value.kind as typeof commonTargets[number])) return {kind:value.kind as typeof commonTargets[number]};
  if ((value.kind!=='object'&&value.kind!=='person'&&value.kind!=='area') || !boundedText(value.id,150) ||
      !boundedText(value.revision,24000) || !boundedText(value.label,220)) throw Error('艺术表现对象引用无效');
  if (value.kind==='person') {
    if (!personLeaves.includes(value.leaf as typeof personLeaves[number])) throw Error('请选择明确的服装、头发或手部');
    return {kind:value.kind,id:value.id,label:value.label,revision:value.revision,leaf:value.leaf as typeof personLeaves[number]};
  }
  return {kind:value.kind,id:value.id,label:value.label,revision:value.revision};
}
function readLayer(value:unknown):ArtLayer {
  if (!isRecord(value)||typeof value.preset!=='string'||!isRecord(value.picks)) throw Error('艺术表现方案无效');
  const preset=artPreset(value.preset);
  if (!preset) throw Error('艺术表现预设不存在');
  const picks:Picks={};
  for (const [key,option] of Object.entries(value.picks)) {
    const choices=displayedOptions(preset,key as ArtVariable);
    if (!Object.keys(choices).length || option!==null&&(typeof option!=='string'||!Object.hasOwn(choices,option)))
      throw Error('艺术表现选项不适用于当前技法');
    picks[key as ArtVariable]=option as string|null;
  }
  return {preset:preset.id,target:readTarget(value.target),picks};
}
export function readArtChoice(value:unknown):ArtChoice {
  if (!isRecord(value)||typeof value.mode!=='string'||!Object.hasOwn(artModes,value.mode) ||
      typeof value.fusion!=='string'||!Object.hasOwn(artFusions,value.fusion)||typeof value.compact!=='boolean'||
      !isRecord(value.auxiliaries)||!isRecord(value.winners)||!isRecord(value.locks)||
      !Array.isArray(value.protect)||value.protect.length>5||!value.protect.every(item=>typeof item==='string'&&Object.hasOwn(artProtection,item)))
    throw Error('艺术表现配置无效');
  const auxiliaries:ArtChoice['auxiliaries']={};
  for (const [slot,entry] of Object.entries(value.auxiliaries)) {
    if (slot!=='aux1'&&slot!=='aux2') throw Error('艺术表现最多可选两个辅助技法');
    auxiliaries[slot]=readLayer(entry);
  }
  const winners=Object.entries(value.winners);
  const locks=Object.entries(value.locks);
  if (winners.length>75||locks.length>75||
      winners.some(([k,slot])=>!boundedText(k,450)||!['primary',...slotIds].includes(slot as ArtEntryId)) ||
      locks.some(([k,pick])=>!boundedText(k,450)||!boundedText(pick,100))) throw Error('艺术表现裁决或锁定无效');
  return {mode:value.mode as ArtMode, fusion:value.fusion as ArtChoice['fusion'],primary:readLayer(value.primary),auxiliaries,
    winners:Object.fromEntries(winners) as ArtChoice['winners'],locks:Object.fromEntries(locks) as ArtChoice['locks'],
    protect:[...new Set(value.protect)] as ArtChoice['protect'],compact:value.compact};
}
export function readArtAdoption(value:unknown):ArtAdoption {
  if (!isRecord(value)||value.version!==ART_STYLE_VERSION) throw Error('艺术表现采用记录版本无效');
  return {version:ART_STYLE_VERSION,choice:readArtChoice(value.choice)};
}
export function snapshotArtStyle(snapshot:Snapshot) {
  return snapshot.editArtStyle?.artStyle??snapshot.inputs?.parameters?.find(block=>block.id===ART_STYLE_ID)?.artStyle;
}
export function snapshotArtNeedsApproval(snapshot:Snapshot) {
  const adoption=snapshotArtStyle(snapshot);
  return !!adoption&&artNeedsApproval(adoption.choice);
}
export function artNeedsApproval(choice:ArtChoice) {
  return artChoices(choice).some(([,layer])=>layer.target.kind==='person'||layer.target.kind==='full'||layer.target.kind==='area');
}
export function artApprovalKey(choice:ArtChoice,context:ArtContext) {
  return draftSignature([choice,context.baseId ?? null,context.people ?? [],context.scene ?? null])!;
}
export function artContextIssue(choice:ArtChoice,context:ArtContext) {
  const targets=artTargets(context);
  for (const [,layer] of artChoices(choice)) {
    if (layer.target.kind==='area'&&draftSignature(layer.target)===draftSignature(artSemanticTarget(layer.target.label,context))) continue;
    if (!targets.some(target=>draftSignature(target)===draftSignature(layer.target)))
      return '艺术表现所绑定的原图、人物或场景对象已变化，请重新选择作用区';
  }
}
function blockedTarget(target:ArtTarget,choice:ArtChoice) {
  return (target.kind==='background'||target.kind==='ornament')&&choice.protect.includes(target.kind) ||
    target.kind==='person'&&!!target.leaf&&choice.protect.includes(target.leaf);
}
export function previewArtStyle(choice:ArtChoice) {
  const rows=new Map<string,ArtRow>(), issues=new Set<string>();
  for (const [entry,layer] of artChoices(choice)) {
    const preset=artPreset(layer.preset)!;
    const auxiliary=entry!=='primary';
    if (!targetsForMode([layer.target],choice.mode,auxiliary).length) issues.add('当前模式不适用于「'+artTargetLabel(layer.target)+'」');
    if (!preset.modes.includes(choice.mode) && !(auxiliary&&
      (choice.fusion!=='by-target'||preset.modes.some(mode=>targetsForMode([layer.target],mode,true).length))))
      issues.add('当前模式不适用于「'+preset.name+'」');
    if (blockedTarget(layer.target,choice)) {
      issues.add('「'+artTargetLabel(layer.target)+'」受保护，请调整目标或保护范围');
      continue;
    }
    for (const variable of artLayerVariables(preset,choice,auxiliary)) {
      // Borrowing selects individual contributions explicitly. Missing means no contribution.
      const borrow=auxiliary&&choice.fusion==='property-borrow';
      const value=Object.hasOwn(layer.picks,variable) ? layer.picks[variable] : borrow ? undefined : preset.picks[variable];
      if (!value) continue;
      const key=propertyKey(layer.target,variable);
      const row=rows.get(key)??{key,target:layer.target,variable,candidates:[]};
      row.candidates.push({entry,value});
      rows.set(key,row);
    }
  }
  const effective=[...rows.values()].sort((a,b)=>a.key.localeCompare(b.key));
  for (const row of effective) {
    const candidates=row.candidates.sort((a,b)=>a.entry.localeCompare(b.entry));
    const locked=choice.locks[row.key];
    if (locked&&!candidates.some(c=>c.value===locked)) {
      issues.add('锁定值缺少当前来源 · '+artTargetLabel(row.target)+' / '+artVariables[row.variable]);
      continue;
    }
    const winner=selectCandidate(candidates.filter(candidate=>!locked||candidate.value===locked),choice.winners[row.key]);
    if (!winner) issues.add('请选择有效来源 · '+artTargetLabel(row.target)+' / '+artVariables[row.variable]);
    row.value=winner?.value;
  }
  for (const key of Object.keys(choice.locks)) if(!rows.has(key)) issues.add('锁定属性已不在当前作用区，请解除该锁');
  for (const key of Object.keys(choice.winners)) if(!rows.has(key)) issues.add('已选来源的属性消失，请清除旧裁决');
  for (const row of effective) {
    if(row.variable!=='V24'||!row.value)continue;
    const base=rows.get(propertyKey(row.target,'V04'))?.value;
    const expected=artBaseMedia[row.value];
    if(base&&expected&&base!==expected)issues.add('铺色手法与该区域基础媒介冲突 · '+artTargetLabel(row.target));
  }
  const primary=effective.filter(row=>row.candidates.some(candidate=>candidate.entry==='primary'));
  if (!primary.some(row=>row.value&&row.variable!=='V34')) issues.add('主技法至少需要一个有效表现属性');
  if ((choice.mode==='local'||choice.mode==='full')&&!primary.some(row=>row.variable==='V04'&&row.value))
    issues.add('媒介转译需要明确的基础媒介');
  const groups=new Map<string,{target:ArtTarget; parts:string[]}>();
  for (const row of effective) {
    if (!row.value) continue;
    const key=propertyKey(row.target,'V33');
    const group=groups.get(key)??{target:row.target,parts:[]};
    group.parts.push(artOptions[row.variable]![row.value]!);
    groups.set(key,group);
  }
  const ordered=[...groups.values()].sort((a,b)=>Number(b.target.kind==='full')-Number(a.target.kind==='full'));
  const excluded=choice.protect.map(key=>artProtection[key]);
  const protection='保留原人物身份、五官结构、身材、妆服形制、姿态、已有对象、空间关系、镜头画幅与原色光；禁止新增文案。';
  const full=ordered.map((group,index)=>
    (group.target.kind==='full'?'转译已确认的':index&&choice.mode==='full'?'整图中的局部优先规则，仅在':'仅在')+
    artTargetLabel(group.target)+'呈现：'+group.parts.join('，')+'。'+
    (group.target.kind==='full'?'保持可辨识结构，绘画区的画材表现覆盖原摄影表面细节。':choice.mode==='full'
      ?'技法边界收于该目标，外部仍采用整幅表现。':'媒介边界收于该目标，其他区域继续沿用原表现。')).join('\n')+
    '\n'+protection+(excluded.length?' 这些区域保留原有表现：'+excluded.join('、')+'。':'')+
    (choice.mode!=='full'&&!ordered.some(group=>group.target.kind==='person')?' 所有人物继续保持原摄影质感。':'');
  const short=ordered.map(group=>artTargetLabel(group.target)+'：'+group.parts.join('、')).join('；')+
    '。'+protection+(excluded.length?' 保持'+excluded.join('、')+'原表现。':'')+
    (choice.mode!=='full'&&!ordered.some(group=>group.target.kind==='person')?' 人物保原摄影质感。':'');
  return {rows:effective, issues:[...issues], full:issues.size?'':full, short:issues.size?'':short};
}
export function makeArtStyleBlock(choice:ArtChoice):ParameterBlock {
  const artStyle=readArtAdoption({version:ART_STYLE_VERSION,choice});
  const result=previewArtStyle(artStyle.choice);
  if (result.issues.length) throw Error(result.issues.join('；'));
  return {id:ART_STYLE_ID,name:'艺术表现',text:choice.compact?result.short:result.full,artStyle};
}
export function makeArtRequestBlock(block:ParameterBlock,context:ArtContext,approval?:string) {
  if (block.id!==ART_STYLE_ID||!block.artStyle) throw Error('缺少结构化艺术表现配置');
  const choice=block.artStyle.choice;
  const issue=artContextIssue(choice,context);
  if (issue) throw Error(issue);
  if (artNeedsApproval(choice)&&approval!==artApprovalKey(choice,context))
    throw Error('当前人物或完整艺术转译需要从工作台确认本次具体范围');
  return makeArtStyleBlock(choice);
}
