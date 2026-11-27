const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const compact = matchMedia('(max-width: 1179px)');
const stackProfessional = matchMedia('(max-width: 760px)');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const panes = [
  ['director', '导演', '会话', '结构化建议'],
  ['references', '参考素材', '来源与分类', '素材详情'],
  ['config', '专业配置', '模块', '参数与说明'],
  ['editor', '创作编辑', '正文导航', '执行预览'],
  ['works', '作品与任务', '作品导航', '冻结详情'],
];
const names = Object.fromEntries(panes.map(([id, name]) => [id, name]));
const pageNames = {workbench:'工作台', libraries:'专业库', characters:'人物卡', assets:'我的资产'};
const desk = $('#desk');
const panelMap = new Map();
const histories = {libraries:'', characters:'', assets:''};
const layouts = new Map();
const titles = ['窗侧肖像', '侧转中景', '眼神特写'];
const fixedWeights = [1.03,1.02,1,1.38,1.12];
const state = {page:'workbench', layout:'standard', space:'director', mode:'single', shot:0, opener:undefined, originSpace:undefined};
const stores = {
  director: {left:'当前会话', right:'建议仅供预览，采用由真实宿主确认。'},
  references: {left:'内置 · 我的 · 外部', right:'浏览、加入参考、参与发送分别确认。'},
  config: {left:'镜头、光影、摄影色彩', right:'采用后的值、锁与冲突由真实配置器提供。'},
  editor: {left:'原稿 · 手写正文 · 专业块', right:'本地试算、冻结选图、通道证据分别展示。'},
  works: {left:'最近作品 · 任务', right:'归档选图可查看，原通道证据待接入。'},
};
const catalogs = {
  libraries: [['镜头方案', '摄影模块 · 示例'], ['光影方案', '摄影模块 · 示例'], ['摄影色彩', '摄影模块 · 示例']],
  characters: [['练习人物', '未添加实际人物原照']],
  assets: [['样片 A', '合成样片'], ['样片 B', '合成样片'], ['空白画幅', '合成占位']],
};
function button(label, props = {}) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  Object.assign(control.dataset, props);
  return control;
}
function field(label, control) {
  const result = document.createElement('label');
  result.className = 'field';
  result.append(label, control);
  return result;
}
function paragraph(text, className = 'muted') {
  const node = document.createElement('p');
  node.className = className;
  node.textContent = text;
  return node;
}
function cardList(rows, className = 'stack') {
  const list = document.createElement('ul');
  list.className = className;
  for (const [title, subtitle] of rows) {
    const row = document.createElement('li');
    const label = document.createElement('strong');
    const detail = document.createElement('small');
    label.textContent = title;
    detail.textContent = subtitle;
    row.append(label, detail);
    list.append(row);
  }
  return list;
}
function preview(label) {
  const block = document.createElement('div');
  block.className = 'asset-preview';
  block.textContent = label;
  return block;
}
function makeSeparator(label, context, index) {
  const result = document.createElement('div');
  result.className = 'separator';
  result.role = 'separator';
  result.tabIndex = 0;
  result.ariaOrientation = 'vertical';
  result.ariaLabel = label;
  result.ariaValueMin = '0';
  result.ariaValueMax = '100';
  Object.assign(result.dataset, {separator:context, index});
  return result;
}
for (const [index,[id,name,left,right]] of panes.entries()) {
  const panel = $('#panel-template').content.firstElementChild.cloneNode(true);
  panel.id = 'panel-' + id;
  panel.dataset.panel = id;
  const heading = $('h2', panel);
  heading.id = 'heading-' + id;
  heading.textContent = name;
  panel.setAttribute('aria-labelledby', heading.id);
  const header = $('.panel-head', panel);
  const maximize = $('.maximize', panel);
  maximize.dataset.maximize = id;
  maximize.setAttribute('aria-label', '最大化' + name);
  const fold = button('−',{fold:id});
  fold.className = 'fold';
  fold.setAttribute('aria-label', '折叠' + name);
  const controls = document.createElement('div');
  controls.className = 'inline';
  controls.append(fold, maximize);
  header.append(controls);
  for (const [side,title] of [['left',left],['right',right]]) {
    const container = $('.' + side, panel);
    const label = document.createElement('h3');
    label.textContent = title;
    container.append(label,paragraph(stores[id][side]));
  }
  const frame = $('.panel-frame',panel);
  frame.append(makeSeparator('调整' + name + '左边栏宽','space',0),makeSeparator('调整' + name + '右边栏宽','space',1));
  const body = $('.panel-scroll', panel);
  body.id = 'scroll-' + id;
  panel.append(makeSeparator('调整' + name + '与下一栏宽度','standard',index));
  panelMap.set(id,{panel,body,heading,maximize,fold});
  desk.append(panel);
  $('#quick-nav').append(button(name,{go:id}));
  $('#space-nav').append(button(name,{space:id}));
}
$('#space-nav').append(button('返回常规',{return:'standard'}),button('左侧栏',{side:'left'}),button('右侧栏',{side:'right'}));
const reset = button('恢复默认栏宽',{reset:'layout'});
const readyLayout = document.createElement('select');
readyLayout.id = 'layout-preset';
readyLayout.setAttribute('aria-label','布局预设');
readyLayout.append(new Option('自定义','custom'), new Option('均衡','balanced'), new Option('编辑优先','writing'));
$('.desk-actions').append(readyLayout,reset);

