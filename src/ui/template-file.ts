import {makeAsset,type StudioAsset} from '../shared/color/assets';
import {validateAdoption} from '../shared/color/photographic';
import {validateTemplate} from '../shared/domain';
import {approvedLibraries} from '../shared/photography-registry';
import type {SavedParameters} from '../shared/parameter-catalog';
import type {Template} from '../shared/types';
import {rpc} from './api';
import {previewTemplateImport,unmatchedModules} from './template-import';
import type {AdoptedPalette} from '../shared/color/photographic';

const registry=async()=>approvedLibraries(await rpc<SavedParameters[]>('parameters.list'));
const matches=(adoptedPalette:AdoptedPalette)=>rpc<boolean>('studio.colors.matchesAdoption',{adoptedPalette});

export async function validateCurrentTemplate(t:Template){
 validateTemplate(t,t.photography?await registry():undefined);
}

export async function unmatchedPaletteModules(t:Template){
 return unmatchedModules(t,matches);
}

// The module budget is enforced separately. Reserve room for the complete recipe
// and allow older indented exports under the same hard file-size limit.
const maxTemplateFileBytes=4*1024*1024;
function checkTemplateFileSize(file:Blob){
 if(file.size>maxTemplateFileBytes)throw Error('方案文件超过 4 MiB');
}

export function exportTemplateFile(t:Template){
 const file=new Blob([JSON.stringify({format:'portrait-studio-template',schema:1,template:t})],{type:'application/json'});
 checkTemplateFileSize(file);
 return file;
}

export async function readTemplateFile(file:Blob){
 checkTemplateFileSize(file);
 const {template,missing}=await previewTemplateImport(await file.text(),registry,matches);
 return {template:{...template,id:'',isDefault:false},missing};
}

export async function readoptHistoricalPalette(t:Template,moduleId:string){
 await validateCurrentTemplate(t);
 const next=structuredClone(t),row=next.photography?.modules.find(m=>m.id===moduleId);
 if(!row?.choice.adoptedPalette)throw Error('找不到历史色板');
 const {palette}=validateAdoption(row.choice.adoptedPalette);
 const asset=await rpc<StudioAsset>('studio.colors.save',{asset:makeAsset(palette.name.slice(0,200),{kind:'palette',palette},['摄影配色'])});
 if(asset.data.kind!=='palette')throw Error('色库未返回色板');
 row.choice.adoptedPalette={assetId:asset.id,revision:asset.revision,palette:asset.data.palette};
 next.id='';next.isDefault=false;
 return next;
}
