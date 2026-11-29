import {pathToFileURL} from 'node:url';

export async function verify({assert,page,okay,records,report,rpc}){
  page.setDefaultTimeout(8500);
  const source=process.argv[2].replace(/[\\/]dist[\\/]extension$/,'');
  const {DEFAULT_TEMPLATES}=await import(pathToFileURL(source+'/src/shared/defaults.ts').href);
  const template={...DEFAULT_TEMPLATES[0],id:'',kind:'reverse',name:'P14 类型反推',isDefault:false,
    instruction:'{{count}} / {{enabled}}',variables:[
      {key:'count',type:'integer',minimum:0,maximum:8,defaultValue:'0',required:true},
      {key:'enabled',type:'boolean',defaultValue:'false',required:true},
    ]};
  await page.getByRole('button',{name:'设置',exact:true}).first().click();
  const connection=page.locator('section').filter({has:page.getByRole('heading',{name:'EvoLink',exact:true})}).filter({hasText:'连接尚未检查'}).last();
  await connection.getByText('连接尚未检查',{exact:true}).waitFor();
  const tables=()=>records(['jobs','creations','cards','assets','images','templates','meta'].map(table=>({table})));
  const before=await tables();
  await connection.getByRole('button',{name:'核验本地请求参数',exact:true}).click();
  const verified=await connection.getByText(/本地请求参数校验通过/).innerText();
  assert.deepEqual(await tables(),before);
  report.cases.settings={connection:'连接尚未检查',verified,configLocalOnly:true,sevenTablesUnchanged:true};
  await page.keyboard.press('Escape');
  const good=await okay('template.save',{template});
  const preserved=(await okay('state')).templates.find(t=>t.id===good.id);
  assert.equal(preserved.variables[0].defaultValue,'0');
  assert.equal(preserved.variables[1].defaultValue,'false');
  const saved=await tables();
  const bad=await rpc('template.save',{template:{...template,variables:template.variables.map((v,i)=>i?v:{...v,defaultValue:'0.5'})}});
  assert.equal(bad.ok,false);
  assert.deepEqual(await tables(),saved);
  await page.getByRole('button',{name:'专业库',exact:true}).click();
  await page.getByRole('button',{name:'打开方案库',exact:true}).click();
  const card=page.locator('article').filter({has:page.getByRole('heading',{name:/P14 类型反推/})});
  await card.getByRole('button',{name:'只读预检',exact:true}).click();
  const section=page.getByRole('region',{name:'配方只读预检'});
  await section.getByRole('button',{name:'本地预检正文'}).click();
  assert.equal((await section.getByRole('region',{name:'预检正文'}).locator('pre').innerText()).trim(),'0 / false');
  assert.deepEqual(await tables(),saved);
  report.cases.typedTemplate={version:good.version,payload:'0 / false',invalidInteger:bad.error,invalidZeroWrites:true};
}
