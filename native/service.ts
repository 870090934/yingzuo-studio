import {codexStatus} from './app-server.ts';
import {matchesDirectorSchema} from '../src/shared/director-schema.ts';
import {directorProfessionalContract} from '../src/shared/global-agent-professional/professional-contract.ts';
import {consultText} from './consult.ts';
import type {JobManager} from './jobs.ts';
import type {LocalStore} from './storage.ts';
import {PROTOCOL_VERSION, VERSION, MAX_IMAGES} from './types.ts';
import type {NativeRequest, NativeStatus} from './types.ts';
import type {EvolinkService,EvolinkCli} from './evolink.ts';
import {PublicError} from './types.ts';
export class NativeService {
  private store:LocalStore;private jobs:JobManager;private preferred?:string;
  private cachedStatus?:{at:number;value:Awaited<ReturnType<typeof codexStatus>>};
  constructor(store:LocalStore,jobs:JobManager,preferred?:string,private evolink?:EvolinkService,private evoCli?:EvolinkCli){this.store=store;this.jobs=jobs;this.preferred=preferred;}
  async status():Promise<NativeStatus>{if(!this.cachedStatus||Date.now()-this.cachedStatus.at>15000)this.cachedStatus={at:Date.now(),value:await codexStatus(this.preferred)};return {protocol:PROTOCOL_VERSION,version:VERSION,...this.cachedStatus.value,checks:structuredClone(this.jobs.checks)};}
  private consultation?:AbortController;
  stopConsultation(){this.consultation?.abort();}
  async handle(request:NativeRequest):Promise<unknown>{
    switch(request.op){
      case 'director.probe':case 'director.ask':case 'director.advice':case 'codex.consult':{
        if(this.consultation)throw new PublicError('已有文字咨询在处理，请等答复后再发。');
        this.consultation=new AbortController();
        try{
          const result=await consultText(request.op==='director.probe'?null:request.text,this.preferred,
            AbortSignal.any([this.consultation.signal,AbortSignal.timeout(110_000)]),undefined,
            request.op==='codex.consult'?undefined:request.model,request.op==='director.advice'?request.workflow:undefined);
          if(request.op==='director.advice'){
            let advice:unknown;
            try{advice=JSON.parse(result.text);}catch{/* Rejected below; never retry as free text. */}
            return {advice:advice&&matchesDirectorSchema(advice,directorProfessionalContract.roleOutputSchema)?advice:null};
          }
          return request.op==='director.probe'?{model:request.model,isolatedText:true}:result;
        }
        finally{this.consultation=undefined;}
      }
      case 'evolink.status':if(!this.evoCli)throw new PublicError('EvoLink 尚未配置');return this.evoCli.status();
      case 'evolink.submit':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.submit({jobId:request.jobId,kind:request.kind,prompt:request.prompt,images:request.images,ratio:request.ratio,options:request.options});
      case 'evolink.query':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.query(request.jobId,request.recover);
      case 'evolink.cancel':if(!this.evolink)throw new PublicError('请更新本机连接器');return this.evolink.cancel(request.jobId);
      case 'status':return this.status();
      case 'diagnostics':return {...await this.status(),jobs:this.jobs.counts(),limits:{imageBytes:20*1024*1024,chunkBytes:192*1024,maxImages:MAX_IMAGES,generateMaxImages:MAX_IMAGES,generateConcurrency:'unlimited',reverseConcurrency:'unlimited'},transport:'chrome-native-messaging',adapter:'codex-app-server',credentials:'由 Codex 管理；连接器不读取认证文件',logs:'仅任务状态与已验证能力；不保存原始事件、环境变量或凭证'};
      case 'upload':return this.store.upload(request);
      case 'download':return this.store.download(request.key,request.offset,request.length);
      case 'submit':return this.jobs.submit({jobId:request.jobId,kind:request.kind,prompt:request.prompt,images:request.images,ratio:request.ratio});
      case 'query':return this.jobs.query(request.jobId);
      case 'cancel':return this.jobs.cancel(request.jobId);
    }
  }
}
