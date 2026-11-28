import {verify as verifyEditing} from '../../p06-s2/scope/s2-cases.mjs';

export async function verify(runtime) {
  const {assert,okay,page,report,records}=runtime;
  const dataUrl=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=2;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#7b462f';
    ctx.fillRect(0,0,2,2);
    return canvas.toDataURL('image/png');
  });
  const asset=await okay('asset.add',{dataUrl,name:'S6 合成人物卡原图',setDraft:false});
  const card=await okay('card.save',{card:{name:'S6 合成人物卡',sourceIds:[asset.id],mainSourceId:asset.id}});
  const saved=await okay('prefs.save',{prefs:{quick:{characterId:card.id}}});
  assert.equal(saved.quick.characterId,card.id);
  assert.deepEqual(await records([{table:'meta',key:'portraitLook:workbench:v2'}]),[undefined]);
  report.fixtureIdentity='explicit-synthetic-card';
  await verifyEditing(runtime);
}
