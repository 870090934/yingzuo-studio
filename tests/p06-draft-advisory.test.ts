import type {Creation} from '../src/shared/types';
import {reviewDirectorSuggestion,type SuggestionReviewInput} from '../src/shared/global-agent-professional/suggestion-preview';
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/background/store';
import {DraftTargets,type DraftAuthority} from '../src/background/draft-targets';
import {createInstalledAgent} from '../src/background/installed-agent';
import {DraftAdvisory} from '../src/background/p06-advisory';
import {LookDraft} from '../src/background/look-draft';
import type {DraftBinding} from '../src/shared/draft-target';
import {validAdviceRequest,type AdviceChange} from '../src/shared/p06-advisory';
import fixtures from '../collaboration/experience/packages/p06-draft/scope/scope-fixtures.json';

const changes:AdviceChange[]=[{kind:'freeText',source:{kind:'manual'},text:'傍晚的窗光'}];
async function setup(){
 const db=new Store('advice-'+crypto.randomUUID()),workbench=new LookDraft(db,{get:async()=>({}),set:async()=>{throw Error('unexpected write');}});
 const targets=new DraftTargets(db,()=>workbench.initialLedger()),a=new DraftAdvisory(targets);
 const document='window-a',sessionId=crypto.randomUUID();
 const authority:DraftAuthority={sessionId,verify:async()=>{},check:()=>{},guards:[]};
 const create=async()=>{
  const {draftId,scope,draftRevision}=await targets.create(crypto.randomUUID(),'同名稿',{kind:'single'});return {draftId,scope,draftRevision};
 };
 const t=await create();await targets.read(t,document);
 const grant=(t:DraftBinding,ids:string[]=[],body=true,edit=true)=>a.grant(document,authority,t,ids,body,edit);
 const tool=(t:DraftBinding,op:string,args:object)=>a.tool(document,sessionId,{...t,op,...args});
 const prepare=async()=>{await tool(t,'p06.propose',{changes});return a.prepare(document,sessionId,t,'change-1',changes);};
 return {db,document,sessionId,targets,a,authority,create,t,grant,tool,prepare};
}
test('批准包里的工具请求保持封闭，人工预览与生成操作不进入注册表',()=>{
 for(const f of fixtures.wire)if(!('direction' in f))assert.equal(validAdviceRequest(f.message),f.valid,f.id);
});
test('双入口的纯读建议和预览不建账，明确确认和撤销只接受原稿/会话与原号',async()=>{
 const {db,targets,a,sessionId,document,t,create,grant,tool,prepare}=await setup();
 const other=await create();const before=await db.all('meta');
 const tools=await grant(t);assert.equal(tools.tools.length,4);
 assert.equal((await tool(other,'p06.readDraft',{view:'outline'})).status,'unavailable');
 const preview=await prepare();
 const result=await tool(t,'p06.preview',{changes,expectedRevision:t.draftRevision});assert.equal(result.status,'preview');assert.ok(!('previewId' in result));
 assert.deepEqual(await db.all('meta'),before);
 const id=crypto.randomUUID();
 const receipt=await targets.confirm(t,preview.previewId,preview.previewDigest,id,document);
 const current={...t,draftRevision:receipt.draftRevision};assert.equal((await targets.read(t)).text,'傍晚的窗光');
 assert.equal((await tool(t,'p06.checkOperation',{operationId:id})).status,'recorded');
 const undo=await a.prepare(document,sessionId,current,'',[],id);
 const reversed=await targets.confirm(current,undo.previewId,undo.previewDigest,'undo',document);
 assert.equal(reversed.kind,'undo');assert.equal((await targets.read(t)).text,'');
 assert.equal((await db.all('jobs')).length,0);
});
test('撤权和切稿使人工确认失效；再次读取同名稿及历史原号不会透露原稿',async()=>{
 const {db,targets,a,sessionId,document,t,create,grant,tool,prepare}=await setup();const other=await create();
 await grant(t);const p=await prepare();const before=await db.all('meta');a.revoke(document,sessionId);
 await assert.rejects(()=>targets.confirm(t,p.previewId,p.previewDigest,'old',document),/DENIED/);
 await grant(t);const q=await prepare();await targets.read(other,document);await targets.read(t,document);
 await assert.rejects(()=>targets.confirm(t,q.previewId,q.previewDigest,'aba',document));
 assert.deepEqual(await db.all('meta'),before);
 assert.deepEqual(await tool(t,'p06.checkOperation',{operationId:'old'}),await tool(other,'p06.checkOperation',{operationId:'unknown'}));
});
test('同一角色会话收窄段授权后不能读或撤销上次授权的采用',async()=>{
 const {targets,a,document,sessionId,t,grant,tool,prepare}=await setup();
 await grant(t);const p=await prepare();const applied=await targets.confirm(t,p.previewId,p.previewDigest,'first',document);
 const current={...t,draftRevision:applied.draftRevision};
 await grant(current,[]);
 assert.deepEqual(await tool(current,'p06.checkOperation',{operationId:'first'}),await tool(current,'p06.checkOperation',{operationId:'absent'}));
 await assert.rejects(()=>a.prepare(document,sessionId,current,'',[],'first'),/DENIED/);
 assert.equal((await targets.read(t)).draftRevision,applied.draftRevision);
});
test('另一窗口修改同一段后，已授权旧会话即使猜到新修订也不能读取新正文或准备确认',async()=>{
 const {targets,t,document,sessionId,a,grant,tool}=await setup();
 const other='window-b';await targets.read(t,other);
 const put=async(base:DraftBinding,text:string)=>{
  const p=await targets.preview(base,{kind:'text',text},other);return targets.confirm(base,p.previewId,p.previewDigest,crypto.randomUUID(),other);
 };
 const first=await put(t,'公开草稿');const granted={...t,draftRevision:first.draftRevision};
 const row=(await targets.read(t)).editor!.paragraphs[0];await grant(granted,[row.paragraphId]);
 const next=await put(granted,'新修订私有正文');const newer={...t,draftRevision:next.draftRevision};
 for(const b of [granted,newer]){
  const denied=await tool(b,'p06.readDraft',{view:'paragraph',paragraphId:row.paragraphId});
  assert.equal(denied.status,'unavailable');assert.deepEqual(Object.keys(denied).sort(),['op','reason','status']);
  assert.ok(!JSON.stringify(denied).includes('私有'));await assert.rejects(()=>a.prepare(document,sessionId,b,'change-1',changes),/STALE_DRAFT/);
 }
 await grant(newer,[row.paragraphId]);assert.match(JSON.stringify(await tool(newer,'p06.readDraft',{view:'paragraph',paragraphId:row.paragraphId})),/新修订私有正文/);
});
test('原导演授权在其他窗口改稿后仅可查询同号结果摘要',async()=>{
 const {targets,a,t,document,sessionId,grant,tool,prepare}=await setup();
 await grant(t);const first=await prepare();
 const applied=await targets.confirm(t,first.previewId,first.previewDigest,'director-first',document);
 const later={...t,draftRevision:applied.draftRevision};
 await targets.read(later,'other');
 const p=await targets.preview(later,{kind:'text',text:'另一窗口的正文'},'other');
 const next=await targets.confirm(later,p.previewId,p.previewDigest,'other-edit','other');
 const summary=await tool(t,'p06.checkOperation',{operationId:'director-first'});
 assert.deepEqual(summary,{...t,op:'p06.checkOperation',operationId:'director-first',status:'recorded',currentRevision:next.draftRevision,outcome:'applied'});
 assert.deepEqual((await a.capabilities(document,sessionId)).map(c=>c.capabilityId),['p06.checkOperation']);
 assert.equal((await tool(t,'p06.readDraft',{view:'outline'})).status,'unavailable');
 assert.equal((await tool(t,'p06.checkOperation',{operationId:'other-edit'})).status,'unavailable');
 a.revoke(document,sessionId);
 assert.equal((await tool(t,'p06.checkOperation',{operationId:'director-first'})).status,'unavailable');
});
test('按段区分目录与正文授权，锁、手改、排除不可由建议替换',async()=>{
 const {targets,t,grant,tool,document}=await setup();const p=await targets.preview(t,{kind:'text',text:'合成手稿'},document);
 await targets.confirm(t,p.previewId,p.previewDigest,'old-edit',document);const v=await targets.read(t);
 const current={...t,draftRevision:v.draftRevision},row=v.editor!.paragraphs[0];await grant(current,[row.paragraphId],false,false);
 const o=await tool(current,'p06.readDraft',{view:'outline'});assert.ok(!JSON.stringify(o).includes('合成手稿'));
 assert.deepEqual(await tool(current,'p06.readDraft',{view:'paragraph',paragraphId:row.paragraphId}),{op:'p06.readDraft',status:'unavailable',reason:'UNAVAILABLE'});
 await grant(current,[row.paragraphId]);const diff=await tool(current,'p06.preview',{expectedRevision:current.draftRevision,changes:[{kind:'paragraphText',source:row.source,paragraphId:row.paragraphId,expectedParagraphRevision:row.paragraphRevision,text:'改写'}]});
 assert.ok('deltas' in diff);assert.equal(diff.deltas?.[0].reason,'LOCKED');assert.equal(diff.deltas?.[0].selectable,false);
});

