import assert from 'node:assert/strict';
import test from 'node:test';
import {compactDirectorPrompt} from '../src/background/director-compaction';
import type {NativeClient} from '../src/background/native';
import type {DirectorChatSettings} from '../src/shared/director-chat';
import {measureShotBudget} from '../src/shared/prompt-budget';
import type {CreateRequest} from '../src/shared/types';

const settings:DirectorChatSettings={model:'gpt-6.2-sol',effort:'low',budget:8000,instructions:'',
 systemPrompt:'导演测试配置',includeWorkbench:true,autoImages:true};
const original='使用 35mm 和 3:4 竖幅，标牌写“咖啡馆”。自然窗光，使用柔和的自然窗光照亮主体。';
const shorter='35mm，3:4 竖幅。标牌写“咖啡馆”。柔和窗光照亮主体。';
const request:CreateRequest={kind:'generate',mode:'reference',provider:'evolink',prompt:original,
 sourceId:'reference',inputs:{source:true,identity:false,recipe:true,white:false,decompose:false}};

function bridge(reply:unknown){
 const calls:{op:string;args?:Record<string,unknown>}[]=[];
 const native={async request<T>(op:string,args?:Record<string,unknown>){calls.push({op,args});return {text:JSON.stringify(reply)} as T;}} satisfies Pick<NativeClient,'request'>;
 return {native,calls};
}

test('editor shortening uses the configured director once, sends only text and checks the rewritten request',async()=>{
 const {native,calls}=bridge({prompt:shorter});
 const requests:CreateRequest[]=[];
 const result=await compactDirectorPrompt(native,settings,original,request,async candidate=>{
  requests.push(candidate);
  const {report}=await measureShotBudget({provider:'evolink',mode:'reference',ratio:'3:4',count:1,batch:'variants',
   variables:{},preserve:[],prompt:candidate.prompt!},candidate.prompt!,[]);
  report.outcome=candidate.prompt===original?'overflow':'within-local-limits';
  report.compilation={inputTokens:4000,safeCharacters:3200,originalEstimatedTokens:4011,originalCharacters:3202,
   full:candidate.prompt!,execution:candidate.prompt!,changes:[],characters:28,estimatedTokens:40,source:'estimated',status:'within'};
  return [report];
 });
 assert.deepEqual(requests,[request,{...request,prompt:shorter}]);
 assert.equal(result.prompt,shorter);assert.equal(result.budget,'fits');
 assert.equal(calls.length,1);assert.equal(calls[0].op,'director.chat');
 const args=calls[0].args!;
 assert.deepEqual(args.images,[]);
 assert.equal(args.context,undefined);assert.equal(args.businessTools,undefined);
 assert.equal((args.settings as DirectorChatSettings).model,settings.model);
 assert.equal((args.settings as DirectorChatSettings).systemPrompt,settings.systemPrompt);
 assert.equal((args.settings as DirectorChatSettings).includeWorkbench,false);
 const input=JSON.parse(String(args.text));
 assert.equal(input.创作正文,original);assert.equal(input.生图模型,'doubao-seedream-5.5');
 assert.equal(input.期望Token,1);
 assert.equal(String(args.text).includes('reference'),false);
});
test('editor shortening rejects omitted protected text and missing director model',async()=>{
 const {native,calls}=bridge({prompt:'135mm，3:4 竖幅。柔和窗光。'});
 await assert.rejects(compactDirectorPrompt(native,{...settings,model:null},original,request),/绑定对话模型/);
 assert.equal(calls.length,0);
 await assert.rejects(compactDirectorPrompt(native,settings,original,request),/缺少原文的指定文字或数值/);
 assert.equal(calls.length,1);
});