const directorEdit = document.createElement('textarea');
directorEdit.id = 'director-draft';
directorEdit.placeholder = '本次创作意图';
const directorSuggest = document.createElement('details');
const directorSummary = document.createElement('summary');
directorSummary.textContent = '创作建议';
directorSuggest.append(directorSummary,cardList([['同主题取景','可先安排全身、中景与细节，效果需核对']]));
panelMap.get('director').body.append(directorSuggest,field('创作意图',directorEdit));

const refFilter = document.createElement('input');
refFilter.type = 'search';
refFilter.id = 'reference-filter';
const refRows = document.createElement('div');
function drawRefs() {
  const query = refFilter.value.trim();
  refRows.replaceChildren();
  const rows = catalogs.assets.filter(([name,kind]) => (name + kind).includes(query));
  if (!rows.length) {
    refRows.append(paragraph('没有匹配的素材。'));
    return;
  }
  const list = document.createElement('ul');
  list.className = 'stack';
  for (const [name,kind] of rows) {
    const li = document.createElement('li');
    const control = button(name, {ref:name});
    control.setAttribute('aria-pressed', String(selectedRefs.has(name)));
    li.append(control,paragraph(kind));
    list.append(li);
  }
  refRows.append(list);
}
const selectedRefs = new Set();
refFilter.addEventListener('input',drawRefs);
panelMap.get('references').body.append(field('搜索参考素材',refFilter),refRows,button('分类反推',{reverse:'open'}));
drawRefs();

const cfgFilter = document.createElement('select');
cfgFilter.id = 'cfg-filter';
for (const [name] of catalogs.libraries) cfgFilter.append(new Option(name));
const configDraft = document.createElement('input');
configDraft.type = 'search';
configDraft.id = 'cfg-draft';
panelMap.get('config').body.append(field('模块',cfgFilter),field('配置笔记',configDraft),
  cardList([['可查看','当前原型保持配置选择'],['锁定字段','由实际配置器校验']]));
const editor = document.createElement('textarea');
editor.id = 'editor-value';
editor.defaultValue = '北窗自然光，人物肩部微转，保留衣领和胸针。';
panelMap.get('editor').body.append(field('当前正文',editor),paragraph('本地未提交草稿'),cardList([
 ['完整／精简','保留原正文版本及复制的边界'],['执行预览','由实际通道和参数宿主提供'],
]));
const workTabs = document.createElement('div');
workTabs.className = 'inline';
workTabs.append(button('最近创作',{works:'recent'}),button('任务',{works:'jobs'}));
const workDetail = document.createElement('div');
panelMap.get('works').body.append(workTabs,workDetail);
function showWorks(tab) {
  workTabs.querySelectorAll('button').forEach(node => node.setAttribute('aria-pressed',String(node.dataset.works === tab)));
  workDetail.replaceChildren(tab === 'jobs'?cardList([['示例任务','待核对 · 合成状态']]):preview('作品画幅 · 暂无实图'));
}
showWorks('recent');
for (const [index,title] of titles.entries()) $('#shots').append(button('镜头 ' + (index+1),{shot:index}));

