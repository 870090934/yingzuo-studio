import {memo,useState} from 'react';
import Markdown,{type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {DirectorMessage} from '../../shared/director-workspace';
import {AssetImage} from '../common';
import type {ReactNode} from 'react';
import {DirectorToolLog} from './DirectorBusinessCard';

function ExternalImage({src,alt}:{src?:string;alt?:string}){
 const [visible,setVisible]=useState(false);
 return src&&(visible?<img src={src} alt={alt||'回复图片'} loading="lazy" referrerPolicy="no-referrer"/>:
  <button type="button" onClick={()=>setVisible(true)}>显示外部图片{alt?' · '+alt:''}</button>);
}
const components:Components={
 a:({href,children})=>href?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
 img:({src,alt})=><ExternalImage src={typeof src==='string'?src:undefined} alt={alt}/>,
 table:({children})=><div className="director-chat-table"><table>{children}</table></div>,
};
const status={completed:'',stopped:'已停止',failed:'回复失败',interrupted:'连接已中断'};
export const DirectorChatMessage=memo(function DirectorChatMessage({message,onEdit,onRetry,onCopy,children,selectedImage,onPickImage}:{
 message:DirectorMessage;children?:ReactNode;onEdit?:()=>void;onRetry?:()=>void;onCopy:()=>void;selectedImage?:string;onPickImage?:(id:string)=>void;
}){
 return <article className="director-chat-message" data-role={message.role}>
  {message.role==='assistant'&&<small>导演</small>}
  {message.references?.length?<div className="director-chat-tags">{message.references.map(item=><span key={item.kind+item.id} title={item.description+' · '+item.revision}>@{item.name}</span>)}</div>:null}
  {message.images?.length?<div className="director-chat-thumbs">{message.images.map(image=>onPickImage?
   <button type="button" key={image.id} aria-label={'选用 '+image.name} aria-pressed={selectedImage===image.id}
    onClick={()=>onPickImage(image.id)}><AssetImage id={image.id} alt={image.name}/></button>:
   <AssetImage key={image.id} id={image.id} alt={image.name}/>)}</div>:null}
  {message.role==='assistant'?<Markdown remarkPlugins={[remarkGfm]} components={components} skipHtml
   urlTransform={url=>/^https?:\/\//i.test(url)?url:''}>{message.text}</Markdown>:<p className="director-chat-text">{message.text}</p>}
  {children}
  {message.outcome&&status[message.outcome]&&<small>{status[message.outcome]}</small>}
  {message.error&&<p className="director-chat-error">{message.error}</p>}
  {message.tools&&<DirectorToolLog tools={message.tools}/>}
  {message.budget?.providerUsage&&<small>
   用量 {message.budget.providerUsage.inputTokens.toLocaleString()} 输入
   {message.budget.providerUsage.cachedInputTokens!==undefined&&'（缓存 '+message.budget.providerUsage.cachedInputTokens.toLocaleString()+'）'}
   {' / '+message.budget.providerUsage.outputTokens.toLocaleString()+' 输出 Token'}
  </small>}
  <div className="director-chat-message-actions">
   {!!message.text&&<button type="button" onClick={onCopy}>复制</button>}
   {onEdit&&<button type="button" onClick={onEdit}>编辑</button>}
   {onRetry&&<button type="button" onClick={onRetry}>重新生成</button>}
  </div>
 </article>;
});
