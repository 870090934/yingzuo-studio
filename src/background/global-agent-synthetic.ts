import type {DiscussionInput, VersionRef} from '../shared/global-agent';
import type {LocalAgentSession} from './global-agent';

import {buildProfessionalSystemPrompt,type ProfessionalPromptSelection} from '../shared/global-agent-professional';

/** The transport is local. Build a fresh frame from exact references, never forward past search results. */
export async function syntheticTurn(session:LocalAgentSession,input:DiscussionInput,metadata:readonly VersionRef[]=[],knowledge:ProfessionalPromptSelection={}){
 const decision=session.discuss(input);
 if(!decision.ok)return decision;
 const frame=await session.readSyntheticAssetFrame(metadata);
 if(!frame.ok)return frame;
 if(frame.scopeRevision!==decision.scopeRevision)return {...decision,ok:false as const,code:'STALE' as const,data:undefined};
 const final=session.discuss(input);
 if(!final.ok)return final;
 if(final.scopeRevision!==decision.scopeRevision)return {...final,ok:false as const,code:'STALE' as const,data:undefined};
 return {ok:true as const,sessionId:final.sessionId,scopeRevision:final.scopeRevision,
  data:{channel:'local-synthetic' as const,system:buildProfessionalSystemPrompt(knowledge),decision:final.data,metadata:frame.data}};
}
