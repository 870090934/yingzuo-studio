import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';

const [zipArg,outputArg,mode='api-negative']=process.argv.slice(2);
assert.ok(['api-negative','library'].includes(mode));
const candidate='bdd555707a535f41d078ad7829a824438a0c25bf';
const evidenceCommit='6e4ef4156da27604ada581208ab48711883e8ae8';
const expected='707766ee1cc3e5812890e8f61e6f94ab0a5ea1089b07c22d13a2ae6acaead91b';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const zip=await realpath(zipArg), base=await realpath(outputArg);
for(const path of [zip,base])assert.match(path,/^[A-Z]:\\YingzuoStudio\\verification\\/i);
const payload=await readFile(zip);
assert.equal(digest(payload),expected);
const {unzipSync}=createRequire(import.meta.url)(process.env.YINGZUO_FFLATE);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE);
const run=await mkdtemp(join(base,mode+'-'));
const mount=join(run,'extension');
const files=unzipSync(new Uint8Array(payload));
assert.equal(Object.keys(files).length,49);
for(const [name,bytes] of Object.entries(files)){
  assert.match(name,/^[\w./-]+$/);
  assert.ok(name.split('/').every(part=>part && part!=='.' && part!=='..'));
  const dest=join(mount,name);
  await mkdir(dirname(dest),{recursive:true});
  await writeFile(dest,bytes);
}
const file=join(mount,'manifest.json');
const manifest=JSON.parse(await readFile(file,'utf8'));
manifest.permissions=manifest.permissions.filter(value=>value!=='nativeMessaging');
await writeFile(file,JSON.stringify(manifest));
const id=digest(Buffer.from(manifest.key,'base64')).slice(0,32)
  .replace(/./g,value=>'abcdefghijklmnop'[parseInt(value,16)]);
