import {createHash, randomUUID} from 'node:crypto';

export function digest(value) {
  const canonical = item => {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.keys(item).sort().map(k => [k, canonical(item[k])]));
    }
    return item;
  };
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
const copy = structuredClone;
const requireThat = (condition, message) => { if (!condition) throw Error(message); };
const entryKey = r => JSON.stringify([r.shot, r.target, r.property]);

// This is a closed, host-owned semantic inventory for the replay, not a preset catalog.
// Shared claims describe the rendered meaning, including side effects of indivisible prose.
export const vocabulary = {
  LS04: ['lighting','LS','lamp.source',['flash'],'lamp'],
  HI06: ['image_quality','highlights','sensor.highlights',['highlights','flash'],'frame'],
  HI05: ['image_quality','highlights','sensor.highlights',['highlights'],'frame'],
  SE03: ['image_quality','sensor','sensor.medium',['sensor'],'frame'],
  CS11: ['image_quality','color_science','camera.science',['output.hue'],'frame'],
  CG02: ['image_quality','grading','grade.shadow',['grade.shadow','output.hue'],'frame'],
  PP07: ['image_quality','post','image.retouch',['retouch','appearance.makeup'],'frame'],
  TX02: ['skin_surface','texture','skin.microtexture',['texture'],'person'],
  MK05: ['skin_surface','makeup','makeup.finish',['appearance.makeup'],'person'],
  PC_F02_TONAL_BLUE_VIOLET_PINK: ['photographic_color','PC_F02_TONAL','grade.palette',['output.hue','grade.shadow'],'frame'],
  PC_A01_HUE_BIAS_ROSE: ['photographic_color','PC_A01_HUE_BIAS','grade.hueBias',['output.hue'],'frame'],
  PC_H01_SKIN_POLICY_BASE: ['photographic_color','PC_H01_SKIN_POLICY','grade.protectSkin',['baseSkin.protection'],'person'],
};

// scope is the effect footprint, distinct from the address of the owner (e.g. a lamp).
function overlaps(a,b) { return a.includes('*') || b.includes('*') || a.some(x=>b.includes(x)); }
function intersects(a,b) { return a.claims.some(k=>b.claims.includes(k)) && overlaps(a.scope,b.scope); }

export function resolveOption(ctx, libs, proposal) {
  const {owner,version,variable,option,target,shot} = proposal;
  const item = Object.hasOwn(vocabulary,option) && vocabulary[option];
  const library = libs[owner], module = ctx.modules[owner], node = ctx.targets[target];
  requireThat(library && module && version===library.version && version===module.version,'module-version');
  requireThat(item && item[0]===owner && item[1]===variable &&
    library.variables.find(v=>v.id===variable)?.options.some(o=>o.id===option),'owner-option');
  requireThat(shot===ctx.shot && node?.kind===item[4] && node.shot===shot,'target-binding');
  requireThat(node.scope?.length,'unknown-footprint');
  const row={...proposal,property:item[2],claims:item[3],scope:node.scope};
  requireThat(!ctx.locks.some(lock=>intersects(lock,row)),'protected-or-locked');
  return row;
}

// A research selector locates an existing leaf. It never expands an option's targetTypes.
export function resolveTechnique(ctx, art, {selector,parent,leaf,option,property,shot,preset}) {
  const o=art.options.find(x=>x.id===option);
  requireThat(o && o.typedMeaning.owner==='ArtStyle' && o.typedMeaning.property===property,'unreviewed-option-property');
  const p=ctx.targets[parent], child=ctx.targets[leaf];
  const requiredParent={personRegion:'person',objectRegion:'object'}[selector];
  requireThat(requiredParent && p?.kind===requiredParent && child?.parent===parent &&
    child.kind==='leaf' && child.shot===shot && p.shot===shot && shot===ctx.shot,'leaf-binding');
  const hostType=requiredParent==='person'?'personRegion':'object';
  requireThat(o.typedMeaning.targetTypes.includes(hostType),'unsupported-target-type');
  const source=art.presets.find(p=>p.presetId===preset);
  requireThat(source && [...source.editableOptionIds??[],...source.selections.map(s=>s.optionId)].includes(option),'unsupported-source');
  requireThat(!source.selectionRules?.some(r=>r.optionId===option && r.editability==='fixed-preserve' &&
    r.requiresExistingMedium!==p.existingBaseMedium),'preserve-only');
  const binding={draft:ctx.draftId,epoch:ctx.epoch,channel:ctx.channel,shot,shotRev:ctx.shotRev,parent,parentRev:p.rev,
    card:p.card??null,cardRev:p.cardRev??null,wardrobeRev:p.wardrobeRev??null,leaf,leafRev:child.rev,property,option,
    operation:o.requiresContext?.requiredValues.operation??null};
  if(requiredParent==='person'){
    requireThat(p.card && p.cardRev && ctx.grants.some(g=>digest(g)===digest(binding)),'leaf-grant');
  }
  requireThat(!ctx.locks.some(l=>intersects(l,{claims:[property],scope:[parent,leaf]})),'protected-or-locked');
  return {hostType,binding};
}

