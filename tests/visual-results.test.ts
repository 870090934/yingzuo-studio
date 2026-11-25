
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVisualResult,applyReverseResult} from '../src/shared/visual-analysis';
import {DraftStore,recoverVisualResults} from '../src/background/draft';
import {Store} from '../src/background/store';
import type {Job} from '../src/shared/types';
const data={imageType:{label:'双人情境肖像摄影',reason:'侧脸构成对角线'},breakdown:[{key:'composition_space',label:'构图与画幅',value:'左高右低'}],prompt:'复古室内双人肖像。'};
test('custom reverse accepts both structured formats including copied rich text',()=>{
 const raw=JSON.stringify(data,null,2).split('\n').map(line=>line.replace(/^  /,'&#x20; ')).join(String.fromCharCode(92,10));
 const parsed=parseVisualResult(raw)!;assert.equal(parsed.prompt,data.prompt);assert.equal(parsed.analysis.sections.length,2);
 assert.equal(parsed.analysis.sections[0].value,'双人情境肖像摄影\n侧脸构成对角线');
 const job={snapshot:{}} as Job;applyReverseResult(job,raw);assert.deepEqual(job.analysis,parsed.analysis);
 applyReverseResult(job,'普通文字');assert.equal(job.reversePrompt,'普通文字');
 assert.equal(parseVisualResult(JSON.stringify({prompt:'文字',other:'普通自定义字段'})),undefined);
});
test('old job and unedited draft recover without overwriting a separate edit',async t=>{
 const db=new Store('structure-history-'+crypto.randomUUID());t.after(()=>db.close());
 const original=JSON.stringify(data);
 const record={id:'old',snapshot:{sourceId:'sample'},reversePrompt:original} as Job;
 let saved={draft:{sourceId:'sample',prompt:original}};const drafts=new DraftStore({get:async()=>saved,set:async value=>Object.assign(saved,value)});
 await db.put('jobs',record);await recoverVisualResults(db,drafts,saved.draft);
 assert.equal((await db.get('jobs','old'))?.analysis?.sections.length,2);assert.equal(saved.draft.prompt,data.prompt);
 saved.draft.prompt='手写修改';await db.put('jobs',record);await recoverVisualResults(db,drafts,saved.draft);assert.equal(saved.draft.prompt,'手写修改');
});