const context=await chromium.launchPersistentContext(join(run,'profile'),{
  headless:true,executablePath:process.env.CHROMIUM_PATH,offline:true,viewport:{width:1440,height:900},
  args:['--disable-sync','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--load-extension='+mount,'--disable-extensions-except='+mount]
});
const errors=[], outbound=[];
await context.route(/^https?:/i,route=>{outbound.push(route.request().method());return route.abort();});
try{
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('chrome-extension://'+id+'/index.html?standalone=1');
  await page.getByRole('button',{name:'工作台',exact:true}).waitFor();
  await page.evaluate(()=>{
    globalThis.auditOps=[];
    const send=chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage=(message,...args)=>{
      if(message?.op) globalThis.auditOps.push(message.op);
      return send(message,...args);
    };
  });
  const send=(op,fields={})=>page.evaluate(message=>chrome.runtime.sendMessage({portraitStudio:1,...message}),{op,...fields});
  const ops=()=>page.evaluate(()=>globalThis.auditOps.slice());
  const state=async()=>{const r=await send('state');assert.ok(r.ok,r.error);return r.data;};
  if(mode==='library'){
    const before=await state();
    const open=async()=>{
      await page.getByRole('button',{name:'专业库',exact:true}).click();
      await page.getByRole('button',{name:'打开原配置器',exact:true}).click();
      await page.locator('.pc-preset button[aria-label^="收藏 "]').first().waitFor();
    };
    const checkSaved=async(favorite,lock)=>page.waitForFunction(async ({favorite,lock})=>{
      const response=await chrome.runtime.sendMessage({portraitStudio:1,op:'parameters.list'});
      const cfg=response.data?.find(row=>row.id==='camera_variation')?.config;
      return cfg?.favorites.includes(favorite)&&cfg?.lockedVariables?.includes(lock);
    },{favorite,lock});
    const close=async()=>{
      await page.keyboard.press('Escape');
      await page.locator('.pc-preset-list').waitFor({state:'hidden'});
      await page.getByRole('button',{name:'返回工作台',exact:true}).click();
      await page.getByRole('region',{name:'全局生成控制栏'}).waitFor();
    };
    await open();
    const lock=page.locator('.vc-lock').first();
    const star=page.locator('.pc-preset button[aria-label^="收藏 "][aria-pressed="false"]').first();
    const lockLabel=await lock.getAttribute('aria-label');
    const starLabel=await star.getAttribute('aria-label');
    assert.equal(await lock.getAttribute('aria-pressed'),'false');
    await lock.click();
    await star.click();
    const starred=page.getByRole('button',{name:starLabel,exact:true});
    await page.waitForFunction(async ()=>{
      const response=await chrome.runtime.sendMessage({portraitStudio:1,op:'parameters.list'});
      const cfg=response.data?.find(row=>row.id==='camera_variation')?.config;
      return cfg?.favorites?.length>0&&cfg?.lockedVariables?.length>0;
    });
    const readConfig=async()=>{
      const response=await send('parameters.list');
      assert.ok(response.ok,response.error);
      return response.data.find(row=>row.id==='camera_variation').config;
    };
    const saved=await readConfig();
    assert.equal(await starred.getAttribute('aria-pressed'),'true');
    await close();
    await open();
    await checkSaved(saved.favorites[0],saved.lockedVariables[0]);
    assert.equal(await page.getByRole('button',{name:starLabel,exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('button',{name:lockLabel,exact:true}).getAttribute('aria-pressed'),'true');
    await close();
    const after=await state();
    for(const field of ['draft','jobs','creations','assets'])assert.deepEqual(after[field],before[field],field);
    assert.ok(!(await ops()).some(op=>['job.create','job.prepare','parameters.applyChoices'].includes(op)));
    assert.deepEqual(outbound,[]);
    assert.deepEqual(errors,[]);
    const result={candidate,evidenceCommit,zipSha256:expected,chromium:context.browser()?.version(),
      owner:'camera_variation',savedAndReopened:true,selectedPreset:starLabel,protectedField:lockLabel,
      unchanged:['draft','jobs','creations','assets'],applied:0,modelRequests:0,externalRequests:0,pageErrors:0};
    await writeFile(join(run,'library.json'),JSON.stringify(result,null,2)+'\n');
    console.log(run,JSON.stringify(result));
  } else {
    const before=await state();
    const dock=page.getByRole('region',{name:'全局生成控制栏'});
    await dock.getByText('配方、参考与生成设置',{exact:true}).click();
    await dock.getByRole('button',{name:/生图模型/}).click();
    await page.getByRole('button',{name:'API 快速配置',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'API 快速配置',exact:true});
    await dialog.getByRole('button',{name:'核验本地请求参数',exact:true}).click();
    await dialog.getByText(/本地请求参数校验通过/).waitFor();
    const beforeConnection=await ops();
    assert.equal(beforeConnection.filter(op=>op==='evolink.status').length,0);
    await dialog.getByRole('button',{name:'检查 EvoLink 连接',exact:true}).click();
    await dialog.getByText('连接未通过，请在本机检查 EvoLink 登录或连接器状态。',{exact:true}).waitFor();
    assert.equal((await ops()).filter(op=>op==='evolink.status').length,1);
    const options={model:'doubao-seedream-5.5',resolution:'2K',quality:'medium'};
    const validFields={functionId:'white',expectedRevision:before.prefs.functionDefaults?.revision??0,options};
    const rejects=[
      ['unknown-function','functionBindings.save',{...validFields,functionId:'audit-unregistered'},/未登记的生图功能/],
      ['unsupported-resolution','functionBindings.save',{...validFields,options:{...options,resolution:'4K'}},/分辨率/],
      ['unsupported-model','functionBindings.save',{...validFields,options:{...options,model:'audit-invalid'}},/不受支持/],
      ['stale-revision','functionBindings.save',{...validFields,expectedRevision:validFields.expectedRevision+1},/已更新/],
      ['credential-field','functionBindings.save',{...validFields,options:{...options,apiKey:'literal-audit-placebo'}},/不接受密钥/],
      ['direct-prefs-bypass','prefs.save',{prefs:{functionDefaults:{revision:0,images:{}}}},/请使用功能绑定设置/]
    ];
    for(const [name,op,fields,pattern] of rejects){
      const result=await send(op,fields);
      assert.equal(result.ok,false,name);
      assert.match(result.error,pattern);
      assert.ok(!result.error.includes('literal-audit-placebo'));
    }
    const after=await state();
    for(const field of ['prefs','draft','jobs','creations','assets'])assert.deepEqual(after[field],before[field],field);
    assert.deepEqual(outbound,[]);
    assert.deepEqual(errors,[]);
    const result={candidate,evidenceCommit,zipSha256:expected,chromium:context.browser()?.version(),
      localProbePassed:true,explicitDisconnected:true,automaticConnectionChecks:0,explicitConnectionChecks:1,
      rejects:rejects.map(([name])=>name),unchanged:['prefs','draft','jobs','creations','assets'],externalRequests:0,pageErrors:0,nativePermission:false};
    await writeFile(join(run,'negative-api.json'),JSON.stringify(result,null,2)+'\n');
    console.log(run,JSON.stringify(result));
  }
}finally{await context.close();}
