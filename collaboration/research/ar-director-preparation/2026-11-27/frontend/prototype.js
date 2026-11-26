// Standalone interaction sketch. All requests and writes are to in-memory research fixtures.
const byId = id => document.getElementById(id);
const cases = new Map(researchCases.map(item => [item.id, item]));
const names = {
  camera_variation: '镜头', image_quality: '画质', lighting: '光影',
  pose_expression: '姿态', wardrobe_styling: '服装', unknown: '未确认专业模块'
};
const badges = {ready: '合成候选', locked: '已锁定', manual: '手动建议', unknown: '信息未知', blocked: '模拟宿主阻断'};

const director = byId('director');
const openButton = byId('open-director');
const draft = byId('draft');
const caseSelect = byId('case');
const shotSelect = byId('shot');
const dialog = byId('confirmation');
const cards = byId('cards');
const status = byId('status');
const review = byId('review');
const selected = new Set();
const adopted = new Map();
let connected = false;
let connectionRevision = 0;
let draftRevision = 1;
let response;
let pending;
let confirmation;
let requestNumber = 0;

const currentCase = () => cases.get(caseSelect.value);
const currentShot = () => currentCase().shots.find(shot => shot.id === shotSelect.value);
const scope = () => currentShot().id + ' · 草稿 r' + draftRevision;
const ownerName = owner => names[owner] ?? owner;
const isFresh = snapshot => snapshot?.shotId === currentShot().id
  && snapshot.revision === draftRevision && snapshot.connectionRevision === connectionRevision;
const say = message => { status.textContent = message; };
const note = message => { byId('host-status').textContent = message; };

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}
function addOptions(select, items) {
  select.replaceChildren(...items.map(item => new Option(item.label, item.id)));
}
function populateShots() {
  addOptions(shotSelect, currentCase().shots.map(shot => ({
    id: shot.id, label: shot.id + ' · ' + shot.purpose
  })));
}
function refreshContext() {
  const shot = currentShot();
  byId('shot-note').textContent = shot.camera + '，重点为' + shot.focus + '。';
  byId('draft-version').textContent = '示意草稿 r' + draftRevision;
  byId('context').textContent = currentCase().title + ' · ' + scope();
  const info = ['案例简报与当前镜头编号', '当前镜头的合成参数摘要', '保护项：' + currentCase().locks.join('、'),
    '本轮未选参考图，附件 0'];
  byId('scope').replaceChildren(...info.map(label => element('li', label)));
  const values = [...adopted.values()].filter(row => row.shotId === shot.id);
  byId('adopted').replaceChildren(...(values.length
    ? values.map(row => element('li', ownerName(row.owner) + ' · ' + row.title + ' → ' + row.after))
    : [element('li', '当前镜头尚未采用建议')]));
}
function setOpen(open) {
  director.hidden = !open;
  byId('layout').classList.toggle('expanded', open);
  openButton.setAttribute('aria-expanded', String(open));
  openButton.textContent = open ? '收起导演侧栏' : '展开导演侧栏';
  (open ? byId('director-title') : openButton).focus();
}
function statusControls() {
  byId('connection').textContent = connected ? '已连接 · 本地合成通道' : '未连接 · 工作台可以继续使用';
  byId('connect').textContent = connected ? '断开合成通道' : '连接合成通道';
  byId('ask').disabled = !connected || Boolean(pending);
  byId('cancel-reply').hidden = !pending;
  byId('proposal').hidden = !response;
  if (response) {
    const fresh = isFresh(response);
    byId('proposal-note').textContent = response.shotId + ' · 读取于草稿 r' + response.revision
      + (fresh ? '' : ' · 预览过期') + (connected ? '' : ' · 断开后仅供查看');
    for (const control of cards.querySelectorAll('input')) control.disabled = !connected || !fresh;
  }
  refreshSelection();
}
function selectedRows() {
  return response?.rows.filter(row => selected.has(row.id) && row.status === 'ready') ?? [];
}
function refreshSelection() {
  const picked = selectedRows();
  const oneOwner = new Set(picked.map(row => row.owner)).size === 1;
  const summary = byId('selection');
  summary.textContent = picked.length ? ('已选 ' + picked.length + ' 项' + (oneOwner ? '' : ' · 请每次确认一个专业模块')) : '未选择建议';
  review.disabled = !connected || !isFresh(response) || !picked.length || !oneOwner;
}
function renderCards() {
  cards.replaceChildren();
  const groups = new Map();
  for (const row of response?.rows ?? []) {
    if (!groups.has(row.owner)) {
      const group = element('section');
      group.className = 'owner-group';
      group.setAttribute('aria-label', ownerName(row.owner));
      group.append(element('h4', ownerName(row.owner)));
      cards.append(group);
      groups.set(row.owner, group);
    }
    const article = element('article');
    article.className = 'diff';
    article.setAttribute('aria-label', row.title);
    const title = element('h5', row.title);
    title.id = 'title-' + row.id;
    const heading = element('div');
    heading.className = 'diff-heading';
    if (row.status === 'ready') {
      const check = element('input');
      check.type = 'checkbox';
      check.setAttribute('aria-labelledby', title.id);
      check.checked = selected.has(row.id);
      check.addEventListener('change', () => {
        if (check.checked) selected.add(row.id);
        else selected.delete(row.id);
        refreshSelection();
      });
      heading.append(check);
    }
    const name = element('div');
    name.append(title, element('p', badges[row.status]));
    heading.append(name);
    const list = element('dl');
    for (const [label, value] of [['当前', row.before], ['建议', row.after]]) {
      const pair = element('div');
      pair.append(element('dt', label), element('dd', value));
      list.append(pair);
    }
    const details = element('details');
    details.append(element('summary', '依据与适用条件'), element('p', row.reason),
      element('p', '预期效果：' + row.effect), element('p', '条件：' + row.condition),
      element('p', '来源：' + row.source),
      element('p', row.field === '—' ? '当前无需提供可写字段。' :
        '模块与字段：' + row.owner + ' / ' + row.field + (row.instance ? ' / ' + row.instance : '')));
    article.append(heading, list, details);
    groups.get(row.owner).append(article);
  }
}
function updateDraft() {
  draftRevision++;
  refreshContext();
  if (response) say('草稿已变化，原差异可查看。请重新获取建议并再次选择。');
  statusControls();
}
function moveScope() {
  pending = undefined;
  response = undefined;
  selected.clear();
  renderCards();
  refreshContext();
  say('已切换研究范围。由你选择是否读取当前镜头。');
  statusControls();
}
function caseRows(item, shot) {
  return item.differences.flatMap(row => {
    if (row.id === 'support' && shot.id !== 'AR02-S05') return [];
    if (row.id !== 'light-contrast') return [{
      ...row,
      before: adopted.get(shot.id + '/' + row.id)?.after ?? row.before
    }];
    if (!shot.lightContrast) return [];
    return [{...row, before: adopted.get(shot.id + '/' + row.id)?.after ?? row.before,
      after: shot.lightContrast === 'CR02' ? '人物光比 2:1（CR02）' : '人物光比 4:1（CR03）'}];
  });
}
function ask() {
  if (!connected || pending) return;
  const mode = byId('reply-mode').value;
  byId('reply-mode').value = 'normal';
  const shot = currentShot();
  const requested = {number: ++requestNumber, shotId: shot.id, revision: draftRevision, connectionRevision};
  const rows = caseRows(currentCase(), shot);
  const intent = byId('intent').value.trim() || currentCase().intent;
  pending = requested;
  response = undefined;
  selected.clear();
  renderCards();
  say('正在读取合成回复…');
  statusControls();
  if (mode === 'slow') setTimeout(() => {
    if (pending?.number === requested.number && isFresh(requested)) {
      say('合成回复片段：正在核对当前镜头的保护项。');
    }
  }, 220);
  setTimeout(() => {
    if (pending?.number !== requested.number || !connected) return;
    pending = undefined;
    if (!isFresh(requested)) say('回复对应旧草稿，已丢弃。可主动重新读取。');
    else if (mode === 'error') say('合成读取失败。可主动重试。');
    else {
      response = {...requested, rows, intent};
      renderCards();
      say('合成回复已读取。创作意图：' + intent);
    }
    statusControls();
  }, mode === 'slow' ? 1300 : 120);
}
function openReview() {
  if (review.disabled) return;
  confirmation = {snapshot: response, rows: selectedRows()};
  const {snapshot, rows} = confirmation;
  byId('confirmation-note').textContent = ownerName(rows[0].owner) + ' · ' + snapshot.shotId + ' · 草稿 r' + snapshot.revision;
  byId('confirmation-items').replaceChildren(...rows.map(row => element('li', row.title + '：' + row.before + ' → ' + row.after)));
  dialog.showModal();
}
function confirmSelected() {
  if (!confirmation) return;
  const {snapshot, rows} = confirmation;
  confirmation = undefined;
  const mode = byId('host-mode').value;
  byId('host-mode').value = 'normal';
  if (mode === 'stale') {
    draft.value += ' 另一个示意窗口已保存。';
    updateDraft();
  }
  if (!connected || !isFresh(snapshot)) {
    say('模拟宿主已拒绝过期预览。已保留现在的草稿，请重新预览。');
  } else if (mode === 'error') {
    say('模拟宿主拒绝采用，草稿未变化。可重新预览。');
  } else {
    for (const row of rows) adopted.set(snapshot.shotId + '/' + row.id, {...row, shotId: snapshot.shotId});
    selected.clear();
    updateDraft();
    renderCards();
    statusControls();
    say('示意回执：已采用 ' + rows.length + ' 项到 ' + snapshot.shotId + '。未创建生成任务。');
  }
  dialog.close();
}

