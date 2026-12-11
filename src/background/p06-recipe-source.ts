import {draftSignature} from '../shared/draft-comparison';
import {resolvePhotographyColor} from '../shared/domain';
import {sha256} from '../shared/sha256';
import type {ParameterBlock} from '../shared/parameter-blocks';
import type {Template} from '../shared/types';
import type {Ledger} from './look-draft';
import type {Contribution} from './paragraph-edit';

export function templateContentHash(template:Template){
 return sha256(new TextEncoder().encode(draftSignature(template)!));
}

// Reconcile only attested whole module boundaries. An edited free-text recipe is never split by matching words.
export function recipeForEmission(template:Template,blocks:readonly ParameterBlock[],excluded:Set<string>){
 const modules=template.photography?.modules;
 if(!modules?.length)return template;
 const byOwner=new Map(blocks.map(block=>[block.id,block]));
 const overlaps=modules.filter(module=>byOwner.has(module.id));
 if(!overlaps.length)return template;
 // Explicit photographic color already has a dedicated replacement rule in makeSnapshot.
 const remove=overlaps.filter(module=>module.id!=='photographic_color'||excluded.has(module.id));
 if(!remove.length)return template;
 if(modules.some(module=>typeof module.text!=='string')||modules.map(module=>module.text).filter(Boolean).join('\n')!==template.instruction)
  throw Error('SOURCE_UNMAPPED');
 for(const module of remove){
  if(excluded.has(module.id))continue;
  const block=byOwner.get(module.id)!;
  if(!block.lookChoice||draftSignature(block.lookChoice)!==draftSignature(module.choice)||block.text!==module.text)
   throw Error('CONTRIBUTION_CONFLICT');
 }
 const remaining=modules.filter(module=>!remove.includes(module));
 return {...template,instruction:remaining.map(module=>module.text).filter(Boolean).join('\n'),photography:{schema:1 as const,modules:remaining}};
}

export async function recipeContribution(host:Ledger,template:Template|undefined):Promise<Contribution|undefined>{
 const inputs=host.draft.inputs;
 if(!inputs?.recipe||!inputs.generationRecipeId)return;
 const stamp=host.adoptedRecipe;
 if(!stamp||stamp.id!==inputs.generationRecipeId)throw Error('SOURCE_UNMAPPED');
 if(!template||template.deletedAt||template.kind!=='generation'||template.id!==stamp.id||
    template.version!==stamp.version||await templateContentHash(template)!==stamp.digest)throw Error('SOURCE_STALE');
 const overridesColor=!!inputs.parameters?.some(block=>block.id==='photographic_color');
 return {source:{kind:'recipe',objectId:host.creationKey,contributionKey:stamp.id,version:String(stamp.version),generation:stamp.generation},
  text:resolvePhotographyColor(template,overridesColor).text};
}
