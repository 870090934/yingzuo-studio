import type {AgentSession,AssetSummary,Discussion,DiscussionInput,DiscussionPlan,ReadResult} from '../../shared/global-agent';
import type {AgentConversationPort,AssetView,CreativeAgentReply,PlanView,Scope} from './view';

const assetKinds:Record<AssetSummary['kind'],string>={portrait:'人物卡',source:'参考资产',result:'作品'};
function assetView(asset:AssetSummary):AssetView{
  return {key:asset.id+'@'+asset.revision,name:asset.name,type:assetKinds[asset.kind],
    revision:asset.revision,detail:asset.id};
}
function map<T,U>(value:ReadResult<T>,convert:(data:T)=>U):ReadResult<U>{
  return value.ok?{...value,data:convert(value.data)}:value;
}

// Only the offline fixture supplies this proposal presentation. Match the host's
// plan reference and scope before showing any sample rows.
export type SyntheticPlan = Scope & {ref:DiscussionPlan; presentation:PlanView};
type Discuss = (input:DiscussionInput)=>ReadResult<Discussion>|Promise<ReadResult<Discussion>>;
export function createCreativeAgentPort(agent:AgentSession,synthetic?:SyntheticPlan,discuss:Discuss=input=>agent.discuss(input),
  transactionPlan?:DiscussionPlan,taskPlan?:DiscussionPlan):AgentConversationPort{
  return {
    async readCapabilities(){
      return map(await agent.read({tool:'list_capabilities'}),items=>items.map(item=>({
        id:item.capabilityId,name:item.description,availability:item.availability==='available'?'有读取映射':'缺少映射',
      })));
    },
    async searchAssets(target,query,page){
      if(target==='cards')return map(await agent.read({tool:'search_cards',query,page}),result=>({...result,
        items:result.items.map(card=>({key:card.id+'@'+card.revision,name:card.name,type:'人物卡',revision:card.revision,
          detail:card.id+(card.activeVersionId?' · 当前版本 '+card.activeVersionId:'')}))}));
      return map(await agent.read({tool:'search_assets',query,page}),result=>({...result,items:result.items.map(assetView)}));
    },
    async discuss(text){
      const observed=await discuss({userText:text});
      return map(observed,(result):CreativeAgentReply=>{
        const plan=result.plan;
        const reference=plan?plan.id+' · 修订 '+plan.revision:'';
        const preview=synthetic&&synthetic.sessionId===observed.sessionId&&synthetic.scopeRevision===observed.scopeRevision
          &&synthetic.ref.id===plan?.id&&synthetic.ref.revision===plan.revision?synthetic.presentation:undefined;
        switch(result.intent){
          case 'needs_auth':
            return {state:'needs-authorization',text:'这项生成请求需要任务授权。数量、参考、费用和返工上限须由宿主核对。尚未提交作业。'
              +(reference?' 关联 '+reference+'。':'')
              +(taskPlan&&taskPlan.id===plan?.id&&taskPlan.revision===plan.revision?' 可查看本地任务授权范围。':''),
              plan:preview,planRef:plan};
          case 'apply_request':
            return {state:'configuration',text:'已识别配置请求。'+(reference?' 关联 '+reference+'。':'')
              +(preview?' 可展开合成差异。':transactionPlan&&transactionPlan.id===plan?.id&&transactionPlan.revision===plan.revision
                ?' 请预检并一次确认所选差异。':' 宿主已返回方案引用，整套差异待映射（BLOCKED_MAPPING）。'),
              plan:preview,planRef:plan};
          case 'clarify_plan':
            return {state:'discussion',text:'本轮还没有可确定的方案，请先明确要配置的方案。'};
          case 'advice':
            return {state:'discussion',text:'已识别为咨询。当前使用本地合成会话。'};
        }
      });
    },
  };
}
