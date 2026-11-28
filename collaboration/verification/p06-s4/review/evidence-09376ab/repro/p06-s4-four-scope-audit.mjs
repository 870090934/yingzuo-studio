export async function verify(runtime){
 const {assert,okay,rpc,read,binding,report,records}=runtime;
 const {prepareTargets}=await import(process.env.S4_TARGET_URL);
 const {verifyReadBoundary,verifyProposalBoundary}=await import(process.env.S4_BOUNDARY_URL);
 const fixtures=await prepareTargets(runtime);
 const sessionId=(await okay('agent.open')).sessionId;
 const grant=async(view,body=true,suggest=true)=>{
  let selected=await read(view);
  const paragraphIds=selected.editor.paragraphs.map(p=>p.paragraphId);
  const out=await okay('draft.advisory',{sessionId,request:{op:'grant',target:binding(selected),paragraphIds,readText:body,suggest}});
  assert.deepEqual(out.tools.map(x=>x.op),suggest?['p06.readDraft','p06.propose','p06.preview','p06.checkOperation']:['p06.readDraft']);
  return {sessionId};
 };
 let rejectedAtWire=0;
 const invoke=async(id,request)=>{
  const r=await rpc('agent.p06',{sessionId:id,request});
  if(r.ok)return r.data;
  assert.deepEqual(r,{ok:false,error:'INVALID_REQUEST'});
  ++rejectedAtWire;
  return {op:request.op,status:'unavailable',reason:r.error};
 };
 const adapter={approve:grant,revoke:async(g)=>okay('draft.advisory',{sessionId:g.sessionId,request:{op:'revoke'}}),
  invokeUnapproved:request=>invoke(sessionId,request),
  invoke:(g,request)=>invoke(g.sessionId,request)};
 report.cases['S4-actual-four-scope-auth']={passed:true,...await verifyReadBoundary(runtime,fixtures,adapter)};
 report.cases['S4-actual-read-only-difference-and-protection']={passed:true,...await verifyProposalBoundary(runtime,fixtures,adapter)};
 const deniedRole=await okay('agent.close',{sessionId});
 assert.equal(deniedRole,true);
 const own=await read(fixtures.first);
 const after=await adapter.invoke({sessionId},{op:'p06.readDraft',...binding(own),view:'outline'});
 assert.deepEqual(after,{op:'p06.readDraft',status:'unavailable',reason:'UNAVAILABLE'});
 assert.deepEqual((await okay('state')).jobs,[]);
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);
 report.cases['S4-closed-role-no-reuse']={passed:true,closedSession:after.status,zeroJobs:true,invalidShapeRejectedAtWire:rejectedAtWire};
}
