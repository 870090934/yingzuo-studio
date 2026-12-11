import type {Template} from '../shared/types';

export const recipeCategories=[
  ['all','全部'],['generation','生图配方'],['reverse','反推配方'],['decompose','拆解'],
  ['white','白模'],['continue','继续创作'],['functions','能力配方'],['defaults','快速配方'],
  ['body','身材配方'],['sketch','线稿'],['category-reverse','分类反推'],
] as const;

export type RecipeCategory=typeof recipeCategories[number][0];
export type PreparationCategory=Extract<RecipeCategory,'decompose'|'white'|'sketch'>;

export function recipeCategoryLabel(category:RecipeCategory){
  return recipeCategories.find(([id])=>id===category)![1];
}

export function templateCategory(category:RecipeCategory):category is Template['kind']{
  return category==='generation'||category==='reverse'||category==='continue'||category==='body';
}
