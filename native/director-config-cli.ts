import path from 'node:path';
import os from 'node:os';
import {DirectorConfigInbox,readDirectorPackageFile} from './director-config-inbox.ts';

const [operation,value,...extra]=process.argv.slice(2);
const inbox=new DirectorConfigInbox(path.join(os.homedir(),'.portrait-studio','data','director-config-inbox'));
async function main(){
 try{
  if(!value||extra.length||!['import','status'].includes(operation))
   throw Error('用法：node director-config.cjs import <配置JSON> 或 status <导入编号>');
  const result=operation==='import'?await inbox.stage(await readDirectorPackageFile(path.resolve(value))):await inbox.status(value);
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
 }catch(error){
  process.stderr.write((error instanceof Error?error.message:'导演后台导入失败')+'\n');
  process.exitCode=1;
 }
}
void main();
