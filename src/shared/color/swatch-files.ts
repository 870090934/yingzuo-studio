import {palette,swatch,toHex,type Triple,type Color} from './color';
import {parseImport,type ImportResult} from './import';
export async function readPaletteFile(file:File):Promise<ImportResult>{
 const ext=file.name.split('.').at(-1)?.toLowerCase();if(file.size>2*1024*1024)throw Error('色板文件超过 2 MiB');
 if(!['ase','aco','gpl'].includes(ext??''))return parseImport(await file.text());
 const colors:Color[]=[],errors:string[]=[];
 const add=(rgb:Triple,name='')=>{if(colors.length>=24)throw Error('色板超过 24 色，请拆分');colors.push({...swatch(toHex(rgb)),name});};
 if(ext==='gpl'){
  const lines=(await file.text()).split(/\r?\n/);if(lines.shift()?.trim()!=='GIMP Palette')throw Error('GPL 文件头无效');
  for(const row of lines){if(!row.trim()||/^(#|Name:|Columns:)/i.test(row))continue;const m=/^\s*(\d+)\s+(\d+)\s+(\d+)\s*(.*)$/.exec(row);if(!m){errors.push(row);continue;}add(m.slice(1,4).map(Number) as Triple,m[4]);}
 }else{
  const buf=await file.arrayBuffer(),d=new DataView(buf),ascii=(off:number,n:number)=>new TextDecoder('ascii').decode(buf.slice(off,off+n));
  if(ext==='ase'){
   if(ascii(0,4)!=='ASEF'||d.getUint16(4)!==1)throw Error('ASE 文件头无效');
   let off=12;for(let i=0;i<d.getUint32(8);i++){const type=d.getUint16(off),length=d.getUint32(off+2),end=off+6+length;off+=6;if(end>buf.byteLength)throw Error('ASE 数据不完整');
    if(type===1){const n=d.getUint16(off),idx=off+2+2*n,space=ascii(idx,4).trim();if(space==='RGB'){const name=new TextDecoder('utf-16be').decode(buf.slice(off+2,idx-2));add([0,1,2].map(k=>Math.round(d.getFloat32(idx+4+k*4)*255)) as Triple,name);}else errors.push(space+' 未提供 ICC，跳过');}off=end;}
  }else{
   let off=0;while(off<d.byteLength){const version=d.getUint16(off),n=d.getUint16(off+2);if(version!==1&&version!==2)throw Error('未知 ACO 版本');if(version===2){colors.length=0;errors.length=0;}off+=4;
    for(let i=0;i<n;i++){const space=d.getUint16(off),channels=[2,4,6].map(delta=>Math.round(255*d.getUint16(off+delta)/65535)) as Triple;off+=10;let name='';
     if(version===2){const len=d.getUint32(off);off+=4;name=new TextDecoder('utf-16be').decode(buf.slice(off,off+Math.max(0,len-1)*2));off+=len*2;}
     if(space===0)add(channels,name);else errors.push('ACO 非 RGB 色域 '+space+'，缺少转换配置');}}
  }
 }
 return {palettes:colors.length?[palette(colors,file.name)]:[],errors};
}