// Simulates one serializable transaction domain. Callers only send preview IDs and row IDs.
export class Ledger {
  constructor(context, libs, compile) {
    this.ctx=copy(context); this.libs=libs; this.compile=compile;
    this.values={}; this.generations={}; this.serial=0; this.previews=new Map(); this.requests=new Map();
  }
  basis() {return digest([this.ctx,this.serial]);}
  preview(look, proposals) {
    const rows=proposals.map(p=>{
      const name=p.id;
      try {
        const row=resolveOption(this.ctx,this.libs,p);
        const before=copy(this.values[entryKey(row)]??null);
        const unchanged=before?.option===row.option && before.confirmedContext===digest(this.ctx);
        return {...row,before,state:unchanged?'unchanged':'eligible'};
      } catch(e) {return {id:name,state:'blocked',reason:e.message};}
    });
    requireThat(new Set(rows.map(r=>r.id)).size===rows.length,'duplicate-row');
    const result={id:randomUUID(),look:copy(look),basis:this.basis(),rows};
    // Include conflicts with existing effective keys as well as other proposals.
    result.conflicts=[];
    for(const [i,a] of rows.entries()){
      if(a.state!=='eligible')continue;
      for(const b of [...rows.slice(i+1).filter(r=>r.state==='eligible'),...Object.values(this.values)]){
        if(a.shot===b.shot && intersects(a,b) && (a.id!==b.id || a.option!==b.option))
          result.conflicts.push([a.id,b.id]);
      }
    }
    this.previews.set(result.id,copy(result));
    return result;
  }
  once(id,payload,fn) {
    requireThat(typeof id==='string' && id.length>0,'request-id');
    const hash=digest(payload), cached=this.requests.get(id);
    if(cached){requireThat(cached.hash===hash,'request-reuse');return copy(cached.receipt);}
    const receipt=fn();
    this.requests.set(id,{hash,receipt:copy(receipt)});return copy(receipt);
  }
  apply(previewId, ids, request) {
    return this.once(request,['apply',previewId,ids],()=>{
      const p=this.previews.get(previewId);
      requireThat(p && p.basis===this.basis(),'stale-preview');
      requireThat(ids.length && new Set(ids).size===ids.length,'selection');
      const next=copy(this.values), changes=[];
      for(const id of ids){
        const r=p.rows.find(x=>x.id===id);
        requireThat(r?.state==='eligible','blocked-selection');
        resolveOption(this.ctx,this.libs,r);
        const key=entryKey(r);
        requireThat(!changes.some(c=>c.key===key),'choose-one');
        const {before,state,...value}=r;
        next[key]={...value,look:p.look,confirmedContext:digest(this.ctx)};
        changes.push({key,before,after:next[key],generation:(this.generations[key]??0)+1});
      }
      const active=Object.values(next);
      for(const [i,a] of active.entries()) for(const b of active.slice(i+1)){
        requireThat(a.shot!==b.shot || !intersects(a,b),'semantic-conflict');
      }
      this.compile(active); // preflight both modes before committing any change
      this.values=next;
      for(const c of changes)this.generations[c.key]=c.generation;
      return {op:'apply',context:digest(this.ctx),look:p.look,changes,revision:++this.serial};
    });
  }
  undo(original,request) {
    return this.once(request,['undo',original],()=>{
      const r=this.requests.get(original)?.receipt;
      requireThat(r?.op==='apply' && r.context===digest(this.ctx),'stale-context');
      requireThat(r.changes.every(c=>this.generations[c.key]===c.generation),'stale-generation');
      for(const c of r.changes){
        if(c.before)this.values[c.key]=copy(c.before);else delete this.values[c.key];
        this.generations[c.key]++;
      }
      return {op:'undo',original,revision:++this.serial,keys:r.changes.map(c=>c.key)};
    });
  }
  freeze() {
    const active=Object.values(this.values);
    for(const r of active){
      requireThat(r.confirmedContext===digest(this.ctx),'reconfirm-context');
      resolveOption(this.ctx,this.libs,r);
    }
    const render=this.compile(active);
    for(const view of [render.full,render.short]){
      checkAttachments(this.ctx,this.ctx.selected,view.attachments);
      for(const [card,ids] of view.roles){
        requireThat(digest(ids)===digest(this.ctx.selected.filter(r=>r.role==='identity' && r.card===card).map(r=>r.asset)),
          'reference-person');
      }
    }
    return copy({schema:2,required:['portrait-look.r02'],context:this.ctx.draftId,shot:this.ctx.shot,
      modules:this.ctx.modules,subjects:Object.entries(this.ctx.targets).filter(([,n])=>n.kind==='person'),
      shotRev:this.ctx.shotRev,channel:this.ctx.channel,contextEpoch:this.ctx.epoch,
      references:this.ctx.selected,revision:this.serial,active,render});
  }
}

export function readHistory(record,capabilities) {
  if(!Object.hasOwn(record,'schema') && !Object.hasOwn(record,'required'))return 'legacy-reader';
  if(record.schema!==2 || !Array.isArray(record.required) || !record.required.includes('portrait-look.r02') ||
     record.required.some(x=>!capabilities.includes(x)))return 'opaque-readonly';
  return 'frozen-readonly';
}

// Compare the host's explicit attachment plan with the real snapshot's ordered IDs.
export function checkAttachments(ctx, selected, actual) {
  requireThat(digest(selected.map(x=>x.asset))===digest(actual),'attachment-order');
  for(const ref of selected) {
    const asset=ctx.assets[ref.asset];
    requireThat(asset && asset.revision===ref.revision && ref.shot===ctx.shot &&
      asset.uses.some(u=>u.channel===ctx.channel && u.role===ref.role && u.target===ref.target),'attachment-permission');
    if(ref.role==='identity'){
      const person=ctx.targets[ref.target];
      requireThat(person?.kind==='person' && person.shot===ctx.shot && person.card===ref.card &&
        person.cardRev===ref.cardRev && asset.card===ref.card,'reference-person');
    }
  }
  return copy(selected);
}
