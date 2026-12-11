(() => {
  const root = document.getElementById('root');
  if (!root || window.parent === window || location.protocol !== 'chrome-extension:') return;

  const surfaces = [
    {selector:'[data-zone="professional"]',layout:'column'},
    {selector:'.surface-professional',layout:'expanded'},
  ];
  const routes = new Set(['workbench','series','professional']);
  const currentRoute = () => location.hash.slice(1).split('?')[0] || 'workbench';
  const send = message => window.parent.postMessage(message, location.origin);
  const mounts = new Map();
  let activeRoute;
  let request = 0;
  let timeout;
  let scheduledRefresh;
  let frame;
  let view = {kind:'loading'};

  const element = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  };
  const text = value => typeof value === 'string' && value.trim() ? value.trim() : '';
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : undefined;

  function directoryEntries(entries) {
    const seen = new Set();
    return entries.flatMap(row => {
      const id = text(row?.id);
      const name = text(row?.name);
      if (!id || !name || seen.has(id)) return [];
      seen.add(id);
      return [{
        id,name,category:text(row.category),
        version:text(row.version) || (count(row.version) ?? ''),
        fieldCount:count(row.fieldCount),presetCount:count(row.presetCount),
        applied:typeof row.applied === 'boolean' ? row.applied : undefined,
      }];
    });
  }

  function render(mount) {
    const key = JSON.stringify(view);
    if (mount.dataset.viewKey === key) return;
    mount.dataset.viewKey = key;
    const focused = mount.contains(document.activeElement) ? document.activeElement : null;
    const focusOwner = focused?.dataset.owner;
    const restoreRetry = focused?.classList.contains('yz-professional-retry');
    const header = element('header','yz-professional-directory-head');
    header.append(element('h2','', '专业库'));
    const status = element('p','yz-professional-directory-status',
      view.kind === 'loading' ? '正在读取专业库…' :
      view.kind === 'error' ? '专业库暂不可读。' :
      view.entries.length ? `共 ${view.entries.length} 库` : '当前没有可用的专业库。');
    status.setAttribute('role','status');
    header.append(status);
    mount.replaceChildren(header);

    if (view.kind === 'error') {
      const retry = element('button','studio-control yz-professional-retry','重新读取');
      retry.type = 'button';
      retry.addEventListener('click', refresh);
      mount.append(retry);
      if (restoreRetry) retry.focus();
      return;
    }
    if (view.kind !== 'ready') return;

    const list = element('ul','yz-professional-directory-list');
    let restoreOwner;
    for (const row of view.entries) {
      const item = element('li');
      const button = element('button','yz-professional-directory-entry');
      button.type = 'button';
      button.dataset.owner = row.id;
      button.addEventListener('click', () => send({type:'yingzuo:open-tool',tool:'professional-owner',owner:row.id}));
      const title = element('span','yz-professional-directory-title');
      title.append(element('strong','',row.name));
      const adopted = element('span','yz-professional-adoption',
        row.applied === true ? '本次已采用' : row.applied === false ? '未采用' : '采用状态待核对');
      if (row.applied === true) adopted.dataset.applied = 'true';
      title.append(adopted);
      button.append(title);
      const details = [
        row.category,
        row.version !== '' ? `版本 ${row.version}` : '',
        row.fieldCount !== undefined ? `${row.fieldCount} 个字段` : '',
        row.presetCount !== undefined ? `${row.presetCount} 个预设` : '',
      ].filter(Boolean);
      if (details.length) button.append(element('small','',details.join(' · ')));
      item.append(button);
      list.append(item);
      if (row.id === focusOwner) restoreOwner = button;
    }
    mount.append(list);
    restoreOwner?.focus({preventScroll:true});
  }

  function syncSurfaces() {
    for (const {selector,layout} of surfaces) {
      const container = root.querySelector(selector);
      if (!container) continue;
      let mount = mounts.get(layout);
      if (mount?.parentElement !== container) {
        mount = element('section','yz-live-professional');
        mount.dataset.layout = layout;
        container.append(mount);
        mounts.set(layout,mount);
      }
      render(mount);
    }
  }

  function present(next) {
    view = next;
    syncSurfaces();
  }

  function refresh() {
    const route = currentRoute();
    clearTimeout(timeout);
    if (!routes.has(route)) {
      activeRoute = undefined;
      return;
    }
    if (route !== activeRoute || view.kind === 'error') present({kind:'loading'});
    activeRoute = route;
    const id = ++request;
    send({type:'yingzuo:professional-directory',route,request:id});
    timeout = setTimeout(() => {
      if (request === id && activeRoute === route) present({kind:'error'});
    },8000);
  }

  function requestRefresh() {
    clearTimeout(scheduledRefresh);
    scheduledRefresh = setTimeout(refresh,70);
  }

  document.body.dataset.liveProfessional = 'true';
  new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      syncSurfaces();
    });
  }).observe(root,{childList:true,subtree:true});
  window.addEventListener('hashchange',refresh);
  window.addEventListener('message',event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    const message = event.data;
    if (message?.type === 'yingzuo:catalogue-changed'||message?.type === 'yingzuo:draft-changed') {
      requestRefresh();
      return;
    }
    if (message?.type !== 'yingzuo:professional-directory-result' ||
        message.route !== activeRoute || message.route !== currentRoute() || message.request !== request) return;
    clearTimeout(timeout);
    present(message.error || !Array.isArray(message.entries)
      ? {kind:'error'}
      : {kind:'ready',entries:directoryEntries(message.entries)});
  });
  syncSurfaces();
  refresh();
})();
