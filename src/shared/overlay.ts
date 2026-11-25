export type OverlayPoint={x:number;y:number};
export type OverlayLayout='compact'|'wide';
export type OverlayState={enabled:boolean;mode:'expanded'|'minimized';layout:OverlayLayout;launcher:OverlayPoint;panel:OverlayPoint;revision:number};
export type OverlayPatch=Partial<Omit<OverlayState,'revision'>>;
export const DEFAULT_OVERLAY:OverlayState={enabled:false,mode:'minimized',layout:'compact',launcher:{x:1,y:.3},panel:{x:1,y:.1},revision:0};
const fraction=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;
export function cleanOverlay(value:Partial<OverlayState>|undefined):OverlayState{
 const point=(v:OverlayPoint|undefined,fallback:OverlayPoint)=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)?{x:fraction(v.x),y:fraction(v.y)}:{...fallback};
 return {enabled:value?.enabled===true,mode:value?.mode==='expanded'?'expanded':'minimized',layout:value?.layout==='wide'?'wide':'compact',launcher:point(value?.launcher,DEFAULT_OVERLAY.launcher),panel:point(value?.panel,DEFAULT_OVERLAY.panel),revision:Number.isFinite(value?.revision)?value!.revision!:0};
}
export function overlayGeometry(kind:'launcher'|'panel',position:OverlayPoint,viewportWidth:number,viewportHeight:number,layout:OverlayLayout='compact'){
 const width=Math.max(1,Math.min(kind==='launcher'?56:layout==='wide'?1100:440,viewportWidth-16)),height=Math.max(1,Math.min(kind==='launcher'?56:layout==='wide'?Math.round(viewportHeight*.92):800,viewportHeight-16));
 return {left:8+fraction(position.x)*Math.max(0,viewportWidth-width-16),top:8+fraction(position.y)*Math.max(0,viewportHeight-height-16),width,height};
}
export function normalizedPosition(kind:'launcher'|'panel',left:number,top:number,width:number,height:number,layout:OverlayLayout='compact'):OverlayPoint{
 const box=overlayGeometry(kind,{x:0,y:0},width,height,layout);
 return {x:fraction((left-8)/Math.max(1,width-box.width-16)),y:fraction((top-8)/Math.max(1,height-box.height-16))};
}
