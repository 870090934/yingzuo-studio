import type {AgentSession, AssetSummary, DiscussionInput, VersionRef} from '../shared/global-agent';

/** The transport is local. Build a fresh frame from exact references, never forward past search results. */
export async function syntheticTurn(session:AgentSession,input:DiscussionInput,metadata:readonly VersionRef[]=[]){
 const decision=session.discuss(input);
 if(!decision.ok)return decision;
 const assets:AssetSummary[]=[];
 for(const assetRef of metadata){
  const result=await session.read({tool:'read_asset',assetRef,purpose:'synthetic-export'});
  if(!result.ok)return result;
  if(result.scopeRevision!==decision.scopeRevision)return {...decision,ok:false as const,code:'STALE' as const,data:undefined};
  assets.push(result.data);
 }
 const final=session.discuss(input);
 if(!final.ok)return final;
 if(final.scopeRevision!==decision.scopeRevision)return {...final,ok:false as const,code:'STALE' as const,data:undefined};
 return {ok:true as const,sessionId:final.sessionId,scopeRevision:final.scopeRevision,
  data:{channel:'local-synthetic' as const,decision:final.data,metadata:assets}};
}
