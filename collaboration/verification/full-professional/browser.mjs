// Run only against the pinned offline package and a new temporary profile.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtemp, readFile, realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const [folder, baseline] = process.argv.slice(2);
const current = baseline !== 'legacy';
const fixture = JSON.parse(await readFile(new URL(current ? './candidate-pin.json' : '../full-experience-fe/installed-a6371f5.json',import.meta.url),'utf8'));
const root = await realpath(folder);
const files = {manifest:'manifest.json', ui:'ui.js'};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(await readFile(join(root,files.manifest),'utf8'));
files.worker = manifest.background.service_worker;
for (const [key,name] of Object.entries(files)) assert.equal(sha(await readFile(join(root,name))),fixture.checksums[key]);
assert.ok(!manifest.permissions.includes('nativeMessaging'));
const id = sha(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/./g,ch=>'abcdefghijklmnop'[parseInt(ch,16)]);
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(),'yingzuo-professional-offline-')),{
  executablePath:process.env.CHROMIUM_PATH, headless:true, offline:true, viewport:{width:1440,height:900},
  args:['--disable-background-networking','--disable-sync','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-extensions-except='+root,'--load-extension='+root]
});
const errors=[], outbound=[];
try {
  await browser.route(/^https?:/i, r=>{outbound.push(r.request().method());return r.abort();});
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  const button = (name, target=page) => target.getByRole('button',{name,exact:true});
  const nav = page.getByRole('navigation',{name:'主导航',exact:true});
  const rpc = async (op,args={}) => page.evaluate(async message=>{
    const r=await chrome.runtime.sendMessage({portraitStudio:1,...message});
    if (!r?.ok) throw Error(r?.error || 'RPC failed');
    return r.data;
  },{op,...args});
  const counts = async()=>{const s=await rpc('state');return {jobs:s.jobs.length,creations:s.creations.length};};
  await nav.waitFor();
  const initial=await counts();
  assert.deepEqual(initial,{jobs:0,creations:0});
  await button('展开创作助手').click();
  await page.getByText('当前范围与能力',{exact:true}).click();
  let role;
  if (current) {
    const name='人像创作导演 · v1.0.0';
    await page.getByText(name,{exact:true}).click();
    await page.getByText('本地只读能力已就绪',{exact:true}).waitFor();
    const tools=(await page.getByText(/^可用读取接口 · /).innerText()).split(' · ')[1].split('、');
    assert.ok(tools.includes('list_capabilities'));
    role={name,readTools:tools};
  }
  await button('读取能力').click();
  await page.locator('.creative-agent-capabilities li').first().waitFor();
  await page.getByLabel('创作消息',{exact:true}).fill('没有样片，如何判断人物窗光的方向？');
  await button('发送').click();
  await page.getByText(/已识别为咨询/).first().waitFor();
  await button('结束本地会话').click();
  assert.ok(await button('读取能力').isDisabled());
  await button('收起侧栏').click();
  await button('专业库',nav).click();
  const libraryButtons=await page.getByRole('main').getByRole('button').allTextContents();
  const search=page.getByRole('searchbox',{name:'搜索专业库'});
  if (current) {
    const directory=page.getByRole('region',{name:'专业库目录'});
    assert.equal(await directory.getByRole('button').count(),14);
    await search.fill('lighting');
    await button('打开原配置器').click();
  } else await button('光影方案',page.getByRole('main')).click();
  const dialog=page.getByRole('dialog',{name:'提示词参数配置器'});
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  if (current) {
    await search.fill('portrait-look');
    await button('打开人像风格目录').click();
  } else await button('人像风格预览',page.getByRole('main')).click();
  const look=page.getByRole('dialog',{name:'人像风格预览'});
  await look.getByLabel('搜索风格').fill('PS31');
  await look.locator('button.pl-style').filter({hasText:'写实人物与丝印背景'}).click();
  const diagram=look.locator('img[src$="/ps31.webp"]');
  await diagram.scrollIntoViewIfNeeded();
  await diagram.evaluate(img=>img.decode());
  assert.ok(await diagram.evaluate(img=>img.naturalWidth>0));
  assert.equal(await look.locator('img[src*="AS07-"]').count(),0);
  await page.keyboard.press('Escape');
  await look.waitFor({state:'hidden'});
  await button('工作台',nav).click();
  await page.getByRole('radio',{name:'系列',exact:true}).check();
  await button('拍一套 · 编辑分镜').first().click();
  const board=page.getByRole('dialog',{name:'拍一套 · 静态摄影分镜'});
  await board.locator('button.storyboard-preset').filter({hasText:'9 镜'}).first().click();
  const shots=board.getByRole('navigation',{name:'逐镜顺序'}).getByRole('listitem');
  assert.equal(await shots.count(),9);
  const measure=()=>shots.locator('button').allInnerTexts();
  const before=await measure();
  await shots.nth(1).getByRole('button').click();
  await button('上移',board).click();
  const moved=await measure();
  assert.notDeepEqual(moved,before);
  await button('撤销上一步',board).click();
  assert.deepEqual(await measure(),before);
  await page.keyboard.press('Escape');
  await board.waitFor({state:'hidden'});
  await page.getByRole('radio',{name:'单张',exact:true}).check();
  const final=await counts();
  assert.deepEqual(final,initial);
  assert.deepEqual(outbound,[]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({fixtureSource:fixture.sha,checksums:fixture.checksums,chromium:browser.browser().version(),
    director:{role,localAdvice:true,readAfterCloseDisabled:true},library:{entry:'光影方案',dialog:'提示词参数配置器',libraryButtons},
    ps31IllustrationDecoded:true,internalReviewImages:0,seriesShots:9,reorderUndo:true,seriesModeRoundTrip:true,initial,final,outbound,errors},null,2));
} finally {await browser.close();}