addOptions(caseSelect, researchCases.map(item => ({id: item.id, label: item.title})));
populateShots();
refreshContext();
statusControls();

openButton.addEventListener('click', () => setOpen(director.hidden));
byId('collapse').addEventListener('click', () => setOpen(false));
byId('back-workbench').addEventListener('click', () => byId('workbench-title').focus());
director.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    setOpen(false);
  }
});
caseSelect.addEventListener('change', () => { populateShots(); moveScope(); });
shotSelect.addEventListener('change', moveScope);
draft.addEventListener('input', updateDraft);
byId('request').addEventListener('submit', event => { event.preventDefault(); ask(); });
byId('connect').addEventListener('click', () => {
  connected = !connected;
  connectionRevision++;
  pending = undefined;
  say(connected ? '合成通道已连接，等待你的请求。' : '已断开。旧建议可查看，重新连接后请主动读取。');
  statusControls();
});
byId('cancel-reply').addEventListener('click', () => {
  pending = undefined;
  say('已取消合成回复。草稿与既有任务保持。');
  statusControls();
  byId('ask').focus();
});
review.addEventListener('click', openReview);
dialog.addEventListener('close', () => {
  confirmation = undefined;
  (review.disabled ? byId('ask') : review).focus();
});
dialog.addEventListener('cancel', () => say('已取消采用，草稿未变化。'));
byId('cancel-apply').addEventListener('click', () => { say('已取消采用，草稿未变化。'); dialog.close(); });
byId('confirm').addEventListener('click', confirmSelected);
byId('generate').addEventListener('click', () => note('工作台入口独立。当前研究页不创建任务。'));
