const $ = id => document.getElementById(id);
const model = {
  look: looks[0], scenario: 'normal', mode: 'full', favorites: new Set(),
  selected: new Set(), permitted: new Set(), applied: [], receipt: null,
  stage: 'ready', sequence: 0, reviewed: [], message: ''
};
const unavailable = new Set(['empty', 'loading', 'error']);
const waiting = () => model.stage === 'pending';
const usable = () => !unavailable.has(model.scenario);
const statusOf = item => model.permitted.has(item) ? 'available' : item.state;
const selectedRows = () => model.look.rows.filter(item => model.selected.has(item));

function announce(message) {
  $('announcement').textContent = message;
}

function reset(look, scenario) {
  model.sequence += 1;
  model.look = look;
  model.scenario = scenario;
  model.selected.clear();
  model.permitted.clear();
  model.applied = [];
  model.receipt = null;
  model.reviewed = [];
  model.stage = scenario === 'expired' ? 'stale' : 'ready';
  model.message = scenario === 'expired' ? '当前预览已过期。请重新预览后再确认。' : '';
  render();
}

function renderCatalog() {
  const query = $('search').value.toLowerCase().trim();
  const starsOnly = $('stars').getAttribute('aria-pressed') === 'true';
  const matches = looks.filter(look =>
    [look.id, look.title, look.type].join(' ').toLowerCase().includes(query) &&
    (!starsOnly || model.favorites.has(look.id)));
  $('catalog-count').textContent = matches.length + ' 项示例';
  $('catalog').innerHTML = matches.length ? matches.map(look => {
    const current = look === model.look;
    const star = model.favorites.has(look.id);
    return `<li class="catalog-item ${current ? 'current' : ''}">
      <button class="catalog-pick" type="button" data-look="${look.id}" ${current ? 'aria-current="true"' : ''}>
        <span class="sample ${look.visual}" aria-hidden="true"></span>
        <span><span class="catalog-meta">${look.id}</span><strong>${look.title}</strong><small>${look.type}</small></span>
      </button>
      <button class="favorite" type="button" data-star="${look.id}" aria-label="收藏 ${look.title}" aria-pressed="${star}">${star ? '★' : '☆'}</button>
    </li>`;
  }).join('') : '<li class="empty">没有匹配的风格。可清除搜索或收藏筛选。</li>';
}

function renderReview() {
  const {look} = model;
  $('feature').innerHTML = `
    <div class="visual ${look.visual}" role="img" aria-label="${look.title}的抽象光色示意">
      <span class="figure"></span><span class="glint"></span><span class="figure-label">合成光色示意</span>
    </div>
    <div class="feature-copy"><span class="tag">${look.type}</span><h3>${look.title}</h3><p>${look.description}</p></div>`;
  if (!usable()) {
    const message = {loading:'正在读取模拟创作条件…', empty:'暂无创作上下文。请先恢复演示草稿。', error:'创作条件读取失败。重新预览可重试。'};
    $('context').innerHTML = `<div class="empty">${message[model.scenario]}</div>`;
    $('recommendations').replaceChildren();
    $('review-count').textContent = '无建议';
    return;
  }
  $('context').innerHTML = `
    <div class="context-head"><h3>当前创作</h3><span class="tag">模拟草稿</span></div>
    <dl><div><dt>当前人物</dt><dd>${look.context.person}</dd></div>
        <div><dt>身份取用</dt><dd>${look.context.identity}</dd></div>
        <div><dt>镜头与场景</dt><dd>${look.context.scene}</dd></div>
        <div><dt>已选参考</dt><dd>${look.context.reference}</dd></div></dl>`;
  $('review-count').textContent = look.rows.length + ' 条建议';
  $('recommendations').innerHTML = `<div class="guide"><h3>逐项建议</h3><p>勾选后在正文预览中核查。</p></div>
    <ul class="suggestions">${look.rows.map((item,index) => {
      const state = statusOf(item);
      const active = model.applied.includes(item);
      const picked = model.selected.has(item);
      return `<li class="suggestion ${picked || active ? 'chosen' : ''}">
        <div class="row-head">
          <input type="checkbox" id="pick-${index}" data-pick="${index}" ${picked || active ? 'checked' : ''}
            ${state !== 'available' || active || waiting() ? 'disabled' : ''} aria-describedby="reason-${index}">
          <label for="pick-${index}"><span>${item.module}</span><strong>${item.name}</strong></label>
          <span class="state ${active ? 'available' : state}">${active ? '已采用' : states[state]}</span>
        </div>
        <dl class="comparison"><div><dt>原值</dt><dd>${item.before}</dd></div><div><dt>建议值</dt><dd>${item.after}</dd></div></dl>
        <p id="reason-${index}">${item.target} · ${item.reason}</p>
        ${state === 'permission' ? `<button class="text-action" type="button" data-grant="${index}" ${waiting() ? 'disabled' : ''}>模拟确认此处许可</button>` : ''}
      </li>`;
    }).join('')}</ul>`;
}

