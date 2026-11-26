import type {NativeClient} from './native';
import type {NativeImage,NativeJob} from '../shared/types';
import type {EvolinkOptions} from '../shared/evolink';
/** Reuses native content-addressed transfers, never exports CLI login credentials. */
export class EvolinkBridge {
 constructor(private native:NativeClient){}
 get prepareUpload(){return this.native.prepareUpload;}
 upload(blob:Blob){return this.native.upload(blob);}
 download(output:{key:string;mime:string;size:number}){return this.native.download(output);}
 submit(id:string,kind:'reverse'|'generate',prompt:string,images:NativeImage[],ratio:string,options?:EvolinkOptions):Promise<NativeJob>{
  return this.native.request('evolink.submit',{jobId:id,kind,prompt,images,ratio,options});
 }
 query(id:string,recover=false):Promise<NativeJob>{return this.native.request('evolink.query',{jobId:id,recover});}
 cancel(id:string):Promise<NativeJob>{return this.native.request('evolink.cancel',{jobId:id});}
}
