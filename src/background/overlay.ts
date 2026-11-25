import {cleanOverlay,type OverlayState,type OverlayPatch} from '../shared/overlay';
type StorageArea={get:(key:string)=>Promise<Record<string,any>>;set:(value:Record<string,unknown>)=>Promise<unknown>};
// Session state is per browser window. Only the last visual preferences survive a restart.
export class OverlayStateStore{
 private pending:Promise<unknown>=Promise.resolve();
 constructor(private local:StorageArea,private session:StorageArea){}
 get(windowId=0):Promise<OverlayState>{
  const run=this.pending.then(()=>this.read(windowId,true));this.pending=run.catch(()=>{});return run;
 }
 private async read(windowId:number,initialize=false){const key=`overlay-window-${windowId}`;const saved=(await this.session.get(key))[key];const state=cleanOverlay(saved??(await this.local.get('overlayLayout')).overlayLayout);if(saved===undefined&&initialize)await this.session.set({[key]:state});return state;}
 update(windowId:number,patch:OverlayPatch):Promise<OverlayState>{
  const run=this.pending.then(async()=>{
   if(patch.mode!==undefined&&!['expanded','minimized'].includes(patch.mode))throw new Error('悬浮窗状态无效');
   if(patch.layout!==undefined&&!['compact','wide'].includes(patch.layout))throw new Error('工作台布局无效');
   for(const p of [patch.launcher,patch.panel])if(p!==undefined&&(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new Error('悬浮窗位置无效');
   const current=await this.read(windowId),state=cleanOverlay({...current,...patch,revision:Math.max(Date.now(),current.revision+1)});
   await this.session.set({[`overlay-window-${windowId}`]:state});await this.local.set({overlayLayout:state});return state;
  });this.pending=run.catch(()=>{});return run;
 }
}
