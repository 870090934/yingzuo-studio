(()=>{
 const all=(s)=>Array.from(document.querySelectorAll(s));
 function scope(which){for(const e of all('[data-mode]'))e.hidden=e.dataset.mode!==which;for(const b of all('[data-scope]')){b.classList.toggle('on',b.dataset.scope===which);b.setAttribute('aria-pressed',String(b.dataset.scope===which))}}
 for(const b of all('[data-scope]'))b.onclick=()=>scope(b.dataset.scope);scope('shot');
 const labels={'line-study':'线稿槽','study':'白模槽','split':'拆解槽'};
 function select(k){for(const e of all('[data-result]'))e.hidden=e.dataset.result!==k;for(const b of all('[data-key]')){b.classList.toggle('active',b.dataset.key===k);b.setAttribute('aria-pressed',String(b.dataset.key===k))}const hint=document.querySelector('#dest .check small');if(hint)hint.textContent=labels[k]+' · 不自动参与发送';}
 for(const b of all('[data-key]'))b.onclick=()=>select(b.dataset.key);select('line-study');
 const dlg=document.getElementById('inspect');if(dlg){document.getElementById('closeInspect').onclick=()=>dlg.close();const trigger=all('.btn').find(b=>b.textContent==='放大检视');trigger.onclick=()=>{const box=document.getElementById('inspected');box.replaceChildren(document.querySelector('.resultState:not([hidden]) .resultview').cloneNode(true));dlg.showModal()};}
})();
(()=>{
 const gallery=document.querySelector('.gallery');if(!gallery)return;
 const q=s=>document.querySelector(s),buttons=[...document.querySelectorAll('.btn')],button=text=>buttons.find(x=>x.textContent===text);
 const states={'line-study':[true,false,false],study:[false,false,false],split:[false,false,false]},inputs=[...document.querySelectorAll('#dest input')];let last='line-study';
 for(const b of gallery.querySelectorAll('[data-key]'))b.addEventListener('click',()=>{states[last]=inputs.map(x=>x.checked);last=b.dataset.key;inputs.forEach((x,i)=>x.checked=states[last][i]);});
 const trace=q('#trace'),review=q('#review');button('查看提示词').onclick=()=>{
 let sections=[['原始反推指令','原记录未包含此段'],['实际发送的模型提示词','原记录未包含此段'],['返回的可选描述',last==='line-study'?q('[data-result="line-study"] .resultdesc p').textContent:'该记录没有文字轨']];
 q('#traces').replaceChildren(...sections.map(([k,v])=>{let e=document.createElement('p'),b=document.createElement('b');b.textContent=k;e.append(b,document.createElement('br'),v);return e}));trace.showModal()};q('#closeTrace').onclick=()=>trace.close();
 button('预览所选处置').onclick=()=>{let a=inputs.filter(x=>x.checked).map(x=>x.parentElement.childNodes[1].textContent.trim());q('#selectionSummary').textContent=a.length?a.join('　／　'):'未选择处置';review.showModal()};q('#closeReview').onclick=()=>review.close();
})();

(()=>{
 const q=s=>document.querySelector(s);if(!q('.r10'))return;
 let stage=0;const specs=[['核对主样片','当前主样片','主样片'],['画面结构观察','同轮主样片','观察答复'],['解析分项结果','观察答复','prompt / sections']];
 const openStage=i=>{stage=i;const a=specs[i]||['新阶段','',''];['#stageName','#stageIn','#stageOut'].forEach((k,j)=>q(k).value=a[j]);q('#stageEdit').showModal()};
 q('.pipeline').addEventListener('click',e=>{const b=e.target.closest('[data-stage]');if(b)openStage(Number(b.dataset.stage))});
 [...document.querySelectorAll('.btn')].find(x=>x.textContent==='增添阶段').onclick=()=>openStage(specs.length);
 q('#keepStage').onclick=()=>{const a=['#stageName','#stageIn','#stageOut'].map(k=>q(k).value.trim());if(a.some(x=>!x))return;specs[stage]=a;let b=q('[data-stage="'+stage+'"]');if(!b){b=document.createElement('button');b.className='node';b.dataset.stage=stage;b.innerHTML='<small></small><b></b>';q('.pipeline').append(b)}b.querySelector('b').textContent=a[0];b.querySelector('small').textContent='阶段 '+String(stage+1).padStart(2,'0');q('#stageEdit').close()};
 q('#routeMode').onchange=e=>q('#routeModelRow').hidden=e.target.selectedIndex===0;
 const initial={prompt:'string',sections:[{label:'string',value:'string'}],variant:'string?'};let protocol=JSON.stringify(initial,null,2);
 q('#protocolEdit').onclick=()=>{q('#protocol').value=protocol;q('#protoStatus').textContent='';q('#protocolDlg').showModal()};q('#keepProtocol').onclick=()=>{try{const x=JSON.parse(q('#protocol').value);if(x.prompt!=='string'||x.sections?.[0]?.label!=='string'||x.sections?.[0]?.value!=='string'||(x.variant!==undefined&&x.variant!=='string?'))throw Error();protocol=q('#protocol').value;q('#protoStatus').textContent='本地结构校验通过'}catch{q('#protoStatus').textContent='请核对 prompt、sections 与 variant 的类型'}};
 for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
})();

