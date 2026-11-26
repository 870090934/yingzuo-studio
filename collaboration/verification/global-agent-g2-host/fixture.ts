import {Store} from '../../../src/background/store';
import {lookDraftId,type Ledger} from '../../../src/background/look-draft';
import {createAgentTransactions} from '../../../src/background/global-agent-g2';
import {blank,initialConfig} from '../../../src/shared/configurator';
import {DEFAULT_PREFS} from '../../../src/shared/defaults';
import {photographyLibraries} from '../../../src/shared/parameter-catalog';
import type {AgentAuthority,AgentPlan,PlanApproval} from '../../../src/shared/global-agent-g2';

/** Call ONLY from the isolated harness. This creates a new, uniquely named synthetic database. */
export async function createG2Fixture(){
 const store=new Store('global-agent-g2-fixture-'+crypto.randomUUID());
 const auth:AgentAuthority={workspaceId:'synthetic',sessionId:'session',scopeRevision:1,expiresAt:5000,
  creationKey:'isolated-draft',owners:['camera_variation','lighting'],plan:{id:'two-owners',revision:1}};
 const plan:AgentPlan={...auth.plan,edits:[
  {id:'frame',owner:'camera_variation',field:'aspect_ratio',optionId:'R02'},
  {id:'contrast',owner:'lighting',field:'CR',optionId:'CR03'}
 ]};
 const prefs=structuredClone(DEFAULT_PREFS);prefs.quick.ratio='1:1';
 const ledger:Ledger={schema:2,creationKey:auth.creationKey,epoch:'original',revision:3,colorRevision:'original',
  draft:{prompt:'保留我的原文',inputs:prefs.quick.inputs},prefs,journal:[],keys:{},results:[],pending:[]};
 const config=(id:string)=>({...initialConfig(photographyLibraries[id]),choice:blank(),preset:''});
 await store.write([{table:'meta',value:{id:lookDraftId,value:ledger}},...auth.owners.map(id=>({table:'meta' as const,
  value:{id:'parameter-library:'+id,value:{id,version:2,config:config(id)}}}))]);
 const db=await store.open();
 let approval:PlanApproval|undefined;
 const host=()=>createAgentTransactions(db,()=>auth,()=>approval,()=>100);
 return {store,db,auth,plan,host,approve:(value:PlanApproval|undefined)=>{approval=value;}};
}
