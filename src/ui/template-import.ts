import type {AdoptedPalette} from '../shared/color/photographic';
import {validateTemplate} from '../shared/domain';
import type {PhotographyRegistry} from '../shared/photography-registry';
import type {Template} from '../shared/types';

export const TEMPLATE_PALETTE_REVIEW_NOTICE='待复核：采用色板仅保留历史快照，本机没有匹配的资产版本。此处只读；如需应用，请在摄影色彩配置器中重新确认色板。';

export async function previewTemplateImport(
 json:string, getRegistry:()=>Promise<PhotographyRegistry>, matches:(palette:AdoptedPalette)=>Promise<boolean>,
):Promise<{mode:'read-only'|'editable';template:Template}>{
 const data=JSON.parse(json) as {format?:string;schema?:number;template?:Template}|null;
 if(data?.format!=='portrait-studio-template'||data.schema!==1||!data.template)throw Error('不支持的方案格式');
 const t=data.template;
 validateTemplate(t,t.photography?await getRegistry():undefined);
 for(const m of t.photography?.modules??[]){
  const adopted=m.choice.adoptedPalette;
  if(adopted&&!(await matches(adopted)))return {mode:'read-only',template:t};
 }
 return {mode:'editable',template:t};
}
