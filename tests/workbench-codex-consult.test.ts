import assert from 'node:assert/strict';
import test from 'node:test';
import {createCodexConsult} from '../src/background/codex-consult';

const envelope={portraitStudio:1,op:'agent.codexConsult'};
test('workbench consultation sends only the explicit question, once, and returns only the answer',async()=>{
  const calls:unknown[][]=[];
  const consult=createCodexConsult({async request<T>(...args:unknown[]){
    calls.push(args);
    return {text:'示例答复',unused:'not displayed'} as T;
  }});
  for(const message of [
    {...envelope,text:'   '},{...envelope,text:'x'.repeat(4001)},
    {...envelope,text:'问题',images:[]},{...envelope,text:'问题',draft:{}}
  ])await assert.rejects(consult(message));
  assert.equal(calls.length,0);
  assert.deepEqual(await consult({...envelope,text:'  棚拍如何表达柔和？  '}),{text:'示例答复'});
  assert.deepEqual(calls,[['codex.consult',{text:'棚拍如何表达柔和？'},150000]]);
});

test('a concurrent click cannot submit again while the first call is pending',async()=>{
  let release!:()=>void;
  const stopped=new Promise<void>(done=>{release=done;});
  let count=0;
  const consult=createCodexConsult({async request<T>(){
    count++;
    await stopped;
    return {text:'回答'} as T;
  }});
  const first=consult({...envelope,text:'第一个问题'});
  await assert.rejects(consult({...envelope,text:'第二个问题'}),/正在等待/);
  release();
  assert.deepEqual(await first,{text:'回答'});
  assert.equal(count,1);
});

test('failed or empty consultation is surfaced without a retry or stale answer',async()=>{
  let count=0;
  const consult=createCodexConsult({async request<T>(){
    if(++count===1)throw Error('本机连接已断开');
    return {text:'  '} as T;
  }});
  await assert.rejects(consult({...envelope,text:'问题'}),/已断开/);
  assert.equal(count,1);
  await assert.rejects(consult({...envelope,text:'用户再次提问'}),/未返回/);
  assert.equal(count,2);
});

test('explicit workbench question honors its host binding; disabled or revised roles never display a late answer',async()=>{
 const binding={roleKey:'test@1' as string|null,revision:3,model:'gpt-6.2-sol' as const};
 const calls:unknown[]=[];
 let change=false;
 const consult=createCodexConsult({async request<T>(...args:unknown[]){
  calls.push(args);if(change)binding.revision++;return {text:'回答'} as T;
 }},async()=>({...binding}));
 assert.deepEqual(await consult({...envelope,text:'问题'}),{text:'回答'});
 assert.deepEqual(calls,[['director.ask',{model:'gpt-6.2-sol',text:'问题'},150000]]);
 change=true;await assert.rejects(consult({...envelope,text:'另一问'}),/丢弃/);
 binding.roleKey=null;await assert.rejects(consult({...envelope,text:'停用'}),/停用/);
 assert.equal(calls.length,2);
});
