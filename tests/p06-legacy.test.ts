import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Store} from '../src/background/store';
import {DraftStore} from '../src/background/draft';
import {LookDraft,lookDraftId} from '../src/background/look-draft';
import {LegacyDraftCopy,legacyCopyKey} from '../src/background/legacy-draft-copy';
import {snapshotReferences} from '../src/shared/domain';
import type {Snapshot,WorkbenchDraft} from '../src/shared/types';
const path='../collaboration/experience/packages/p06-draft/';
const gold=JSON.parse(readFileSync(new URL(path+'host/legacy-examples.json',import.meta.url),'utf8'));
const cases=JSON.parse(readFileSync(new URL(path+'合成旧档金样.json',import.meta.url),'utf8'));
function fixture(initial?:WorkbenchDraft){
 const db=new Store('test-p06-'+crypto.randomUUID());
 const data:Record<string,any>=initial===undefined?{}:{draft:structuredClone(initial)};
 let writes=0;
 const workbench=new LookDraft(db,{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).filter(k=>Object.hasOwn(data,k)).map(k=>[k,structuredClone(data[k])])),
  set:async patch=>{writes++;Object.assign(data,structuredClone(patch));}});
 const service=new LegacyDraftCopy(db,workbench,async()=>structuredClone(data.draft));
 return {db,data,workbench,service,writes:()=>writes};
}
for(const row of gold)test('原样副本与旧键独立 · '+row.id,async t=>{
 const bytes=Buffer.from(row.preservedUtf8,'base64');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
 const raw=JSON.parse(bytes.toString('utf8'));assert.deepEqual(raw,row.expectedRoundTrip);
 const {db,data,service,writes}=fixture(raw);t.after(()=>db.close());
 const before=await service.inspect();
 assert.equal(before.original.source,'unknown');assert.equal(before.original.hasPrompt,Object.hasOwn(raw,'prompt'));
 assert.equal(await db.get('meta',legacyCopyKey),undefined);
 await service.save(before.digest,0,undefined);
 const saved=(await db.get('meta',legacyCopyKey))!.value as any;
 assert.deepEqual(saved.base.draft,raw);assert.deepEqual(saved.draft,raw);
 assert.deepEqual(data.draft,raw);assert.equal(writes(),0);
});
test('同图不同旧稿和中断的首次写入分别保全',async t=>{
 const {db,service,data}=fixture(cases[0].old);t.after(()=>db.close());
 const initial=await service.inspect(),write=db.write.bind(db);
 db.write=async()=>{throw null;};
 await assert.rejects(service.save(initial.digest,0,'中断后的输入'),/保存事务已中断/);
 assert.equal(await db.get('meta',legacyCopyKey),undefined);
 db.write=ops=>write([...ops,{table:'meta',id:'fault',update(){throw Error('合成写入中断');}}]);
 await assert.rejects(service.save(initial.digest,0,'新副本'),/合成写入中断/);
 assert.equal(await db.get('meta',legacyCopyKey),undefined);assert.deepEqual(data.draft,cases[0].old);db.write=write;
 await service.save(initial.digest,0,'新副本');
 data.draft=structuredClone(cases[3].old);
 const fork=await service.inspect();assert.equal(fork.diverged,true);assert.equal(fork.copy?.text,'新副本');
 assert.equal(fork.base?.text,cases[0].old.prompt);assert.equal(fork.original.text,cases[3].old.prompt);
 await assert.rejects(service.save(fork.digest,1,'覆盖'),/分叉/);
 assert.equal((await service.inspect()).revision,1);
});
test('已有 Look 账本优先且在写副本的同一事务重验',async t=>{
 const {db,service,workbench,data}=fixture(cases[1].old);t.after(()=>db.close());
 await workbench.start();data.draft=cases[3].old;
 const orig=await service.inspect();assert.equal(orig.authority,'ledger');assert.equal(orig.original.explicitlyCleared,true);
 const write=db.write.bind(db);
 db.write=async ops=>{await db.mutate('meta',lookDraftId,r=>({...r!,value:{...(r!.value as any),draft:{prompt:'并发更新'}}}));await write(ops);};
 await assert.rejects(service.save(orig.digest,0,'副本'),/已切换/);
 assert.equal(await db.get('meta',legacyCopyKey),undefined);assert.equal(data.draft.prompt,cases[3].old.prompt);
});
test('不存在的原件、有空稿、无效输入及过长正文',async t=>{
 const {db,service,data,workbench}=fixture();t.after(()=>db.close());
 const missing=await service.inspect();assert.equal(missing.original.present,false);
 await assert.rejects(service.save(missing.digest,0,''));data.draft={};
 const empty=await service.inspect();assert.equal(empty.original.present,true);assert.notEqual(empty.digest,missing.digest);
 data.draft={inputs:[]};const bad=await service.inspect();assert.equal(bad.canCopy,false);await assert.rejects(service.save(bad.digest,0,''));
 data.draft={prompt:'A'.repeat(48001)};const drafts=new DraftStore(workbench);
 await assert.rejects(drafts.save(data.draft),/48,000/);assert.equal(data.draft.prompt.length,48001);
 assert.equal(await db.get('meta',legacyCopyKey),undefined);
});
test('通常保存保留旧输入形状，未知原件拒绝丢字段，缺 inputs 历史按旧 mode 冻结',async t=>{
 const {db,data,workbench,writes}=fixture(cases[0].old);t.after(()=>db.close());const drafts=new DraftStore(workbench);
 await assert.rejects(drafts.save({...data.draft,prompt:'覆盖'},data.draft),/保留原件/);
 assert.equal(writes(),0);assert.deepEqual(data.draft,cases[0].old);
 data.draft={...cases[1].old,inputs:{recipe:true,includePanelPrompt:false,extraSourceIds:[]}};
 await drafts.save({...data.draft,prompt:'明确手改'},data.draft);
 assert.deepEqual(data.draft.inputs,{recipe:true,includePanelPrompt:false,extraSourceIds:[]});
 const beforeInvalid=structuredClone(data.draft);await assert.rejects(drafts.save({...data.draft,prompt:0} as never),/保留原件/);
 assert.deepEqual(data.draft,beforeInvalid);
 const frozen=structuredClone(cases[2].old) as Snapshot;
 assert.deepEqual(snapshotReferences(frozen),[]);assert.deepEqual(snapshotReferences({...frozen,mode:'reference'}),[frozen.sourceId]);
 assert.equal(Object.hasOwn(frozen,'inputs'),false);
});