test('原导演能力表、受限工具与本地对话只使用本次获准段，撤权即时失效',async()=>{
 const {db,targets,a,t,document}=await setup();
 const ext='abcdefghijklmnopabcdefghijklmnop';
 Object.assign(globalThis,{chrome:{runtime:{id:ext}}});
 const sender={id:ext,url:'chrome-extension://'+ext+'/index.html?standalone=1',documentId:document,frameId:0,tab:{id:1,windowId:1}} as chrome.runtime.MessageSender;
 const agent=createInstalledAgent(db);
 const {sessionId}=await agent.handle({op:'agent.open'},sender,a) as {sessionId:string};
 const call=(op:string,args:object)=>agent.handle({op,sessionId,...args},sender,a) as Promise<any>;
 const discovery=()=>call('agent.read',{request:{tool:'list_capabilities'}});
 const entries=(rows:{capabilityId:string}[])=>rows.filter(r=>r.capabilityId.startsWith('p06.'));
 assert.equal(entries((await discovery()).data).length,0);
 const p=await targets.preview(t,{kind:'text',text:'傍晚暖光'},document);
 const receipt=await targets.confirm(t,p.previewId,p.previewDigest,'prepare-fixture',document);
 const b={...t,draftRevision:receipt.draftRevision},row=(await targets.read(t)).editor!.paragraphs[0];
 await a.grant(document,agent.draftAuthority(sessionId,sender),b,[row.paragraphId],true,true);
 assert.equal(entries((await discovery()).data).length,4);
 const read=await call('agent.read',{request:{tool:'p06.readDraft',...b,view:'paragraph',paragraphId:row.paragraphId}});
 assert.equal(read.data.projection.paragraph.text,'傍晚暖光');
 const result=await call('agent.discuss',{userText:'请给本稿一条构图建议'});
 assert.match(result.data.draftAdvice.summary,/傍晚暖光/);assert.equal(result.data.draftAdvice.changes[0].kind,'advisory');
 const diff=await call('agent.read',{request:{tool:'p06.preview',...b,expectedRevision:b.draftRevision,changes:result.data.draftAdvice.changes}});
 assert.equal(diff.data.capability,'previewOnly');assert.equal((await targets.read(t)).draftRevision,b.draftRevision);
 a.revoke(document,sessionId);assert.equal(entries((await discovery()).data).length,0);
 const cleared=await call('agent.discuss',{userText:'请给本稿一条构图建议'});assert.ok(!JSON.stringify(cleared).includes('傍晚暖光'));assert.equal((await db.all('jobs')).length,0);
});


