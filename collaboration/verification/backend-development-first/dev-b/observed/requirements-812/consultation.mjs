export async function verify({assert,page,report,records}) {
  const screenshot=async name=>{if(process.env.YINGZUO_812_SCREENS)await page.screenshot({path:process.env.YINGZUO_812_SCREENS+'/'+name+'.png',fullPage:true});};
  const button=name=>page.getByRole('button',{name,exact:true});
  const before=await records([{table:'meta',key:'director:workspace:v1'}]);
  await page.evaluate(()=>{
    const route=chrome.runtime.sendMessage.bind(chrome.runtime);
    window.consultationWire=[];
    chrome.runtime.sendMessage=async (request,...args)=>{
      if(['agent.discuss','director.workspace','agent.codexConsult'].includes(request.op))
        window.consultationWire.push(structuredClone(request));
      if(request.op==='agent.codexConsult')return new Promise(resolve=>{window.replyToConsultation=resolve;});
      return route(request,...args);
    };
  });
  await button('展开创作助手').click();
  const localText='隔离验证，本地规则的合成消息';
  const local=page.getByRole('textbox',{name:'创作消息',exact:true});
  await local.fill(localText);
  await button('发送').click();
  const timeline=page.getByRole('log',{name:'会话记录'});
  await timeline.getByText(localText,{exact:true}).waitFor();
  const captured=()=>page.evaluate(()=>window.consultationWire);
  const opened=await captured();
  assert.deepEqual(opened.filter(call=>call.op==='director.workspace').map(call=>call.request),[{op:'list',projectId:null}]);
  assert.deepEqual(opened.filter(call=>call.op==='agent.discuss').map(call=>call.userText),[localText]);
  assert.equal(opened.some(call=>call.op==='agent.codexConsult'),false);
  await button('Codex 文字咨询').click();
  const modal=page.getByRole('dialog',{name:'Codex 文字咨询'});
  const input=modal.getByRole('textbox',{name:'咨询问题'});
  assert.equal(await input.inputValue(),'');
  const question='  隔离验证，当前合成问题。  ';
  await input.fill(question);
  await modal.locator('form').evaluate(form=>{form.requestSubmit();form.requestSubmit();});
  await modal.getByText('正在等待 Codex 回复…',{exact:true}).waitFor();
  await screenshot('仅发送本次问题');
  assert.deepEqual((await captured()).filter(call=>call.op==='agent.codexConsult'),
    [{portraitStudio:1,op:'agent.codexConsult',text:question}]);
  await page.evaluate(()=>window.replyToConsultation({ok:true,data:{text:'离线替身回执'}}));
  await modal.getByText('离线替身回执',{exact:true}).waitFor();
  await modal.getByRole('button',{name:'关闭',exact:true}).click();
  await timeline.getByText(localText,{exact:true}).waitFor();
  assert.deepEqual(await records([{table:'meta',key:'director:workspace:v1'}]),before);
  await screenshot('关闭咨询后本地消息保留');
  report.cases.offline812={realLocalDiscussion:true,temporaryWorkspaceReadOnly:true,currentQuestionPassedAlone:true,
    repeatedSubmitOneCall:true,localTextRetained:true,consultationResponse:'offline-replacement-at-rpc-boundary'};
}
