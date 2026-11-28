// 使用固定提交自带的合成 Store、样片与工作台入口；子进程仅使用 fake-indexeddb。
const {execFileSync,spawnSync} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname,'../../../..');
const sha = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(sha ?? '')) throw Error('请指定完整源码 SHA');
const source = execFileSync('git',['show',sha+':tests/p06-paragraph.test.ts'],{cwd:root,encoding:'utf8'});
const end = source.indexOf("\ntest(");
if (end < 0) throw Error('未定位原测试准备函数');
const setup = source.slice(0,end);
const exercise = `
const f=await setup();
try {
  await f.blocks(['LIGHT_OBJECT_CHECK']);
  await f.act({action:'insert',text:'手写构图'});
  await f.act({action:'sync'});
  const view=await f.read(), target=f.binding(view), doc=view.editor;
  const stored=doc.paragraphs.find(p=>p.source.kind==='professional');
  const original=(await f.db.get('meta',lookDraftId)).value;
  assert.equal(stored.source.objectId,original.creationKey);
  const before=await f.service.output(target,'tab');
  assert.ok(before.compiled.includes('LIGHT_OBJECT_CHECK'));
  await f.db.put('meta',{id:lookDraftId,value:{...original,creationKey:'other-synthetic-ledger'}});
  let status, acceptsReplacement=false;
  try {
    const after=await f.service.output(target,'tab');
    acceptsReplacement=after.compiled.includes('LIGHT_OBJECT_CHECK');status='returned';
  } catch(e) { status=e.message; }
  const unchanged=(await f.read()).draftRevision===target.draftRevision;
  const pass=['SOURCE_STALE','SOURCE_UNMAPPED','SCOPE_MISMATCH','DENIED'].includes(status)&&unchanged;
  console.log(JSON.stringify({source:process.env.PROBE_COMMIT,sameImage:true,sameBlock:true,
    differentLedger:true,originalReachedLocalOutput:true,status,acceptsReplacement,draftRevisionUnchanged:unchanged,pass}));
  process.exitCode=pass?0:1;
} finally { await f.db.close(); }
`;
async function run(){
  const files = new Set(execFileSync('git',['ls-tree','-r','--name-only',sha,'--','src'],{cwd:root,encoding:'utf8'}).trim().split(/\r?\n/));
  const build = await require('esbuild').build({stdin:{contents:setup+exercise,loader:'ts'},
    bundle:true,write:false,platform:'node',format:'esm',packages:'external',
    plugins:[{name:'pinned-source',setup(b){
      b.onResolve({filter:/^[^.]/},args=>({path:args.path,external:true}));
      b.onResolve({filter:/^\./},args=>{
        const base=path.posix.normalize(path.posix.join(path.posix.dirname(args.importer==='<stdin>'?'tests/probe.ts':args.importer),args.path));
        const file=[base,base+'.ts',base+'/index.ts'].find(f=>files.has(f));
        if(!file)throw Error('固定树缺文件 '+base);
        return {path:file,namespace:'pinned'};
      });
      b.onLoad({filter:/.*/,namespace:'pinned'},args=>({
        contents:execFileSync('git',['show',sha+':'+args.path],{cwd:root,maxBuffer:16000000}),
        loader:args.path.endsWith('.json')?'json':'ts'
      }));
    }}]});
  const result=spawnSync(process.execPath,['--input-type=module','-'],{
    cwd:root,input:build.outputFiles[0].text,encoding:'utf8',env:{...process.env,PROBE_COMMIT:sha}});
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  process.exitCode=result.status ?? 2;
}
run().catch(error=>{console.error(error);process.exitCode=2;});
