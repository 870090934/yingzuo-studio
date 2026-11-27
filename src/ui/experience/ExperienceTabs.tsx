import {useId,useRef,type ReactNode} from 'react';

export function ExperienceTabs<Id extends string>({label,tabs,value,onChange}:{
  label:string;
  tabs:readonly {id:Id;label:string;content:ReactNode}[];
  value:Id;
  onChange:(value:Id)=>void;
}) {
  const id=useId();
  const buttons=useRef<Array<HTMLButtonElement|null>>([]);
  return <>
    <div className="yz-x-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab,index)=><button key={tab.id} ref={element=>{buttons.current[index]=element;}}
        type="button" role="tab" id={id+'-tab-'+tab.id} aria-controls={id+'-panel-'+tab.id}
        aria-selected={value===tab.id} tabIndex={value===tab.id?0:-1} onClick={()=>onChange(tab.id)}
        onKeyDown={event=>{
          const last=tabs.length-1;
          let next=index;
          switch(event.key){
            case 'ArrowLeft': next=index===0?last:index-1;break;
            case 'ArrowRight': next=index===last?0:index+1;break;
            case 'Home': next=0;break;
            case 'End': next=last;break;
            default: return;
          }
          event.preventDefault();
          onChange(tabs[next].id);
          buttons.current[next]?.focus();
        }}>{tab.label}</button>)}
    </div>
    {tabs.map(tab=><section key={tab.id} role="tabpanel" id={id+'-panel-'+tab.id}
      aria-labelledby={id+'-tab-'+tab.id} hidden={tab.id!==value}>{tab.content}</section>)}
  </>;
}
