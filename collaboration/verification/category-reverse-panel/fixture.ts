import {DEFAULT_PREFS,DEFAULT_TEMPLATES} from '../../../src/shared/defaults';
import {makeSnapshot} from '../../../src/shared/domain';
import type {AppState,AssetMeta,Job} from '../../../src/shared/types';

const time=Date.UTC(2026,10,27);
const body='合成资料的已存正文\n  原样保留第二行';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X9BcAAAAASUVORK5CYII=';
const prefs=structuredClone(DEFAULT_PREFS);
function asset(id:string,name:string,kind:AssetMeta['kind']='source'):AssetMeta{
  return {id,name,kind,mime:'image/png',width:1,height:1,size:68,createdAt:time,favorite:false,tags:[],collection:''};
}
function reverseJob(id:string,sourceId:string,reversePrompt:string,status:Job['status']='done'):Job{
  return {id,groupId:id,kind:'reverse',status,stage:'合成历史',createdAt:time,updatedAt:time,index:0,resultIds:[],reversePrompt,
    snapshot:makeSnapshot({kind:'reverse',sourceId},[],DEFAULT_TEMPLATES,prefs,[])};
}
const snapshot=makeSnapshot({kind:'generate',mode:'prompt',prompt:'合成记录'},[],DEFAULT_TEMPLATES,prefs,[]);
const state:AppState={
  assets:[asset('source','合成主样片'),asset('library','合成库图'),{...asset('work','合成成片','result'),creationId:'creation'}],
  cards:[],templates:DEFAULT_TEMPLATES,jobs:[reverseJob('same','source',body),reverseJob('other','library','另一来源的合成正文'),
    reverseJob('failed','source','失败记录不可见','failed')],
  creations:[{id:'creation',assetId:'work',jobId:'existing-output',createdAt:time,snapshot,prompt:'合成记录',actualReferenceIds:[]}],
  prefs,connection:{connected:false},draft:{sourceId:'source',prompt:'工作台原正文'}
};
const calls:string[]=[];
const visible=window as unknown as {chrome?:unknown;categoryFixture:{calls:string[];state:AppState}};
visible.chrome={runtime:{
  id:'category-reverse-browser-fixture',
  getManifest:()=>({version:'0.1.67.4'}),
  onMessage:{addListener(){},removeListener(){}},
  async sendMessage(message:{op:string;id?:string;request?:{op:string}}){
    calls.push(message.request?message.op+':'+message.request.op:message.op);
    if(message.op==='state')return {ok:true,data:structuredClone(state)};
    if(message.op==='status')return {ok:true,data:state.connection};
    if(message.op==='asset.get'&&state.assets.some(item=>item.id===message.id))return {ok:true,data:{url:png}};
    return {ok:false,error:'合成浏览器夹具未授权该操作'};
  }
}};
visible.categoryFixture={calls,state};
