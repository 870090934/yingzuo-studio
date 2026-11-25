export const helpLabels={
 control_content:'控制内容',description:'定义',visual_effect:'视觉效果',recommended_usage:'推荐使用场景',
 technical_notes:'专业注意事项',usage_tips:'使用指导',core_combination:'核心组合'
} as const;
export type HelpKey=keyof typeof helpLabels;
export type HelpText=Partial<Record<HelpKey,string>>;
export const variableHelp:HelpKey[]=['control_content','description','technical_notes','usage_tips'];
export const optionHelp:HelpKey[]=['description','visual_effect','recommended_usage','technical_notes'];
export const presetHelp:HelpKey[]=['core_combination',...optionHelp];
export function matchesHelp(item:HelpText&{id:string;name:string;prompt?:string;short_prompt?:string},query:string){
 const terms=query.trim().toLocaleLowerCase().split(/\s+/);
 const text=[item.id,item.name,item.prompt,item.short_prompt,...Object.keys(helpLabels).map(k=>item[k as HelpKey])].join('\n').toLocaleLowerCase();
 return terms.every(term=>text.includes(term));
}
export function validateHelp(item:HelpText){
 for(const key of Object.keys(helpLabels) as HelpKey[])if(item[key]!==undefined&&typeof item[key]!=='string')throw Error(helpLabels[key]+'应为文本');
}
