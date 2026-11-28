export async function verify(runtime){
 const {assert,page,read,report}=runtime;
 const {makeFixtures}=await import(process.env.S4_FIXTURES_URL);
 const {create,draftRegion}=await makeFixtures(runtime);
 const draft=await create('S4 咨询措辞范围');
 const region=await draftRegion(draft);
 const panel=region.getByRole('region',{name:'导演草稿协作'});
 const btn=name=>panel.getByRole('button',{name,exact:true});
 await btn('与导演讨论本稿').click();
 await panel.getByLabel('允许读取所选段正文').check();
 await panel.getByLabel('允许建议和差异预览').check();
 await btn('授权当前稿与范围').click();
 const question=panel.getByLabel('本稿咨询问题');
 await question.fill('请给一条构图建议');
 await btn('请导演分析本稿').click();
 const status=panel.getByText('请就当前草稿提问，或重新核对授权。',{exact:true});
 await status.waitFor({timeout:4500});
 assert.equal(await btn('选择此项并核对采用').count(),0);
 await question.fill('请给本稿一条构图建议');
 await btn('请导演分析本稿').click();
 await btn('选择此项并核对采用').waitFor({timeout:4500});
 assert.equal((await read(draft)).draftRevision,0);
 report.cases['scoped-question-needs-an-extra-draft-keyword']={observed:true,withinSameGrant:true,shortQuestionRejected:true,explicitReferenceInQuestionProducedAdvice:true,zeroDraftWrites:true};
}
