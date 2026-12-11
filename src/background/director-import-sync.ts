import type {NativeClient} from './native';
import {applyDirectorImportTicket} from './director-config';
import type {DirectorImportTicket} from '../shared/director-import';
import type {Store} from './store';

const profileKey='director:import-profile';
export function createDirectorImportSync(db:Store,native:Pick<NativeClient,'request'>,notify:()=>Promise<void>){
 let inFlight:Promise<void>|undefined,lastAttempt=-Infinity;
 let profile:Promise<string>|undefined;
 function readProfile(){
  return profile??=db.mutate('meta',profileKey,current=>current??{id:profileKey,value:crypto.randomUUID()})
   .then(row=>String(row.value)).catch(error=>{profile=undefined;throw error;});
 }
 async function pull(){
  const profile=await readProfile();
  const ticket=await native.request<DirectorImportTicket|null>('director.config.next',{profile},5000);
  if(!ticket)return;
  const result=await applyDirectorImportTicket(db,ticket);
  if(result.state==='applied')await notify().catch(()=>{});
  await native.request('director.config.ack',{profile,ticket:ticket.id,result},5000);
 }
 return (force=false)=>{
  if(inFlight)return inFlight;
  if(!force&&Date.now()-lastAttempt<10000)return Promise.resolve();
  lastAttempt=Date.now();
  inFlight=pull().finally(()=>{inFlight=undefined;});
  return inFlight;
 };
}
