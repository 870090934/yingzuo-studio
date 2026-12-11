import {guardOrdinaryReferenceAssets} from './asset-access';
import type {JobManager} from './jobs';
import type {Store} from './store';
import {makeSnapshot,reversePrompt} from '../shared/domain';
import type {Preferences,Template} from '../shared/types';
import {findStructureRecipe} from '../shared/structure-analysis';

export async function startStructureAnalysis(db:Store,jobs:Pick<JobManager,'create'>,prefs:Preferences,request:unknown){
 if(!request||typeof request!=='object'||Array.isArray(request))throw Error('画面结构分析请求无效');
 const {sourceId,recipeId,version,textModel}=request as Record<string,unknown>;
 if(Object.keys(request).some(key=>!['sourceId','recipeId','version','textModel'].includes(key))||
    typeof sourceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sourceId)||
    typeof recipeId!=='string'||!Number.isSafeInteger(version)||
    (textModel!==undefined&&textModel!=='codex'&&textModel!=='gemini-4-neon'))
  throw Error('画面结构分析的图片、配方或模型无效');
 const {recipe,issue}=findStructureRecipe(await db.all('templates'));
 if(!recipe)throw Error(issue);
 if(recipe.id!==recipeId||recipe.version!==version)throw Error('VIKO版本配方已更新，请重新核对后输出');
 const source=await db.get('assets',sourceId);
 if(!source||source.deletedAt)throw Error('所选图片已不可用，请重新选择');

 const reverseProvider=textModel==='gemini-4-neon'?'evolink':textModel==='codex'?'codex':prefs.quick.reverseProvider;
 const settings={...prefs,quick:{...prefs.quick,reverseProvider,variables:{}}};
 const jobRequest={kind:'reverse' as const,sourceId,reverseTemplateId:recipe.id,mode:'reference' as const,ratio:'auto' as const,
  count:1,batch:'variants' as const,inputs:{source:true,identity:false,recipe:false,decompose:false,white:false}};
 const snapshot=makeSnapshot(jobRequest,[],[recipe],settings,[]);
 snapshot.structureAnalysis=true;
 reversePrompt(snapshot);
 const guards=guardOrdinaryReferenceAssets([sourceId]);
 guards.push({table:'templates',id:recipe.id,update:(current:Template|undefined)=>{
  if(!current||current.deletedAt||current.version!==recipe.version||current.updatedAt!==recipe.updatedAt)
   throw Error('VIKO版本配方已更新，请重新核对后输出');
 }});
 const [job]=await jobs.create(jobRequest,snapshot,guards);
 return {id:job.id};
}
