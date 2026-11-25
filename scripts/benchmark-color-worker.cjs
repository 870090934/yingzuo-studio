// Runs the shipped extension worker in an isolated Chromium profile, with no model requests.
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const sharp=require('sharp');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const sampler=String.raw`import psutil,sys,time,threading,json
p=psutil.Process(int(sys.argv[1]))
def rss():
    total=0
    for child in [p]+p.children(recursive=True):
        try: total+=child.memory_info().rss
        except psutil.Error: pass
    return total
stop=threading.Event()
threading.Thread(target=lambda:(sys.stdin.readline(),stop.set()),daemon=True).start()
base=peak=rss()
print('ready',flush=True)
while not stop.wait(.02): peak=max(peak,rss())
print(json.dumps({'baselineMiB':round(base/1048576,1),'peakMiB':round(max(peak,rss())/1048576,1)}),flush=True)
`;
async function main(){
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'yingzuo-bench-')),ext=path.resolve('dist/extension');
 const ctx=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext]});
 try{
  const cdp=await ctx.browser().newBrowserCDPSession(),info=await cdp.send('SystemInfo.getProcessInfo'),pid=info.processInfo.find(p=>p.type==='browser').id;
  const page=await ctx.newPage();await page.goto('chrome-extension://'+(await fs.readFile('extension-id.txt','utf8')).trim()+'/index.html');
  require('tsx/cjs');const recipe=require('../src/shared/color/grading.ts').neutralRecipe();
  recipe.algorithmVersion='srgb-display-2';recipe.temperature=.5;recipe.hsl[0]=[10,20,2];recipe.wheels.mid={hue:120,strength:.25,lightness:0};
  const results=[];
  for(const [width,height] of [[1024,768],[2048,1536],[3840,2160],[6000,4000],[8000,5000]]){
   const png=await sharp(process.env.STUDIO_TEST_IMAGE || Buffer.from(require('../src/ui/web-check-images.json').blue.split(',')[1],'base64')).resize(width,height,{fit:'cover'}).jpeg({quality:82}).toBuffer();
   await page.evaluate(async b64=>{window.benchInput=await (await fetch('data:image/jpeg;base64,'+b64)).blob();},png.toString('base64'));
   const mem=spawn('python',['-u','-c',sampler,String(pid)],{windowsHide:true});let output='';mem.stdout.on('data',b=>output+=b.toString());await once(mem.stdout,'data');
   let time;try{time=await page.evaluate(recipe=>new Promise((resolve,reject)=>{const start=performance.now(),wk=new Worker(chrome.runtime.getURL('color-worker.js'));wk.onmessage=async({data})=>{try{if(data.error)throw Error(data.error);const bmp=await createImageBitmap(data.blob);bmp.close();resolve({endToEndMs:Math.round(performance.now()-start),kernelMs:Math.round(data.elapsed),preview:[data.width,data.height]});}catch(e){reject(e);}finally{wk.terminate();}};wk.onerror=e=>{wk.terminate();reject(Error(e.message));};wk.postMessage({kind:'grade',blob:window.benchInput,side:1024,recipe});}),recipe);}finally{const done=once(mem,'exit');mem.stdin.end('\n');await done;}
   results.push({width,height,...time,...JSON.parse(output.trim().split('\n').at(-1))});
  }
  const report={chromium:ctx.browser().version(),cpu:os.cpus()[0].model,measurement:'仅预览。隔离 Chromium 进程树工作集之和，20ms 采样，包含共享页重复计数；总耗时从派发请求到收到并解码预览 PNG。输入为项目样片缩放 JPEG，不含造图时间。',results};
  await fs.writeFile(path.join(process.argv[2],'大图性能.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await ctx.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});