test('从已保存的空配置和空参考列表采用新条目，同时保留原稿内容和跨窗口校验',async t=>{
 const original={prompt:'原手写正文',inputs:{source:false,recipe:true,identity:false,decompose:false,white:false,
  parameters:[],extraSourceIds:[],otherReferences:[]}};
 const {db,workbench}=fixture(original);
 t.after(()=>db.close());
 const blob=new Blob(['image'],{type:'image/png'});
 await db.saveAsset({id:'sample',name:'测试样片',kind:'source',blob,thumb:blob,mime:blob.type,width:1,height:1,
  size:blob.size,createdAt:1,favorite:false,tags:[],collection:''});
 await workbench.start();
 const store=new DraftStore(workbench);
 const body={id:'female_body',name:'女性身材参数库',text:'已明确选用的身材参数'};
 const next={...original,inputs:{...original.inputs,parameters:[body],extraSourceIds:['sample'],
  otherReferences:[{name:'服装',assetIds:[],enabled:true}]}};
 const applied=await store.save(next,original);
 assert.equal(applied.saved,true);
 assert.deepEqual((await workbench.current())?.draft,next);
 const stale=await store.save({...original,prompt:'另一窗口的旧修改'},original);
 assert.equal(stale.saved,false);
 assert.deepEqual((await workbench.current())?.draft,next);
 const last=await store.save({...next,inputs:{...next.inputs,parameters:[]}},next);
 assert.equal(last.saved,true);
 assert.equal((await workbench.current())?.draft.inputs?.parameters,undefined);
});
