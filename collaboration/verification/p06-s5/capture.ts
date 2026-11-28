// This file is injected into a temporary build of the adapter module by browser.mjs.
const results=new Map<string,import('../shared/types').NativeJob>();
const images=new Map<string,Blob>();
const bridge:JobBridge={
 async upload(blob){const id=crypto.randomUUID();images.set(id,blob);return id;},
 async submit(id,kind,text,refs){
  if(results.has(id)||refs.some(r=>!images.has(r.key)))throw Error('合成交接身份无效');
  const row:import('../shared/types').NativeJob={id,kind,state:'done',stage:'本地收件',createdAt:1,inputRoles:structuredClone(refs)};
  if(kind==='reverse')row.text='S5本轮反推的银色背景';
  else{
   const canvas=new OffscreenCanvas(4,4);const ctx=canvas.getContext('2d')!;ctx.fillStyle='#767676';ctx.fillRect(0,0,4,4);
   const blob=await canvas.convertToBlob(),key=crypto.randomUUID();images.set(key,blob);row.outputs=[{key,mime:blob.type,size:blob.size}];
  }
  results.set(id,row);return row;
 },
 async query(id){const r=results.get(id);if(!r)throw Error('未知原号');return r;},
 async cancel(id){const r=results.get(id);if(!r)throw Error('未知原号');return {...r,state:'cancelled'};},
 async download(out){return images.get(out.key)!;}
};
export const executionAdapter:ExecutionAdapter={bridge,domain:'workbench-offline',revision:1,model:stage=>'synthetic-'+stage,
 allow:()=>true,history:job=>job.execution?.domain==='workbench-offline'?{fields:historyFields,images:()=>true,ordinal:true,role:true,count:true,coverage:true,evidenceRef:true}:undefined};
