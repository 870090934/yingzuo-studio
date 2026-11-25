import type {JobRunner, RunnerResult} from './codex.ts';
import type {LocalStore} from './storage.ts';
import {validateRequest} from './protocol.ts';
import {PublicError, publicError, UncertainResultError} from './types.ts';
import type {JobInput, NativeJob, StoredJob, CapabilityChecks} from './types.ts';
const finalStates=new Set(['done','failed','cancelled','interrupted']);
export class JobManager {
  private store:LocalStore;
  private runner:JobRunner;
  private records=new Map<string,StoredJob>();
  private running=new Map<string,{controller:AbortController;promise?:Promise<void>}>();
  private serial:Promise<unknown>=Promise.resolve();
  private closed=false;
  private scheduled=false;
  checks:CapabilityChecks={};
  onJob:(job:NativeJob)=>void=()=>{};
  onFatal:()=>void=()=>{};
  constructor(store:LocalStore,runner:JobRunner){this.store=store;this.runner=runner;}
  private transaction<T>(action:()=>Promise<T>):Promise<T>{const result=this.serial.then(action,action);this.serial=result.catch(()=>{});return result;}
  private announce(job:NativeJob):void{try{this.onJob(structuredClone(job));}catch{/* Disconnect must not corrupt persisted state. */}}
  private async persistJob(record:StoredJob,next:NativeJob):Promise<void>{await this.store.saveJob({...record,job:next});record.job=next;}
  private schedule():void{if(this.closed||this.scheduled)return;this.scheduled=true;queueMicrotask(()=>{this.scheduled=false;void this.pump().catch(()=>{});});}
  async initialize():Promise<void>{
    await this.store.init();this.checks=await this.store.loadChecks();
    for(const record of await this.store.loadJobs()){
      try{validateRequest({id:'recovery',op:'submit',...record.input});if(!['queued','running',...finalStates].includes(record.job.state))continue;}catch{continue;}
      if(record.job.state==='running'){record.job.state='interrupted';record.job.stage='中断待核对';record.job.error='上次连接在任务运行时结束；不会自动重新调用模型。';record.job.finishedAt=Date.now();await this.store.saveJob(record);}
      this.records.set(record.job.id.toLowerCase(),record);
    }
    this.schedule();
  }
  async submit(input:JobInput):Promise<NativeJob>{
    const job=await this.transaction(async()=>{
      if(this.closed)throw new PublicError('连接正在关闭，请重新连接后提交。');
      const copy=structuredClone(input);copy.jobId=copy.jobId.toLowerCase();
      validateRequest({id:'submit',op:'submit',...copy});
      const existing=this.records.get(copy.jobId);
      if(existing){if(JSON.stringify(existing.input)!==JSON.stringify(copy))throw new PublicError('此任务 ID 已用于不同内容；请新建任务后重试。');return structuredClone(existing.job);}
      for(const image of copy.images)await this.store.inspect(image.key);
      const created:NativeJob={id:copy.jobId,kind:copy.kind,state:'queued',stage:'排队',createdAt:Date.now(),inputRoles:structuredClone(copy.images)};
      const record:StoredJob={protocol:1,job:created,input:copy};await this.store.saveJob(record);this.records.set(created.id,record);this.announce(created);return structuredClone(created);
    });this.schedule();return job;
  }
  query(id:string):NativeJob{const record=this.records.get(id.toLowerCase());if(!record)throw new PublicError('没有找到这个任务。');return structuredClone(record.job);}
  async cancel(id:string):Promise<NativeJob>{return this.transaction(async()=>{
    const record=this.records.get(id.toLowerCase());if(!record)throw new PublicError('没有找到这个任务。');
    if(finalStates.has(record.job.state))return structuredClone(record.job);
    const next={...record.job,state:'cancelled' as const,stage:'已取消',finishedAt:Date.now()};delete next.error;await this.persistJob(record,next);this.announce(record.job);this.running.get(record.job.id)?.controller.abort();this.schedule();return structuredClone(record.job);
  });}
  private async pump():Promise<void>{await this.transaction(async()=>{
    if(this.closed)return;
    for(const kind of ['generate','reverse'] as const){
      const queued=[...this.records.values()].filter(r=>r.job.kind===kind&&r.job.state==='queued').sort((a,b)=>a.job.createdAt-b.job.createdAt);
      for(const record of queued){await this.persistJob(record,{...record.job,state:'running',stage:'连接 Codex'});const controller=new AbortController();const activeRecord:{controller:AbortController;promise?:Promise<void>}={controller};this.running.set(record.job.id,activeRecord);this.announce(record.job);queueMicrotask(()=>{activeRecord.promise=this.execute(record,controller).catch(()=>{controller.abort();this.onFatal();});});}
    }
  });}
  private async execute(record:StoredJob,controller:AbortController):Promise<void>{
    let result:RunnerResult|undefined;let failure:unknown;
    try{result=await this.runner.run(structuredClone(record.job),structuredClone(record.input),controller.signal,stage=>this.transaction(async()=>{if(record.job.state!=='running')throw new PublicError('任务已经停止。');await this.persistJob(record,{...record.job,stage});this.announce(record.job);}));if(record.job.kind==='generate'&&!result.outputs?.length)throw new PublicError('Codex 没有返回真实图片，未将文字回复计为成功。');if(record.job.kind==='reverse'&&!result.text?.trim())throw new PublicError('Codex 没有返回可用的反推文字。');}catch(error){failure=error;}
    try {await this.transaction(async()=>{
      if(record.job.state!=='running')return;
      const next={...record.job,finishedAt:Date.now()};
      if(failure){next.state=failure instanceof UncertainResultError?'interrupted':'failed';next.stage=next.state==='interrupted'?'中断待核对':'失败';next.error=publicError(failure);}
      else{next.state='done';next.stage='已完成';next.text=result?.text?.slice(0,65536);next.outputs=result?.outputs;}
      await this.persistJob(record,next);
      const check={at:Date.now(),status:failure?'failed' as const:'passed' as const,...(failure?{error:record.job.error}:{})};
      if(record.job.kind==='reverse')this.checks.reverse=check;else{this.checks.generate=check;if(record.input.images.length>0)this.checks.reference=check;}
      await this.store.saveChecks(this.checks);this.announce(record.job);
    });}finally{this.running.delete(record.job.id);this.schedule();}
  }
  counts():Record<string,number>{const counts:Record<string,number>={total:this.records.size};for(const record of this.records.values())counts[record.job.state]=(counts[record.job.state]||0)+1;return counts;}
  async shutdown():Promise<void>{
    if(this.closed)return;this.closed=true;
    await this.transaction(async()=>{for(const [id,active] of this.running){const record=this.records.get(id)!;try{if(record.job.state==='running')await this.persistJob(record,{...record.job,state:'interrupted',stage:'中断待核对',finishedAt:Date.now(),error:'浏览器连接已关闭；不会自动重发已开始的任务。'});}finally{active.controller.abort();}}});
    const work=[...this.running.values()].flatMap(x=>x.promise?[x.promise]:[]);await Promise.race([Promise.allSettled(work),new Promise(resolve=>{const timer=setTimeout(resolve,7000);timer.unref();})]);
  }
}
