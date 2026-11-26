// Run npm run build first. The extension and user profile used here are temporary.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function captureNativeRequests() {
  chrome.runtime.connectNative = () => {
    let listener;
    return {
      onMessage: {addListener(fn) { listener = fn; }},
      onDisconnect: {addListener() {}},
      async postMessage(message) {
        const {id, op, jobId} = message;
        try {
          let data;
          if (op === 'status') data = {connected: true};
          else if (op === 'submit') {
            await chrome.storage.local.set({['n2-10-capture:'+jobId]: message});
            data = {state: 'running'};
          } else if (op === 'query') data = {state: 'running', stage: '隔离验证'};
          else if (op === 'cancel') data = {state: 'cancelled'};
          else throw Error('Unexpected isolated bridge operation: '+op);
          listener({id, ok: true, data});
        } catch (error) {
          listener({id, ok: false, error: error.message});
        }
      },
    };
  };
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yingzuo-n2-10-'));
  const ext = path.join(temp, 'extension');
  const out = process.argv[2];
  let context;
  try {
    await fs.cp(path.join(root, 'dist/extension'), ext, {recursive: true});
    const manifestPath = path.join(ext, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    manifest.permissions = manifest.permissions.filter(item => item !== 'nativeMessaging');
    manifest.host_permissions = [];
    manifest.content_scripts = [];
    await fs.writeFile(manifestPath, JSON.stringify(manifest));
    const worker = path.join(ext, manifest.background.service_worker);
    await fs.writeFile(worker, '('+captureNativeRequests.toString()+')();\n'+await fs.readFile(worker, 'utf8'));
    context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
      headless: true, executablePath: process.env.CHROMIUM_PATH,
      args: ['--disable-sync', '--disable-background-networking', '--proxy-server=http://127.0.0.1:9',
        '--load-extension='+ext, '--disable-extensions-except='+ext],
    });
    await context.route(/^https?:/, route => route.abort());
    const page = await context.newPage();
    const id = (await fs.readFile(path.join(root, 'dist/extension-id.txt'), 'utf8')).trim();
    await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
    const button = (within, name) => within.getByRole('button', {name, exact: true});
    const panel = page.getByRole('dialog', {name: '提示词参数配置器'});
    const select = (label, value) => panel.getByRole('combobox', {name: label, exact: true}).selectOption(value);
    const fill = (label, value) => panel.getByRole('textbox', {name: label, exact: true}).fill(value);
    const apply = async () => {
      await button(panel, '应用到本次生图').click();
      await panel.waitFor({state: 'hidden'});
    };
    const rpc = (op, args = {}) => page.evaluate(async request => {
      const answer = await chrome.runtime.sendMessage({portraitStudio: 1, ...request});
      if (!answer?.ok) throw Error(answer?.error ?? 'RPC failed');
      return answer.data;
    }, {op, ...args});
    const state = () => rpc('state');
    const captures = () => page.evaluate(async () =>
      Object.entries(await chrome.storage.local.get()).filter(([key]) => key.startsWith('n2-10-capture:')).map(([, value]) => value));
    await button(page, '服装与配饰').waitFor();
    const saved = await rpc('draft.save', {prompt: '一位成年角色的摄影作品', inputs: {
      source: false, identity: false, recipe: true, decompose: false, white: false,
    }});
    assert.equal(saved.saved, true);
    await page.reload();
    await button(page, '服装与配饰').click();
    await select('随身道具', 'WA_PROP_FOLDING_FAN');
    await fill('自定义补充要求', '确认本角色右手持握同一把折扇');
    await button(panel, '锁定随身道具').click();
    await apply();

    await button(page, '姿态与表演').click();
    await select('左手手势', 'custom');
    await fill('左手手势自定义内容', '左手插兜');
    await select('右手手势', 'custom');
    await fill('右手手势自定义内容', '右手插兜');
    await apply();

    const blocks = (await state()).draft.inputs.parameters;
    const wardrobe = blocks.find(block => block.id === 'wardrobe_styling');
    assert.deepEqual(wardrobe.wardrobe.locks, ['wa_prop']);
    await button(page, '生成').click();
    const alert = page.getByRole('alert').filter({hasText: /右手已确认持折扇.*同一镜.*插兜/});
    await alert.waitFor();
    assert.equal((await state()).jobs.length, 0);
    assert.equal((await captures()).length, 0);
    assert.deepEqual((await state()).draft.inputs.parameters, blocks);
    if (out) {
      await fs.mkdir(out, {recursive: true});
      await alert.screenshot({path: path.join(out, '同手冲突提醒.png')});
    }

    await page.reload();
    await button(page, '姿态与表演').click();
    assert.equal(await panel.getByRole('textbox', {name: '右手手势自定义内容'}).inputValue(), '右手插兜');
    await select('右手手势', '');
    await apply();
    await button(page, '生成').click();
    let captured = [];
    for (let i = 0; i < 100; i++) {
      captured = await captures();
      if (captured.length) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(captured.length, 1);
    assert.match(captured[0].prompt, /右手持握同一把折扇/);
    assert.match(captured[0].prompt, /左手插兜/);
    assert.doesNotMatch(captured[0].prompt, /右手插兜/);
    const {jobs, draft} = await state();
    assert.equal(jobs.length, 1);
    assert.deepEqual(draft.inputs.parameters.find(block => block.id === 'wardrobe_styling'), wardrobe);
    assert.deepEqual(jobs[0].snapshot.inputs.parameters.find(block => block.id === 'wardrobe_styling'), wardrobe);
    const evidence = {chromium: context.browser().version(), extension: manifest.version,
      blockedJobs: 0, blockedSubmissions: 0, adjustedJobs: 1, adjustedSubmissions: 1,
      wardrobeLock: 'wa_prop', retained: ['右手持握同一把折扇', '左手插兜'], removedByUser: '右手插兜'};
    if (out) await fs.writeFile(path.join(out, '结果.json'), JSON.stringify(evidence, null, 2)+'\n');
    console.log(JSON.stringify(evidence));
  } finally {
    await context?.close();
    // The lease was created solely for this run and lives directly under the verified temp root.
    if (path.dirname(temp) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('yingzuo-n2-10-'))
      await fs.rm(temp, {recursive: true, force: true});
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