test('B13 显式正文只投影原稿的可采用差异，换稿、改字或撤权保留建议',async()=>{
 const {db,t,targets,document,grant,tool}=await setup();
 try{
  await grant(t);
  const requested={kind:'freeText',source:{kind:'manual'},text:'只保留窗边自然光。'} as const;
  const candidate={candidateId:'local-note',revision:1,suggestionIndex:0,
    suggestion:{target:'editor',change:requested.text,criterion:'亮面服从窗光方向'}};
  const before=await db.all('meta');
  await tool(t,'p06.propose',{changes:[requested]});
  const result=await tool(t,'p06.preview',{expectedRevision:t.draftRevision,changes:[requested]});
  assert.ok(result.status==='preview'&&'deltas' in result&&result.capability==='trustedConfirm');
  const input:SuggestionReviewInput={kind:'draft',selection:structuredClone(candidate),binding:t,requested,
    preview:{draftId:result.draftId,draftRevision:result.draftRevision,scope:result.scope,status:'preview',capability:result.capability,deltas:result.deltas!}};
  assert.deepEqual(reviewDirectorSuggestion(candidate,input).differences,[{key:'change-1',before:'',after:requested.text}]);
  assert.deepEqual(await db.all('meta'),before);
  assert.equal(reviewDirectorSuggestion(candidate,{...input,binding:{...t,draftRevision:t.draftRevision+1}}).state,'advice');
  assert.equal(reviewDirectorSuggestion(candidate,{...input,requested:{...requested,text:'另一段'}}).state,'advice');
  const local={...candidate,suggestion:{...candidate.suggestion,target:'local_edit'}};
  assert.equal(reviewDirectorSuggestion(local,{...input,selection:local}).state,'advice');
  await grant(t,[],true,false);
  const denied=await tool(t,'p06.preview',{expectedRevision:t.draftRevision,changes:[requested]});
  assert.equal(denied.status,'unavailable');
  assert.deepEqual(reviewDirectorSuggestion(candidate).differences,[]);
  const bytes=new Blob(['synthetic'],{type:'image/png'});
  await db.saveAsset({id:'base',name:'合成底图',kind:'source',mime:bytes.type,width:1,height:1,size:bytes.size,createdAt:1,
    tags:[],collection:'',favorite:false,blob:bytes,thumb:bytes});
  await db.put('creations',{id:'parent',assetId:'base',createdAt:1} as Creation);
  const scope={kind:'localEdit',creationId:'parent',baseAssetId:'base'} as const;
  const created=await targets.create(crypto.randomUUID(),'仅改善衣领阴影',scope);
  const binding={draftId:created.draftId,draftRevision:created.draftRevision,scope};
  await targets.read(binding,document);await grant(binding);
  await tool(binding,'p06.propose',{changes:[requested]});
  const localResult=await tool(binding,'p06.preview',{expectedRevision:binding.draftRevision,changes:[requested]});
  assert.ok(localResult.status==='preview'&&'deltas' in localResult&&localResult.capability==='trustedConfirm');
  const localInput:SuggestionReviewInput={kind:'draft',selection:local,binding,requested,
    preview:{draftId:localResult.draftId,draftRevision:localResult.draftRevision,scope:localResult.scope,status:'preview',capability:localResult.capability,deltas:localResult.deltas!}};
  assert.equal(reviewDirectorSuggestion(local,localInput).state,'owner-preview');
  assert.equal(reviewDirectorSuggestion(local,{...localInput,binding:{...binding,scope:{...scope,creationId:'other'}}}).state,'advice');
 }finally{await db.close();}
});
