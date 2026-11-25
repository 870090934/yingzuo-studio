import {cleanOverlay,DEFAULT_OVERLAY,normalizedPosition,overlayGeometry,type OverlayPatch,type OverlayState} from '../shared/overlay';
type Rpc=(op:string,args?:Record<string,unknown>)=>Promise<any>;
const STALE='扩展已更新，请刷新当前网页后重新打开映作';
export class FloatingWorkbench{
 private state=cleanOverlay(DEFAULT_OVERLAY);
 private launcher:HTMLButtonElement;
 private panel:HTMLDivElement;
 private dragHandle:HTMLButtonElement;
 private layoutButton:HTMLButtonElement;
 private iframe?:HTMLIFrameElement;
 get workbenchAvailable(){return Boolean(this.iframe);}
 private opening?:Promise<void>;
 private capturing=false;
 private previewing=false;
 private frameVisible=false;
 private pending=0;
 private deferred?:OverlayState;
 private interaction=0;
 private suppressClickUntil=0;
 private dragging?:{kind:'launcher'|'panel';pointerId:number;x:number;y:number;left:number;top:number;moved:boolean;handle:HTMLElement};
 private extensionOrigin=chrome.runtime.getURL('').replace(/\/$/,'');
 constructor(private root:ShadowRoot,private rpc:Rpc,private toast:(message:string)=>void,private onShow:()=>void){
  const style=document.createElement('style');style.textContent=`[hidden]{display:none!important}.launcher{position:fixed;width:56px;height:56px;border:1px solid #ffffffb3;border-radius:19px;background:#ef386b;color:#fff;box-shadow:0 6px 22px #8c294a40;pointer-events:auto;touch-action:none;cursor:grab;font:700 22px 'Microsoft YaHei',sans-serif;user-select:none}.launcher:focus-visible,.drag-handle:focus-visible,.panel-minimize:focus-visible{outline:3px solid #9e6685;outline-offset:3px}.launcher:active,.drag-handle:active{cursor:grabbing}.floating-panel{position:fixed;display:flex;flex-direction:column;overflow:hidden;border:1px solid #e9ded7;border-radius:18px;background:#faf7f4;box-shadow:0 12px 50px #24112430;pointer-events:auto;z-index:1}.panel-bar{display:flex;align-items:center;min-height:32px;height:32px;flex:none;background:#faf6f2;border-bottom:1px solid #eee3dc;padding:0 7px 0 10px;gap:6px}.drag-handle{display:flex;align-items:center;gap:7px;flex:1;min-width:0;height:100%;border:0;background:transparent;color:#9b8575;cursor:grab;touch-action:none;text-align:left;user-select:none;font:11px 'Microsoft YaHei',sans-serif}.drag-handle small{margin-left:auto;font-size:10px;color:#b7a596}.panel-minimize{width:26px;height:25px;border:0;background:#f1e9e3;color:#856b59;border-radius:7px;font:20px/20px sans-serif;cursor:pointer}.floating-panel .frame{position:static;display:block;flex:1;min-height:0;width:100%;height:calc(100% - 32px);border:0;border-radius:0;background:#fff;box-shadow:none;pointer-events:auto}.floating-panel.dragging .frame{pointer-events:none}.launcher.dragging{cursor:grabbing}`;root.append(style);
  this.launcher=document.createElement('button');this.launcher.type='button';this.launcher.className='launcher';this.launcher.textContent='映';this.launcher.title='打开映作 · 拖动可移动';this.launcher.setAttribute('aria-label','打开映作工作台（可拖动）');this.launcher.hidden=true;
  this.panel=document.createElement('div');this.panel.className='floating-panel';this.panel.hidden=true;
  const bar=document.createElement('div');bar.className='panel-bar';this.dragHandle=document.createElement('button');this.dragHandle.type='button';this.dragHandle.className='drag-handle';
  // Host pages may enforce Trusted Types. Build nodes without an HTML string sink.
  const grip=document.createElement('span');grip.setAttribute('aria-hidden','true');grip.textContent='⠿';const title=document.createElement('span');title.textContent='映作工作台';const hint=document.createElement('small');hint.textContent='拖动移动';this.dragHandle.append(grip,title,hint);this.dragHandle.setAttribute('aria-label','移动映作工作台，方向键也可移动');
  this.layoutButton=document.createElement('button');this.layoutButton.type='button';this.layoutButton.className='panel-layout';this.layoutButton.onclick=()=>this.toggleLayout();
  const layoutStyle=document.createElement('style');layoutStyle.textContent='.panel-layout{flex:none;height:25px;padding:0 9px;border:1px solid #ead1d8;border-radius:7px;background:#fff2f6;color:#a04865;font:11px "Microsoft YaHei",sans-serif;cursor:pointer;white-space:nowrap}.panel-layout:focus-visible{outline:3px solid #9e6685;outline-offset:2px}';root.append(layoutStyle);
  const minimize=document.createElement('button');minimize.type='button';minimize.className='panel-minimize';minimize.textContent='−';minimize.title='最小化为悬浮按钮（任务继续运行）';minimize.setAttribute('aria-label',minimize.title);minimize.onclick=()=>this.minimize();bar.append(this.dragHandle,this.layoutButton,minimize);this.panel.append(bar);root.append(this.panel,this.launcher);
  this.launcher.onclick=e=>{if(e.detail>0&&performance.now()<this.suppressClickUntil){e.preventDefault();return;}void this.rpc('content.showStudio').catch(error=>this.toast(error.message));};
  this.enableDrag(this.launcher,'launcher');this.enableDrag(this.dragHandle,'panel');
  window.addEventListener('pointermove',e=>this.drag(e),true);window.addEventListener('pointerup',e=>this.endDrag(e),true);window.addEventListener('pointercancel',e=>this.endDrag(e),true);
  window.addEventListener('resize',()=>this.render());
  document.addEventListener('visibilitychange',()=>this.render());
  window.addEventListener('message',e=>{
   // Presentation-only channel. Never forward RPC, tokens, prompts or model actions through the webpage.
   if(e.source!==this.iframe?.contentWindow||e.origin!==this.extensionOrigin||e.data?.portraitStudioOverlay!==1)return;
   if(e.data.action==='minimize')this.minimize();
   if(e.data.action==='preview-open'||e.data.action==='preview-close'){this.previewing=e.data.action==='preview-open';this.render();}
  });
 }
 apply(value:OverlayState|undefined,token?:string){if(!value||value.revision<this.state.revision)return;if(this.pending){if(!this.deferred||value.revision>=this.deferred.revision)this.deferred=value;return;}this.state=cleanOverlay(value);this.render(token);}
 show(token?:string,overlay?:OverlayState){
  if(overlay){this.apply(overlay,token);return;}this.state={...this.state,enabled:true,mode:'expanded'};this.onShow();this.render(token);
  if(!token)void this.persist({enabled:true,mode:'expanded'});
 }
 minimize(){this.state={...this.state,enabled:true,mode:'minimized'};this.render();void this.persist({enabled:true,mode:'minimized'});}
 private toggleLayout(){const layout=this.state.layout==='wide'?'compact':'wide';this.state={...this.state,layout};this.render();void this.persist({layout});}
 setCapturing(value:boolean){this.capturing=value;this.render();}
 private message(action:'resume'|'suspend'){this.iframe?.contentWindow?.postMessage({portraitStudioOverlay:1,action},this.extensionOrigin);}
 private render(token?:string){
  for(const [kind,element] of [['launcher',this.launcher],['panel',this.panel]] as const){const g=kind==='panel'&&this.previewing?{left:8,top:8,width:Math.max(1,innerWidth-16),height:Math.max(1,innerHeight-16)}:overlayGeometry(kind,this.state[kind],innerWidth,innerHeight,this.state.layout);Object.assign(element.style,{left:`${g.left}px`,top:`${g.top}px`,width:`${g.width}px`,height:`${g.height}px`});}
  this.layoutButton.disabled=this.previewing;this.dragHandle.disabled=this.previewing;
  this.layoutButton.textContent=this.state.layout==='wide'?'紧凑模式':'三栏展开';this.layoutButton.title=this.state.layout==='wide'?'切回紧凑悬浮面板':'恢复原来的三栏界面';this.layoutButton.setAttribute('aria-label',this.layoutButton.title);this.layoutButton.setAttribute('aria-pressed',String(this.state.layout==='wide'));
  const visible=this.state.enabled&&!this.capturing&&!document.hidden;
  this.launcher.hidden=!visible||this.state.mode!=='minimized';this.panel.hidden=!visible||this.state.mode!=='expanded';
  const nextVisible=!this.panel.hidden;
  if(this.iframe){this.iframe.hidden=!nextVisible;if(this.frameVisible!==nextVisible)this.message(nextVisible?'resume':'suspend');}
  this.frameVisible=nextVisible;
  if(nextVisible){this.onShow();void this.ensureFrame(token).catch(()=>this.toast(STALE));}
 }
 private async ensureFrame(token?:string):Promise<void>{
  if(this.iframe)return Promise.resolve();if(this.opening)return this.opening;
  const create=(access:string)=>{const iframe=document.createElement('iframe');iframe.className='frame';iframe.src=chrome.runtime.getURL(`index.html?embedded=1&token=${encodeURIComponent(access)}`);iframe.title='人物卡创作工作台';iframe.allow='clipboard-read; clipboard-write';iframe.hidden=this.panel.hidden;iframe.addEventListener('load',()=>this.message(this.panel.hidden?'suspend':'resume'));this.iframe=iframe;this.panel.append(iframe);};
  if(token){create(token);return Promise.resolve();}
  this.opening=this.rpc('content.open').then(result=>{create(result.token);}).finally(()=>{this.opening=undefined;});return this.opening;
 }
 private async persist(patch:OverlayPatch){
  const interaction=++this.interaction;this.pending++;
  try{const result=await this.rpc('content.overlay',{patch});if(interaction===this.interaction&&result?.mode)this.state=cleanOverlay(result);}
  catch{this.toast(STALE);}finally{this.pending--;if(interaction===this.interaction)this.render();if(!this.pending&&this.deferred){const next=this.deferred;this.deferred=undefined;this.apply(next);}}
 }
 private enableDrag(handle:HTMLElement,kind:'launcher'|'panel'){
  handle.addEventListener('pointerdown',e=>{if(e.button!==0||(kind==='panel'&&this.previewing))return;const g=overlayGeometry(kind,this.state[kind],innerWidth,innerHeight,this.state.layout);this.dragging={kind,pointerId:e.pointerId,x:e.clientX,y:e.clientY,left:g.left,top:g.top,moved:false,handle};try{handle.setPointerCapture(e.pointerId);}catch{}e.preventDefault();});
  handle.addEventListener('lostpointercapture',e=>this.endDrag(e as PointerEvent));
  handle.addEventListener('keydown',e=>{const step:{[key:string]:[number,number]}={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};if(!step[e.key])return;e.preventDefault();const g=overlayGeometry(kind,this.state[kind],innerWidth,innerHeight,this.state.layout),[dx,dy]=step[e.key];const position=normalizedPosition(kind,g.left+dx,g.top+dy,innerWidth,innerHeight,this.state.layout);this.state={...this.state,[kind]:position};this.render();void this.persist({[kind]:position});});
 }
 private drag(e:PointerEvent){
  const d=this.dragging;if(!d||e.pointerId!==d.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!d.moved&&Math.hypot(dx,dy)<5)return;
  d.moved=true;e.preventDefault();this.state={...this.state,[d.kind]:normalizedPosition(d.kind,d.left+dx,d.top+dy,innerWidth,innerHeight,this.state.layout)};this.panel.classList.add('dragging');this.launcher.classList.add('dragging');this.render();
 }
 private endDrag(e:PointerEvent){
  const d=this.dragging;if(!d||e.pointerId!==d.pointerId)return;this.dragging=undefined;try{d.handle.releasePointerCapture(e.pointerId);}catch{}this.panel.classList.remove('dragging');this.launcher.classList.remove('dragging');
  if(d.moved){this.suppressClickUntil=performance.now()+500;void this.persist({[d.kind]:this.state[d.kind]});}
 }
}
