/* Appended by replay.py only to the immutable d075f5e test module, to use its actual harness. */
test('capture independent review counterexamples on the original commit',()=>{
  const observed={};
  const submit=(t,r,id)=>t.apply(t.preview(look,[r]).id,[r.id],id);
  const v=engine();v.ctx.modules.skin_surface.userRevision=4;
  submit(v,{...row('TX02','A'),sourceCommit:'bogus',userRevision:0,adapterVersion:'unsupported',targetRev:99,layerId:'missing'},'forged');
  observed.forged=v.freeze().active[0];assert.equal(observed.forged.sourceCommit,'bogus');
  const a=engine();submit(a,row('HI06','frame'),'one');submit(a,row('HI05','frame'),'two');
  submit(a,row('LS04','flash'),'three');a.undo('two','undo');
  observed.undo=a.freeze().render;assert.match(observed.undo.short.text,/相机直闪/);assert.match(observed.undo.short.text,/直闪局部过曝/);
  const h=lockContext();h.targets.frame.scope=['A'];
  const side=new Ledger(h,libs,active=>compile(active,'全图保持中性色彩，不要冷青'));
  submit(side,row('CS11','frame'),'cool');observed.scope=side.freeze().render;
  assert.match(observed.scope.short.text,/全图保持中性色彩，不要冷青/);assert.match(observed.scope.short.text,/复古CCD冷青/);
  const c=context();delete c.targets.A.wardrobeRev;delete c.targets.CH.rev;
  const grant={draft:'offline',epoch:1,channel:'offline',shot:'S1',shotRev:2,parent:'A',parentRev:1,card:'A-card',cardRev:1,
    wardrobeRev:null,leaf:'CH',property:'overlayMedium',option:'V05.graphite',operation:'graphite'};
  c.grants.push(grant);
  observed.incompleteGrant=resolveTechnique(c,art,{selector:'personRegion',parent:'A',leaf:'CH',option:'V05.graphite',
    property:'overlayMedium',shot:'S1',preset:'AS31'});
  const snap=makeSnapshot({kind:'generate',mode:'reference',prompt:'只参考姿态',inputs:{source:false,recipe:true,
    identity:false,decompose:false,white:true,whiteId:'otherCostume'}},[],[],DEFAULT_PREFS,[]);
  observed.pose={accepted:checkAttachments(c,[{revision:2,role:'pose',asset:'otherCostume',target:'A',shot:'S1'}],snapshotReferences(snap)),text:generationPrompt(snap)};
  assert.match(observed.pose.text,/服装与光照参考/);
  const signed=JSON.parse(readFileSync(new URL('./replay-evidence.json',import.meta.url)));
  c.shot='S2';assert.throws(()=>checkAttachments(c,c.selected,signed.cases.regions.S2.render.short.attachments),e=>{
    observed.secondShot=e.message;return e.message==='attachment-permission';
  });
  for(const s of ['S1','S2'])for(const mode of ['full','short']){
    const text=signed.cases.regions[s].render[mode].text;
    observed[s+mode]=['燕尾外套','双层袖口','胸针','折扇'].filter(x=>!text.includes(x));
    assert.equal(observed[s+mode].length,4);
  }
  observed.cameraBody=Object.values(vocabulary).filter(([owner])=>['camera_variation','female_body'].includes(owner));
  assert.deepEqual(observed.cameraBody,[]);
  observed.unsupportedOwnerRows=v.preview(look,[
    {id:'camera',owner:'camera_variation',version:'1.0.0',variable:'aspect_ratio',option:'R02',target:'frame',shot:'S1'},
    {id:'body',owner:'female_body',version:'1.0.0',variable:'base_type',option:'BT03',target:'A',shot:'S1'}]).rows;
  assert.ok(observed.unsupportedOwnerRows.every(r=>r.state==='blocked'));
  const originalDoc=readFileSync(new URL('./README.md',import.meta.url),'utf8');
  observed.reviewTracking={containsInitial:originalDoc.includes('6060588258'),containsLatest:originalDoc.includes('6060866297')};
  assert.deepEqual(observed.reviewTracking,{containsInitial:true,containsLatest:false});
  let freeText='初稿。';const changeable=new Ledger(context(),libs,active=>compile(active,freeText));
  submit(changeable,row('CS11','frame'),'accepted');
  const initial=changeable.freeze();freeText='全图保持中性色彩，不要冷青';const changed=changeable.freeze();
  observed.closure={sameRevision:initial.revision===changed.revision,differentOutput:initial.render.full.text!==changed.render.full.text};
  assert.deepEqual(observed.closure,{sameRevision:true,differentOutput:true});
  writeFileSync(process.env.PORTRAIT_RED,JSON.stringify(observed,null,2)+'\n');
});
