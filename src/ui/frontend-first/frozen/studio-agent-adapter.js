// This projection serves the isolated UI. The installed host must independently grant every read and write.
const operations=Object.freeze([
  {id:'scope.read',mode:'read',fields:['revision','selection'],state:'local'},
  {id:'recipes.discover',mode:'read',fields:['id','kind','revision'],state:'local'},
  {id:'configuration.preview',mode:'suggest',fields:['ownerId','fieldId','targetRevision','locked'],state:'local'},
  {id:'configuration.apply',mode:'write',fields:['previewToken','operationId','approval'],state:'host-required'},
  {id:'generation.dispatch',mode:'write',fields:['frozenInput','budget','operationId','approval'],state:'host-required'},
]);

export function readStudioAgentProjection(workflow,roleId){
  const role=workflow.roles.find(item=>item.id===roleId);
  if(!role)return {ok:false,code:'ROLE_UNKNOWN'};
  return {
    ok:true,
    scope:{revision:workflow.revision,role:{id:role.id,revision:role.rev,enabled:role.enabled}},
    operations:operations.map(row=>({...row,fields:[...row.fields]})),
    authority:'none',
  };
}
