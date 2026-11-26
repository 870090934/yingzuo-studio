import type {AgentSession,DiscussionPlan} from '../../shared/global-agent';
import type {AgentConversationPort,PlanView,Scope} from './view';
import {conversationPort,type DiscussionReader} from './conversationPort';

// Sample plans enter only through isolated verification.
export type SyntheticPlan = Scope & {ref:DiscussionPlan; presentation:PlanView};
export function createCreativeAgentPort(agent:AgentSession,synthetic?:SyntheticPlan,discuss:DiscussionReader=input=>agent.discuss(input),
  transactionPlan?:DiscussionPlan,taskPlan?:DiscussionPlan):AgentConversationPort{
  return conversationPort(request=>agent.read(request),discuss,{
    transactionPlan,taskPlan,consultationText:'已识别为咨询。当前使用本地合成会话。',
    readPresentation(observed,plan){
      if(synthetic&&synthetic.sessionId===observed.sessionId&&synthetic.scopeRevision===observed.scopeRevision
        &&synthetic.ref.id===plan?.id&&synthetic.ref.revision===plan.revision)return synthetic.presentation;
    },
  });
}
