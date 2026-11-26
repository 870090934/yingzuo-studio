// Only synthetic fixtures. Remove Native Messaging and network permissions before launching the test build.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function captureLocally() {
  chrome.runtime.connectNative = () => {
    let deliver;
    async function respond(request) {
      if (request.op === 'status') return {connected:true};
      if (request.op === 'submit') {
        await chrome.storage.local.set({submitted:request});
        return {state:'running'};
      }
      const {image} = await chrome.storage.local.get('image');
      if (request.op === 'query') return {state:'done',outputs:[image.meta]};
      if (request.op === 'download') return {data:image.data,total:image.meta.size,nextOffset:image.meta.size};
      throw new Error('Unexpected synthetic operation ' + request.op);
    }
    return {onMessage:{addListener:fn=>deliver=fn},onDisconnect:{addListener:()=>{}},
      postMessage:req=>respond(req).then(data=>deliver({id:req.id,ok:true,data}),e=>deliver({id:req.id,ok:false,error:e.message}))};
  };
}

async function run() {
  const lease = await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-a11-'));
  const dir = path.join(lease,'extension');
  let browser;
  try {
    await fs.cp(path.resolve(__dirname,'../dist/extension'),dir,{recursive:true});
    const manifestPath = path.join(dir,'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath,'utf8'));
    manifest.permissions = manifest.permissions.filter(p=>p!=='nativeMessaging');
    manifest.host_permissions = [];
    manifest.content_scripts = [];
    await fs.writeFile(manifestPath,JSON.stringify(manifest));
    const worker = path.join(dir,manifest.background.service_worker);
    await fs.writeFile(worker,'('+captureLocally.toString()+')();\n'+await fs.readFile(worker,'utf8'));
    browser = await chromium.launchPersistentContext(path.join(lease,'profile'),{executablePath:process.env.CHROMIUM_PATH,
      headless:true,args:['--no-first-run','--disable-sync','--disable-background-networking','--proxy-server=http://127.0.0.1:9',
        '--load-extension='+dir,'--disable-extensions-except='+dir]});
    await browser.route(/^https?:/,r=>r.abort());
    const page = await browser.newPage();
    const prompts = [];
    page.on('dialog',async d=>{prompts.push(d.message());await d.dismiss();});
    await page.goto('chrome-extension://njiggaadepdfngcneidcciogcaiacpnc/index.html?standalone=1');
    const button = (scope,name)=>scope.getByRole('button',{name,exact:true});
    const launch = button(page,'画质参数');
    await launch.waitFor();
    await page.evaluate(async()=>{
      const rpc=async(op,fields)=>{const r=await chrome.runtime.sendMessage({portraitStudio:1,op,...fields});if(!r.ok)throw Error(r.error);};
      const png=document.createElement('canvas').toDataURL().split(',')[1];
      const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      await chrome.storage.local.set({image:{data:png,meta:{key:hash,mime:'image/png',size:bytes.length}}});
      await rpc('prefs.save',{prefs:{quick:{provider:'codex',mode:'prompt',count:1,batch:'variants',ratio:'3:4'}}});
      await rpc('draft.save',{prompt:'A11 合成验收',inputs:{recipe:true,identity:false,source:false}});
    });
    await page.reload();
    await launch.click();
    const panel = page.getByRole('dialog',{name:'提示词参数配置器'});
    const pick=(name,code)=>panel.getByRole('combobox',{name,exact:true}).selectOption(code);
    await panel.getByRole('checkbox',{name:/DN05/}).check();
    await pick('降噪程度','NR05');
    const advice=panel.getByRole('status').filter({hasText:'已选强烈高感噪点和强降噪'});
    await advice.waitFor();
    const notice=await advice.innerText();
    await pick('降噪程度','NR03');
    await advice.waitFor({state:'hidden'});
    await pick('降噪程度','NR05');
    await button(panel,'精简').click();
    await advice.waitFor();
    const intent=await panel.getByRole('textbox',{name:'参数提示词预览'}).inputValue();
    await button(panel,'应用到本次生图').click();
    await panel.waitFor({state:'hidden'});
    await button(page,'生成').click();
    await page.waitForFunction(async()=>{const r=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});return r?.data?.creations?.length===1;},null,{timeout:30000});
    const data=await page.evaluate(async()=>{
      const {submitted}=await chrome.storage.local.get('submitted');
      const {data:s}=await chrome.runtime.sendMessage({portraitStudio:1,op:'state'});
      return {prompt:submitted.prompt,refs:submitted.images,block:s.creations[0].snapshot.inputs.parameters.find(b=>b.id==='image_quality').text,count:s.jobs.length};
    });
    assert.equal(data.count,1);assert.deepEqual(prompts,[]);assert.deepEqual(data.refs,[]);
    assert.equal(data.block,intent);assert.ok(data.prompt.includes(intent));assert.ok(!data.prompt.includes(notice));
    assert.match(data.block,/强烈高感噪点/);assert.match(data.block,/强降噪/);
    console.log(JSON.stringify({version:manifest.version,browser:browser.browser().version(),notice,confirmDialogs:prompts,...data},null,2));
  } finally {
    if(browser)await browser.close();
    await fs.rm(lease,{recursive:true,force:true,maxRetries:4});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
