import bundle from './category-reverse-recipes.json';
import type {Ratio} from './types';

export const categoryRecipePack='1.0';
export type CategoryRecipe = {
 id:string;group:string;category:string;name:string;output:'text'|'image';default:boolean;
 aspect:'source'|'3:4'|'16:9'|null;usage:'reference'|'analysis_only';instruction:string;
};
export type CategoryRecipeOverride={text:string;revision:number};
export type CategoryRecipeOverrides=Record<string,CategoryRecipeOverride>;
export type CategoryRecipeStamp={id:string;name:string;version:string;usage:CategoryRecipe['usage']};
export type ImageDimensions={width:number;height:number};
const standardRecipeRatios=['1:1','3:4','4:3','9:16','16:9'] as const;
// The existing native bridge accepts these additional ratios on the image routes.
export const categoryImageRatios=[...standardRecipeRatios,'2:3','3:2','9:21','21:9'] as const;
export type CategoryImageRatio=Ratio|typeof categoryImageRatios[number];

export const categoryRecipes:readonly CategoryRecipe[]=bundle.recipes as CategoryRecipe[];
export const categoryRecipeById=new Map(categoryRecipes.map(recipe=>[recipe.id,recipe]));
export const isStructuralCategory=(id:string)=>id==='white'||id==='sketch'||id==='depth';

export function imageRecipesFor(category:string){
 return categoryRecipes.filter(recipe=>recipe.category===category&&recipe.output==='image');
}

export function selectedImageRecipeIds(category:string,selections?:Readonly<Record<string,readonly string[]>>){
 const selected=selections&&Object.hasOwn(selections,category)?selections[category]:undefined;
 return imageRecipesFor(category).filter(recipe=>selected?selected.includes(recipe.id):recipe.default).map(recipe=>recipe.id);
}

export function cleanCategoryRecipeOverrides(value:unknown):CategoryRecipeOverrides{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('分支配方格式无效');
 const cleaned:CategoryRecipeOverrides={};
 for(const [id,input] of Object.entries(value)){
  const row=input as CategoryRecipeOverride|undefined;
  if(!categoryRecipeById.has(id)||!row||typeof row.text!=='string'||!row.text.trim()||row.text.length>24000||
    !Number.isSafeInteger(row.revision)||row.revision<1)throw Error('分支配方正文或版本无效');
  cleaned[id]={text:row.text,revision:row.revision};
 }
 return cleaned;
}

export function recipeImageRatio(aspect:CategoryRecipe['aspect'],width:number,height:number,extended=false):CategoryImageRatio|undefined{
 if(aspect==='3:4'||aspect==='16:9')return aspect;
 if(aspect!=='source'||!(width>0&&height>0))return;
 return (extended?categoryImageRatios:standardRecipeRatios).find(ratio=>{
  const [a,b]=ratio.split(':').map(Number);
  return width*b===height*a;
 });
}

export function sameImageAspect(source:ImageDimensions,result:ImageDimensions){
 return result.width>0&&result.height>0&&source.width*result.height===source.height*result.width;
}