function layoutKey() {
  return state.layout === 'professional' ? state.space : state.mode === 'series' ? 'series' : 'standard';
}
function layoutConfig() {
  const key = layoutKey();
  if (!layouts.has(key)) {
    let initial;
    try { initial = JSON.parse(sessionStorage.getItem('yingzuo-prototype-layout-' + key) || 'null'); } catch {}
    const standard = key === 'standard' || key === 'series';
    const expected = standard ? 5 : 3;
    const valid = Array.isArray(initial?.weights) && initial.weights.length === expected &&
      initial.weights.every(value => Number.isFinite(value) && value > 0);
    const weight = standard ? [...fixedWeights] : [1,2.6,1.15];
    layouts.set(key,{
      weights:valid ? initial.weights : weight,
      folded:new Set(Array.isArray(initial?.folded) ? initial.folded.filter(id => Object.hasOwn(names,id)) : []),
      left:initial?.left !== false,
      right:initial?.right !== false,
    });
  }
  return layouts.get(key);
}
function persist() {
  const record = layoutConfig();
  try { sessionStorage.setItem('yingzuo-prototype-layout-' + layoutKey(),JSON.stringify({...record,folded:[...record.folded]})); } catch {}
}
function updateTracks() {
  const config = layoutConfig();
  if (state.layout === 'standard') {
    const ids = panes.map(([id]) => id).filter(id => !config.folded.has(id));
    desk.style.setProperty('--tracks',ids.map(id => 'minmax(0,' + config.weights[panes.findIndex(item=>item[0]===id)] + 'fr)').join(' '));
    for (const [id,{panel}] of panelMap) {
      const splitter = $('[data-separator="standard"]',panel);
      const index = panes.findIndex(item => item[0]===id);
      splitter.hidden = compact.matches || config.folded.has(id) || ids.at(-1) === id;
      splitter.ariaValueNow = String(Math.round(config.weights[index] * 100 / config.weights.reduce((left,right)=>left+right,0)));
    }
  } else {
    const frame = $('.panel-frame',panelMap.get(state.space).panel);
    const visible = [config.left,true,config.right];
    frame.style.setProperty('--space-tracks',config.weights.map((weight,index)=>visible[index]?'minmax(0,' + weight + 'fr)':'').filter(Boolean).join(' '));
    const total = config.weights.reduce((left,right)=>left+right,0);
    const left = $('[data-index="0"]',frame), right = $('[data-index="1"]',frame);
    left.hidden = stackProfessional.matches || !config.left;
    right.hidden = stackProfessional.matches || !config.right;
    const active = config.weights.reduce((sum,weight,index)=>sum+(visible[index]?weight:0),0);
    left.style.insetInlineStart = (100*config.weights[0]/active)+'%';
    right.style.insetInlineStart = (100*(active-config.weights[2])/active)+'%';
    left.ariaValueNow = String(Math.round(100*config.weights[0]/total));
    right.ariaValueNow = String(Math.round(100*(total-config.weights[2])/total));
  }
}
function render() {
  $('#workbench').hidden = state.page !== 'workbench';
  $('#other-page').hidden = state.page === 'workbench';
  for (const ctrl of all('[data-nav]')) {
    if (ctrl.dataset.nav === state.page) ctrl.setAttribute('aria-current','page');
    else ctrl.removeAttribute('aria-current');
  }
  const professional = state.layout === 'professional';
  desk.dataset.layout = state.layout;
  $('#space-nav').hidden = !professional;
  $('#quick-nav').hidden = professional;
  $('#series').hidden = state.mode !== 'series';
  $('#scope').textContent = state.mode === 'series' ? '计划 3 镜 · 查看本镜' : '单张';
  $('#shot-info').textContent = titles[state.shot];
  for (const ctrl of all('[data-shot]')) ctrl.setAttribute('aria-pressed',String(+ctrl.dataset.shot===state.shot));
  const config = layoutConfig();
  const collapsed = !professional && config.folded.size > 0;
  $('#quick-nav').classList.toggle('has-folded',collapsed);
  for (const [id,{panel,maximize,fold}] of panelMap) {
    panel.hidden = professional ? state.space !== id : config.folded.has(id);
    maximize.hidden = professional;
    fold.hidden = professional;
    $('.left',panel).hidden = !professional || !config.left;
    $('.right',panel).hidden = !professional || !config.right;
  }
  for (const ctrl of all('[data-space]')) {
    if (ctrl.dataset.space === state.space) ctrl.setAttribute('aria-current','page');
    else ctrl.removeAttribute('aria-current');
  }
  for (const ctrl of all('[data-go]', $('#quick-nav'))) {
    const folded = !professional && config.folded.has(ctrl.dataset.go);
    ctrl.setAttribute('aria-label',(folded?'恢复':'前往')+names[ctrl.dataset.go]);
  }
  for (const ctrl of all('[data-side]')) ctrl.setAttribute('aria-pressed',String(config[ctrl.dataset.side]));
  updateTracks();
}
function focusHeading(id) {
  const target = panelMap.get(id).heading;
  target.focus({preventScroll:true});
  if (compact.matches) target.scrollIntoView({block:'start'});
}
function page(next, opener) {
  if (state.page !== 'workbench') histories[state.page] = $('#page-filter').value;
  state.page = next;
  render();
  if (next !== 'workbench') {
    $('#page-title').textContent = pageNames[next];
    $('#page-filter').value = histories[next];
    drawPage();
    $('#page-title').focus();
  } else if (opener?.id) opener.focus();
  else $('#workbench-title').focus();
}
function drawPage() {
  const query = $('#page-filter').value.trim();
  const rows = catalogs[state.page]?.filter(([title, detail])=>(title+detail).includes(query)) ?? [];
  const next = cardList(rows,'cards');
  $('#page-list').replaceChildren(...next.children);
  $('#page-empty').hidden = rows.length>0;
}
$('#page-filter').addEventListener('input',drawPage);
function drawSearch() {
  const query = $('#global-filter').value.trim();
  const matches = Object.entries(catalogs).flatMap(([group,items])=>
    items.filter(([title,detail])=>(title+detail).includes(query)).map(([title])=>[group,title]));
  $('#search-results').replaceChildren(...(matches.length?matches.map(([group,title])=>
    button(pageNames[group]+' · '+title,{result:group})): [paragraph('没有匹配项。')]));
}
$('#global-filter').addEventListener('input',drawSearch);
drawSearch();

