import type {JobStatus,Ratio} from './types';

export type DirectorReferenceTarget={slot:'source'|'white'|'sketch'|'decompose'|'depth'}|{slot:'other';group:string};
export type DirectorImageReplacement={assetId:string;currentId:string;target:DirectorReferenceTarget;save:boolean};
export type DirectorImageState={status:JobStatus;assetId?:string;mime?:string;stage:string;error?:string};

export function directorReferenceLabel(target:DirectorReferenceTarget){
 return target.slot==='other'?target.group:({source:'样片',white:'白模',sketch:'线稿',decompose:'拆解图',depth:'深度图'})[target.slot];
}

export function directorImageIntent(text:string):{ratio:Ratio}|undefined{
 const input=text.normalize('NFKC').trim();
 if(/(?:能不能|能否|可以[吗么]|怎么|如何|不要(?:出|生|画)|别(?:出|生|画)|不用(?:出|生|画))/.test(input)||
    /(?:提交|预检|快速配置|工作台|只[写给要].{0,5}提示词)/.test(input))return;
 if(!/^(?:请\s*)?(?:给我\s*|帮我\s*|我要\s*|我想要\s*|直接\s*|在聊天里\s*)*(?:出图|出[一1]张|生成|画|做[一1]张|来[一1]张)/.test(input))return;
 if(!/(?:[一1]张|图|白底|黑线|线稿|剪影|白模|海报|照片|构图)/.test(input))return;
 const match=input.match(/(?:^|\D)(1\s*:\s*1|3\s*:\s*4|4\s*:\s*3|16\s*:\s*9|9\s*:\s*16)(?:\D|$)/);
 return {ratio:match?match[1].replace(/\s+/g,'') as Ratio:'auto'};
}

export function directorReferenceIntent(text:string){
 const input=text.normalize('NFKC').trim();
 if(/[？?]|(?:能不能|能否|可不可以|怎么|如何|是否|不要|不用|如果|确认后)/u.test(input))return;
 const savePattern='(?:并且?|再|也)?(?:保存|收录|存)(?:入|到|进)(?:资产库|素材库)|(?:并且?|再|也)?入库';
 const saveEnding=new RegExp('[,，\\s]*(?:'+savePattern+')[。.!！]*$','u');
 const save=saveEnding.test(input);
 const lead='(?:请|麻烦|帮我|给我|直接|现在|然后|\\s)*';
 const subject='(?:这[一1]?张(?:图(?:片)?)?|本张图|这幅图|当前(?:图(?:片)?|成图)|(?:我)?选中(?:的)?(?:这张)?(?:图(?:片)?)?)';
 const command=new RegExp('^'+lead+'(?:(?:把|将)?('+subject+'))?[\\s,，]*(?:设为|设置为|用作|作为|放到|放进|输出(?:到|至)|写入|(?:添加|加)到|发到|贴到|应用到|送到)\\s*(.+)$','u');
 const adopt=command.exec(save?input.replace(saveEnding,''):input);
 const saveOnly=save?new RegExp('^'+lead+'(?:把|将)\\s*(.+?)[\\s,，]*(?:'+savePattern+')[。.!！]*$','u').exec(input):null;
 const destination=adopt?.[2]?.replace(/[。.!！\s]+$/u,'');
 const inWorkbench=destination?.match(/^(?:当前)?工作台(?:里|中)?的?(?:参考素材(?:区|栏)?(?:的|里)?)?\s*(.*)$/u);
 const generic=destination&&/^(?:参考素材(?:区|栏)?|图片参考(?:区|栏)?|参考图片区)$/u.test(destination);
 const label=(inWorkbench?inWorkbench[1]||'样片':generic?'样片':destination)??saveOnly?.[1];
 if(!label)return;
 const slots:Partial<Record<string,'white'|'sketch'|'decompose'|'source'|'depth'>>={
  白模:'white',线稿:'sketch',拆解:'decompose',拆解图:'decompose',样片:'source',深度图:'depth',
  样片参考:'source',白模参考:'white',线稿参考:'sketch',拆解参考:'decompose',拆解图参考:'decompose',深度图参考:'depth',
 };
 const name=label.replace(/(?:分组|区域|区|栏|位置)$/u,'');
 const slot=Object.hasOwn(slots,name)?slots[name]:undefined;
 const group=name.replace(/参考$/u,'');
 if(!slot&&(!/^[\p{L}\p{N} _-]{1,40}$/u.test(group)||!name.endsWith('参考')&&!inWorkbench&&!adopt?.[1]))return;
 if(!slot&&/提示词|创作编辑/u.test(group))return;
 const target:DirectorReferenceTarget=slot?{slot}:{slot:'other',group};
 return {target,place:!!adopt,save};
}
