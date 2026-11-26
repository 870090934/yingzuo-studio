import type {NativeImage,NativeJob} from './types';
export type WebPhase='prepared'|'submitting'|'submitted'|'finished';
export interface WebTask {job:NativeJob;phase:WebPhase;prompt:string;images:NativeImage[];ratio:string;tabId?:number;documentId?:string;createdAt:number;claimedAt?:number;progressAt?:number;navigationAt?:number;uploadedKeys?:string[];sessionId?:string;activatedAt?:number;previousTaskId?:string;recoveryPrompt?:string;sentAt?:number;projectUrl?:string;initialConversationUrl?:string}
export interface WebSession {id:string;name:string;tabId?:number;url?:string;documentId?:string;activeId?:string;lastTurnId?:string;draftId?:string;queue:string[];projectUrl?:string;explicit?:boolean}
export interface WebPool {version:1;sessions:WebSession[]}
export const webMarker=(id:string)=>`[映作任务 ${id}]`;
export function webPrompt(input:{id:string;kind:'reverse'|'generate';prompt:string;ratio:string;reverseMode?:'professional'}){return `映作自动生成\n本条是独立任务，只使用本条附件和要求；不要沿用历史任务的人物、服装、场景或输出图片。\n${input.kind==='generate'?'请使用 ChatGPT 的图片生成功能，直接生成并返回一张图片。':input.reverseMode==='professional'?'请分析附件图片，仅返回本次要求的专业参数 JSON。':'请分析附件图片，只返回中文画面配方，不要生成图片。'}\n画幅：${input.ratio}。\n${input.prompt}\n\n${webMarker(input.id)}`;}
const PROJECT_PATH=/^\/g\/(g-p-[a-f0-9]{32})(?:-[a-zA-Z0-9-]+)?\/(project|c\/[a-zA-Z0-9-]+)$/;
function publicUrl(value:string){try{const u=new URL(value);return u.origin==='https://chatgpt.com'&&!u.username&&!u.password?u:undefined;}catch{return undefined;}}
export function projectId(value:string):string|undefined{return publicUrl(value)?.pathname.match(PROJECT_PATH)?.[1];}
export function normalizeProjectUrl(value:unknown):string{
 if(value===undefined||value==='')return '';
 if(typeof value!=='string')throw new Error('ChatGPT 项目地址无效');
 const u=publicUrl(value.trim());if(!u||!u.pathname.match(PROJECT_PATH)||!u.pathname.endsWith('/project')||u.search||u.hash)throw new Error('请填写 ChatGPT 项目首页地址（以 /project 结尾），不要填写单个对话地址');
 return u.origin+u.pathname;
}
/** Both project URL forms below come from the user-supplied entry and conversation links. */
export function chatUrl(value:string):boolean{const u=publicUrl(value);return !!u&&(u.pathname==='/'||/^\/c\/[a-zA-Z0-9-]+$/.test(u.pathname)||PROJECT_PATH.test(u.pathname));}
/** Project names are cosmetic; the project ID and page/conversation ID must still match. */
export function sameChatPage(left:string,right:string):boolean{
 const page=(value:string)=>{const u=publicUrl(value);if(!u||!chatUrl(value))return;const project=u.pathname.match(PROJECT_PATH);return project?`${u.origin}/g/${project[1]}/${project[2]}`:u.origin+u.pathname;};
 const expected=page(right);return expected!==undefined&&page(left)===expected;
}
export function conversationUrl(value:string,project?:string):string|undefined{
 const u=publicUrl(value);if(!u)return;
 const inProject=u.pathname.match(PROJECT_PATH),ordinary=/^\/c\/[a-zA-Z0-9-]+$/.test(u.pathname);
 if(project?inProject?.[1]===projectId(project)&&inProject?.[2].startsWith('c/'):ordinary||inProject?.[2].startsWith('c/'))return u.origin+u.pathname;
}
/** Only a user-selected public conversation link may opt an existing history into the pool. */
export function normalizeConversationUrl(value:unknown,project?:string):string{
 if(value===undefined||value==='')return '';
 if(typeof value!=='string')throw new Error('ChatGPT 对话地址无效');
 const u=publicUrl(value.trim()),chat=u&&conversationUrl(value.trim(),project);
 if(!u||!chat||u.search||u.hash)throw new Error('请填写所选 ChatGPT 项目内的完整对话地址（/c/…），不要填写项目首页或附加参数');
 return chat;
}
export function markedWebEntry(value:string):boolean{const u=publicUrl(value);return !!u&&chatUrl(value)&&/^#yingzuo=[a-zA-Z0-9-]+$/.test(u.hash);}
export function outputUrl(value:string):boolean{try{const u=new URL(value);return u.protocol==='blob:'&&u.origin==='https://chatgpt.com'||u.protocol==='https:'&&(u.hostname==='chatgpt.com'||u.hostname==='oaiusercontent.com'||u.hostname.endsWith('.oaiusercontent.com'));}catch{return false;}}