function showDialog(id, opener) {
  const view = $('#' + id);
  view.showModal();
  view.addEventListener('close',()=>{if (opener.isConnected && opener.getClientRects().length) opener.focus();},{once:true});
}
function leaveProfessional() {
  state.layout = 'standard';
  render();
  if (state.opener?.isConnected && state.opener.getClientRects().length) state.opener.focus();
  else if (state.originSpace && !panelMap.get(state.originSpace).panel.hidden) focusHeading(state.originSpace);
  else $('#workbench-title').focus();
}
function changeWidths(separator, shift) {
  const config = layoutConfig();
  const index = +separator.dataset.index;
  const target = separator.dataset.separator === 'standard'
    ? panes.findIndex(([id],candidate)=>candidate>index&&!config.folded.has(id)) : index+1;
  if (target < 0) return;
  const total = config.weights[index] + config.weights[target];
  const area = separator.dataset.separator === 'standard' ? desk.clientWidth : separator.parentElement.clientWidth;
  const weightSum = config.weights.reduce((left,right)=>left+right,0);
  const minimum = Math.min(total/2,weightSum*145/area);
  const first = Math.max(minimum,Math.min(total-minimum,config.weights[index]+shift*weightSum/area));
  config.weights[index] = first;
  config.weights[target] = total-first;
  updateTracks();
}
for (const splitter of all('[data-separator]')) {
  splitter.addEventListener('keydown',event=>{
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    changeWidths(splitter,event.key==='ArrowLeft'?-18:18);
    persist();
  });
  let drag;
  splitter.addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    splitter.focus();
    splitter.setPointerCapture(event.pointerId);
    drag = event.clientX;
  });
  splitter.addEventListener('pointermove',event=>{
    if (drag === undefined || !splitter.hasPointerCapture(event.pointerId)) return;
    changeWidths(splitter,event.clientX-drag);
    drag = event.clientX;
  });
  splitter.addEventListener('lostpointercapture',()=>{if(drag!==undefined){drag=undefined;persist();}});
}
function writePreset(value) {
  const current = layoutConfig();
  const n = current.weights.length;
  if (value === 'balanced') current.weights = Array(n).fill(1);
  if (value === 'writing') current.weights = n===5 ? [1,1,1,2,1] : [1,3,1];
  if (value === 'default') current.weights = n===5 ? [...fixedWeights] : [1,2.6,1.15];
  persist();
  updateTracks();
}
document.addEventListener('click',event=>{
  const control = event.target.closest('button');
  if (!control) return;
  const data = control.dataset;
  if (data.page) page(data.page);
  if (data.go) {
    if (state.layout === 'professional') state.space = data.go;
    else {layoutConfig().folded.delete(data.go);persist();}
    render();
    focusHeading(data.go);
  }
  if (data.maximize || data.space) {
    if (data.maximize) {
      state.opener = control;
      state.originSpace = data.maximize;
    }
    state.layout = 'professional';
    state.space = data.maximize ?? data.space;
    render();
    focusHeading(state.space);
  }
  if (data.return) leaveProfessional();
  if (data.side) {
    const config = layoutConfig();
    config[data.side] = !config[data.side];
    persist();
    render();
  }
  if (data.fold) {
    const config = layoutConfig();
    config.folded.add(data.fold);
    persist();
    render();
    $('[data-go="'+data.fold+'"]',$('#quick-nav')).focus();
  }
  if (data.reset) {writePreset('default');readyLayout.value='custom';}
  if (data.shot !== undefined) {state.shot = +data.shot;render();}
  if (data.works) showWorks(data.works);
  if (data.ref) {
    if (selectedRefs.has(data.ref)) selectedRefs.delete(data.ref);
    else selectedRefs.add(data.ref);
    control.setAttribute('aria-pressed',String(selectedRefs.has(data.ref)));
  }
  if (data.close) $('#' + data.close).close();
  if (data.result) {
    $('#search-sheet').addEventListener('close',()=>$('#page-title').focus(),{once:true});
    $('#search-sheet').close();
    page(data.result);
  }
  if (control.id === 'search') showDialog('search-sheet',control);
  if (control.id === 'notifications') showDialog('notifications-sheet',control);
  if (control.id === 'settings') showDialog('preferences',control);
  if (control.id === 'reverse-open' || data.reverse) showDialog('reverse',control);
});
$('#theme').addEventListener('change',function(){applyTheme(this.value);});
function applyTheme(value) {
  const reason = value === 'system' ? systemTheme.matches ? 'dark' : 'light' : value;
  document.body.dataset.theme = reason;
}
systemTheme.addEventListener('change',()=>applyTheme($('#theme').value));
readyLayout.addEventListener('change',event=>writePreset(event.target.value));
for (const control of all('input[name="creation"]')) control.addEventListener('change',()=>{state.mode = control.value;readyLayout.value='custom';render();});
document.addEventListener('keydown',event=>{
  if (event.key === 'Escape' && state.layout === 'professional' && !$('dialog[open]')) leaveProfessional();
});
compact.addEventListener('change',updateTracks);
stackProfessional.addEventListener('change',updateTracks);
render();
