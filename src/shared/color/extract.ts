import {lab} from './perceptual';
import {toHex,type Triple} from './color';
export type Region={x:number;y:number;w:number;h:number};
export const regions=['全部','高饱和','中性','暗部','亮部'] as const;
export function extractColors(data:Uint8ClampedArray,width:number,height:number,box:Region,count:number,filter:typeof regions[number]='全部'){
 if(data.length!==width*height*4||(!Number.isInteger(count)||count<3||count>24))throw Error('像素或提取数量无效');
 const cells=new Map<number,{sum:Triple;n:number}>();
 for(let y=Math.max(0,box.y|0);y<Math.min(height,box.y+box.h);y++)for(let x=Math.max(0,box.x|0);x<Math.min(width,box.x+box.w);x++){
  const i=(y*width+x)*4,a=data[i+3]/255;if(!a)continue;
  const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),s=hi?(hi-lo)/hi:0,l=(r*.213+g*.715+b*.072)/255;
  if(filter==='高饱和'&&s<.55||filter==='中性'&&s>.18||filter==='亮部'&&l<.7||filter==='暗部'&&l>.3)continue;
  const key=((r>>4)<<8)|((g>>4)<<4)|(b>>4);
  let cell=cells.get(key);if(!cell){cell={sum:[0,0,0],n:0};cells.set(key,cell);}
  cell.n+=a;cell.sum[0]+=a*r;cell.sum[1]+=a*g;cell.sum[2]+=a*b;
 }
 const points=[...cells.values()].map(c=>({value:c.sum.map(v=>v/c.n),n:c.n})).sort((a,b)=>b.n-a.n);
 if(!points.length)return [];
 const dist=(a:number[],b:number[])=>a.reduce((n,v,j)=>n+(v-b[j])**2,0);
 const samples=points.map(p=>({...p,lab:lab(p.value as Triple)}));
 const centers=[samples[0].lab];
 while(centers.length<Math.min(count,points.length)){
  let max=-1,best=samples[0];for(const p of samples){const score=p.n*Math.min(...centers.map(c=>dist(c,p.lab)));if(score>max){max=score;best=p;}}
  centers.push(best.lab);
 }
 let weights:number[]=[],means:number[][]=[];
 for(let k=0;k<10;k++){
  weights=centers.map(()=>0);const sums=centers.map(()=>[0,0,0]);
  means=centers.map(()=>[0,0,0]);
  for(const p of samples){let j=0;let min=dist(centers[0],p.lab);for(let i=1;i<centers.length;i++){const d=dist(centers[i],p.lab);if(d<min){min=d;j=i;}}
   weights[j]+=p.n;p.lab.forEach((v,i)=>sums[j][i]+=v*p.n);p.value.forEach((v,i)=>means[j][i]+=v*p.n);}
  sums.forEach((v,i)=>{if(weights[i])centers[i]=v.map(n=>n/weights[i]) as Triple;});
 }
 return means.map((v,i)=>({hex:toHex(v.map(x=>Math.round(weights[i]?x/weights[i]:0)) as Triple),weight:weights[i]})).filter(c=>c.weight).sort((a,b)=>b.weight-a.weight);
}
