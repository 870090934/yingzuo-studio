import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Window} from 'happy-dom';

const catalogue = readFileSync(new URL('../src/ui/frontend-first/live-catalogue.js', import.meta.url), 'utf8');

test('standalone recipe route rechecks the selected version after refresh and searches saved plan descriptions', async () => {
  const win = new Window({
    url:'https://yingzuo.invalid/#recipes',
    settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true},
  });
  const outbound:Record<string,unknown>[] = [];
  const parent = {postMessage(message:Record<string,unknown>) {outbound.push({...message});}};
  Object.defineProperty(win, 'parent', {value:parent});
  try {
    win.eval(catalogue);
    const receive = (data:Record<string,unknown>) => {
      const event = new win.MessageEvent('message', {data, origin:win.location.origin});
      Object.defineProperty(event, 'source', {value:parent});
      win.dispatchEvent(event);
    };
    const reply = (rows:Record<string,unknown>[]) => {
      const request = outbound.filter(message=>message.type==='yingzuo:catalogue').at(-1)?.request;
      assert.ok(Number.isSafeInteger(request));
      receive({type:'yingzuo:catalogue-result',route:'recipes',request,rows});
    };
    const button = (name:string) => [...win.document.querySelectorAll('button')]
      .find(control=>control.getAttribute('aria-label')===name || control.textContent===name);
    const click = (name:string) => {
      const control = button(name);
      assert.ok(control, 'missing button: '+name);
      control.click();
    };
    const inspector = () => win.document.querySelector('[aria-label="方案详情"]')?.textContent;
    const plan = {id:'light-plan',kind:'generation',name:'冷色侧光',description:'窄幅逆光用于外景',category:'摄影',version:1,createdAt:1,updatedAt:2};
    const neighbour = {id:'body-plan',kind:'body',name:'身材参考',description:'合成身材参数',version:1,createdAt:0,updatedAt:1};

    reply([plan, neighbour]);
    click(plan.name);
    assert.match(inspector()??'', /生图配方 · v1 · 摄影/);
    click('查看与核对版本');
    assert.deepEqual(outbound.at(-1), {type:'yingzuo:open-tool',tool:'recipes',id:plan.id,version:1});
    assert.ok(outbound.some(message=>message.type==='yingzuo:catalogue-image' &&
      message.cover===true && message.id===plan.id && message.version===1));

    receive({type:'yingzuo:catalogue-changed'});
    reply([plan, neighbour]);
    assert.match(inspector()??'', /生图配方 · v1 · 摄影/);

    receive({type:'yingzuo:catalogue-changed'});
    reply([{...plan,version:2,updatedAt:3}, neighbour]);
    assert.match(inspector()??'', /所选方案版本已变化或已移除/);
    assert.equal(button('查看与核对版本'), undefined);
    assert.equal(button(plan.name)?.getAttribute('aria-pressed'), 'false');
    click(plan.name);
    assert.match(inspector()??'', /生图配方 · v2 · 摄影/);
    click('查看与核对版本');
    assert.deepEqual(outbound.at(-1), {type:'yingzuo:open-tool',tool:'recipes',id:plan.id,version:2});

    receive({type:'yingzuo:catalogue-changed'});
    reply([neighbour]);
    assert.match(inspector()??'', /所选方案版本已变化或已移除/);
    assert.equal(button('查看与核对版本'), undefined);

    receive({type:'yingzuo:catalogue-changed'});
    reply([{...plan,version:2}, neighbour]);
    const search = win.document.querySelector('input');
    assert.ok(search);
    search.value = '窄幅逆光';
    search.dispatchEvent(new win.Event('input'));
    assert.match(inspector()??'', /生图配方 · v2 · 摄影/);
    assert.ok(button(plan.name));
    assert.equal(button(neighbour.name), undefined);
    assert.deepEqual([...new Set(outbound.map(message=>message.type))].sort(),
      ['yingzuo:catalogue', 'yingzuo:catalogue-image', 'yingzuo:open-tool']);
  } finally {
    await win.close();
  }
});