function renderPreview() {
  const selected = selectedRows();
  const visibleRows = model.look.rows.filter(item => selected.includes(item) || model.applied.includes(item));
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === model.mode));
  }
  $('preview-summary').textContent = usable()
    ? `已选 ${selected.length} 项 · 已采用 ${model.applied.length} 项`
    : '等待创作条件';
  $('body').innerHTML = usable() ? `
    <p>${model.look.context.opening}</p><p class="anchor">${model.look.context.anchors}</p>
    ${visibleRows.map(item => `<p>${item[model.mode]}</p>`).join('')}
    ${!visibleRows.length ? '<p class="placeholder">勾选建议可比较模拟正文。</p>' : ''}` : '<p class="placeholder">暂无正文可预览。</p>';
  $('plan').innerHTML = selected.length ? `<section class="plan"><h3>待确认变更</h3>${selected.map(item =>
    `<p><strong>${item.module}</strong> ${item.name}<span>${item.after}</span></p>`).join('')}</section>` : '';
  const receipt = model.receipt;
  $('receipt').innerHTML = receipt ? `
    <section class="receipt ${receipt.status === 'blocked' ? 'blocked' : ''}" aria-labelledby="receipt-heading">
      <h3 id="receipt-heading">${{applied:'已应用到模拟草稿', undone:'已撤销本次采用', blocked:'撤销未执行'}[receipt.status]}</h3>
      <p>${receipt.rows.map(item => item.name).join('、')} · ${receipt.mode === 'full' ? '完整' : '精简'}正文</p>
      ${receipt.status === 'applied' ? '<button id="undo" type="button" class="text-action">撤销本次采用</button>' : ''}
      ${receipt.status === 'blocked' ? '<p>写入后出现新的冲突，保留当前值。</p>' : ''}
    </section>` : '';
  $('hint').textContent = model.message || (!usable()
    ? '取得创作条件后才能确认。'
    : receipt?.status === 'blocked'
      ? '请重新核对当前草稿再决定下一步。'
      : selected.length ? '确认仅包含当前勾选项。' : '勾选可采用的建议后再确认。');
  $('refresh').disabled = waiting();
  $('review').disabled = !usable() || model.stage !== 'ready' || !selected.length;
}

function render() {
  renderCatalog();
  renderReview();
  renderPreview();
}

function updateSelection(item, checked) {
  if (waiting() || statusOf(item) !== 'available' || model.applied.includes(item)) return;
  if (checked) model.selected.add(item);
  else model.selected.delete(item);
  renderPreview();
}

