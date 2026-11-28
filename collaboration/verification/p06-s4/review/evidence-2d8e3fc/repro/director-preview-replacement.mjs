import {makeFixtures} from '../../p06-s2/scope/s2-fixtures.mjs';

export async function verify(runtime) {
  const {page, assert, report, read, openWorkbench} = runtime;
  page.setDefaultTimeout(10000);
  const {create, byIntent, draftRegion} = await makeFixtures(runtime);
  const current = await create('导演与人工先后核对同一稿');
  const other = await create('独立草稿');
  const region = await draftRegion(current);
  const director = region.getByRole('region', {name:'导演草稿协作'});
  const diff = region.getByRole('region', {name:'确认差异'});
  const action = (scope, name) => scope.getByRole('button', {name, exact:true});
  await action(director,'与导演讨论本稿').click();
  await director.getByLabel('允许读取所选段正文').check();
  await director.getByLabel('允许建议和差异预览').check();
  await action(director,'授权当前稿与范围').click();
  const peer = await openWorkbench();
  try {
    for (const manual of [false,true]) {
      await action(director,'请导演分析本稿').click();
      await action(director,'选择此项并核对采用').click();
      await diff.waitFor();
      const manualText = '前景为玻璃，侧后方窗光，保留主体轮廓。';
      if (manual) {
        await region.getByLabel('草稿正文',{exact:true}).fill(manualText);
        await action(region,'核对正文修改').click();
        await diff.getByText('拟改为 '+manualText,{exact:true}).waitFor();
      }
      await page.evaluate(() => {
        window.testChangeReceived = new Promise(resolve => {
          const listener = message => {
            if(message.event!=='draft-target-changed') return;
            chrome.runtime.onMessage.removeListener(listener);
            resolve(true);
          };
          chrome.runtime.onMessage.addListener(listener);
        });
      });
      await byIntent(other,{action:'insert',text:manual?'另一稿第二次修改':'另一稿第一次修改'},peer);
      await page.evaluate(() => window.testChangeReceived);
      if (!manual) {
        await diff.waitFor({state:'hidden'});
        assert.equal((await read(current)).draftRevision,0);
        report.cases.directorPreviewClearedWithoutWriting = true;
      } else {
        await action(diff,'确认修改').click();
        await region.getByText(/修订 1$/).first().waitFor();
        assert.equal((await read(current)).text,manualText);
        assert.equal((await read(other,peer)).draftRevision,2);
        report.cases.replacementManualPreviewConfirmed = true;
      }
    }
  } finally { await peer.close(); }
}
