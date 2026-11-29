import 'fake-indexeddb/auto';
import {writeFile} from 'node:fs/promises';
import {createG2Fixture} from '../../global-agent-g2-host/fixture';
import {photographyLibraries} from '../../../../src/shared/parameter-catalog';
import {DEFAULT_TEMPLATES} from '../../../../src/shared/defaults';
async function main(){
 const f=await createG2Fixture();
 try{
  const fields=[['camera_variation','aspect_ratio','R02'],['lighting','CR','CR03']];
  const templates=['两个字段','辅助镜头'].map((name,i)=>({...DEFAULT_TEMPLATES[0],id:'host-mix-'+i,name,version:3,kind:'generation',isDefault:false,
   photography:{schema:1,modules:fields.slice(0,i?1:2).map(([id,key,value])=>({id,libraryVersion:photographyLibraries[id].version,
    preset:'',choice:{custom_values:{},selections:{[key]:[i?'R03':value]}}}))}}));
  await writeFile(process.env.YZ_HOST_FIXTURE!,JSON.stringify({meta:await f.store.all('meta'),templates}));
 }finally{f.db.close();}
}
void main();