$('search').addEventListener('input', renderCatalog);
$('stars').addEventListener('click', () => {
  const button = $('stars');
  const filtered = button.getAttribute('aria-pressed') === 'true';
  button.setAttribute('aria-pressed', String(!filtered));
  renderCatalog();
});
$('catalog').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const {look, star} = button.dataset;
  if (star) {
    if (model.favorites.has(star)) model.favorites.delete(star);
    else model.favorites.add(star);
    renderCatalog();
    ($('catalog').querySelector(`[data-star="${star}"]`) || $('stars')).focus();
    return;
  }
  const next = looks.find(item => item.id === look);
  if (next === model.look) return;
  const pendingBeforeSwitch = waiting();
  reset(next, model.scenario);
  if (pendingBeforeSwitch) {
    model.message = '已切换模拟草稿。上一份草稿的回执不会写到此处。';
    renderPreview();
    announce(model.message);
  }
  $('catalog').querySelector(`[data-look="${look}"]`)?.focus();
});
$('scenario').addEventListener('change', event => {
  reset(model.look, event.target.value);
  document.querySelector('.simulation').open = false;
  document.querySelector('.simulation summary').focus();
  announce('已切换验收场景。');
});
$('recommendations').addEventListener('change', event => {
  if (!event.target.matches('[data-pick]')) return;
  const item = model.look.rows[Number(event.target.dataset.pick)];
  updateSelection(item, event.target.checked);
  event.target.closest('.suggestion').classList.toggle('chosen', model.selected.has(item));
});
$('recommendations').addEventListener('click', event => {
  const button = event.target.closest('[data-grant]');
  if (!button || waiting()) return;
  const index = Number(button.dataset.grant);
  model.permitted.add(model.look.rows[index]);
  renderReview();
  renderPreview();
  $('pick-' + index).focus();
  announce('已模拟确认此处许可。需要另行勾选该建议。');
});
document.querySelector('.mode').addEventListener('click', event => {
  if (!event.target.matches('[data-mode]')) return;
  model.mode = event.target.dataset.mode;
  renderPreview();
});
$('refresh').addEventListener('click', () => {
  if (waiting()) return;
  if (unavailable.has(model.scenario)) {
    $('scenario').value = 'normal';
    reset(model.look, 'normal');
  } else {
    model.stage = 'ready';
    if (['revoked', 'conflict', 'expired'].includes(model.scenario)) {
      model.scenario = 'normal';
      $('scenario').value = 'normal';
    }
  }
  model.message = '已重新预览。请核查当前勾选项。';
  renderPreview();
  announce(model.message);
});
$('review').addEventListener('click', () => {
  if (model.stage !== 'ready' || !usable() || !model.selected.size) return;
  model.reviewed = selectedRows();
  $('confirm-list').innerHTML = model.reviewed.map(item =>
    `<li><strong>${item.module} · ${item.name}</strong><span>${item.before} → ${item.after}</span></li>`).join('');
  $('confirm-detail').textContent = `将采用 ${model.reviewed.length} 项，确认使用${model.mode === 'full' ? '完整' : '精简'}模拟正文。`;
  $('confirm').showModal();
});
$('cancel').addEventListener('click', () => $('confirm').close());
$('confirm').addEventListener('close', () => {
  (waiting() ? $('preview-heading') : $('review')).focus();
});
$('apply').addEventListener('click', () => {
  if (!$('confirm').open || model.stage !== 'ready' || !model.reviewed.length) return;
  const rows = model.reviewed.slice();
  const mode = model.mode;
  const scenario = model.scenario;
  const operation = ++model.sequence;
  model.stage = 'pending';
  model.message = '正在等待模拟应用回执…';
  $('confirm').close();
  renderReview();
  renderPreview();
  announce(model.message);
  setTimeout(() => {
    if (operation !== model.sequence) return;
    if (scenario === 'conflict' || (scenario === 'revoked' && rows.some(item => item.state === 'permission'))) {
      if (scenario === 'revoked') {
        model.permitted.clear();
        rows.filter(item => item.state === 'permission').forEach(item => model.selected.delete(item));
      }
      model.stage = 'stale';
      model.message = scenario === 'revoked'
        ? '许可在确认时已撤回。整组未应用，请重新预览。'
        : '草稿版本已变化。整组未应用，请重新预览。';
    } else {
      model.applied = [...model.applied, ...rows];
      model.receipt = {rows, mode, status:'applied'};
      model.selected.clear();
      model.stage = 'ready';
      model.message = '应用成功。可从回执撤销本次采用。';
    }
    renderReview();
    renderPreview();
    announce(model.message);
  }, scenario === 'late' ? 1500 : 320);
});
$('receipt').addEventListener('click', event => {
  if (event.target.id !== 'undo' || waiting() || model.receipt?.status !== 'applied') return;
  const receipt = model.receipt;
  if (model.scenario === 'undo') {
    receipt.status = 'blocked';
    model.stage = 'stale';
    model.message = '撤销触及新冲突，当前模拟草稿没有变化。';
  } else {
    model.applied = model.applied.filter(item => !receipt.rows.includes(item));
    receipt.status = 'undone';
    model.message = '已恢复本次变更的原值。';
  }
  renderReview();
  renderPreview();
  $('receipt-heading').setAttribute('tabindex', '-1');
  $('receipt-heading').focus();
  announce(model.message);
});

render();
