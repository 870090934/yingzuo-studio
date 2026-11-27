// Test-only bridge copied into a fresh isolated bundle by offline-loop.mjs.
const prefix = 'p14.audit.';
const keyFor = id => prefix + 'job.' + id;
const read = async key => (await chrome.storage.local.get(key))[key];
const write = (key, value) => chrome.storage.local.set({[key]: value});

async function image(id) {
  const surface = new OffscreenCanvas(44, 56);
  const paint = surface.getContext('2d');
  paint.fillStyle = '#' + id.replaceAll('-', '').slice(0, 6);
  paint.fillRect(0, 0, 44, 56);
  paint.fillStyle = '#a4bcc6';
  paint.fillRect(8, 14, 19, 33);
  return surface.convertToBlob({type: 'image/png'});
}

class AuditNative {
  connection = {connected: true, loggedIn: true, version: 'P14-LOCAL-AUDIT', checks: {}};
  onChange = () => {};
  status = async () => this.connection;
  request = async op => {
    if (op === 'status') return this.connection;
    throw Error('P14 audit fixture does not implement native operation '+op);
  };

  async upload(blob) {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  }

  async submit(id, kind, prompt, inputs, ratio) {
    const key = keyFor(id);
    const existing = await read(key);
    if (existing) {
      await write(key, {...existing, submits: existing.submits + 1});
      throw Error('P14 fixture attempt submitted twice');
    }
    const fault = kind === 'generate' && Boolean(await read(prefix+'faultNext'));
    if (fault) await write(prefix+'faultNext', false);
    const record = {id, kind, prompt, inputs, ratio, submits: 1, queries: 0, fault, submittedAt: Date.now()};
    await write(key, record);
    return {id, kind, state: 'running', stage: '本地合成队列', createdAt: record.submittedAt};
  }

  async query(id) {
    const key = keyFor(id);
    const record = await read(key);
    if (!record) throw Error('P14 fixture original attempt missing');
    await write(key, {...record, queries: record.queries + 1, fault:false});
    if (record.fault) throw Error('离线合成通道交接中断，结果待核对');
    if (Boolean(await read(prefix+'hold'))) return {id, kind:record.kind, state:'running', stage:'离线等待闸门', createdAt:record.submittedAt};
    if (record.kind === 'reverse') return {
      id, kind:'reverse',state:'done',stage:'离线文字完成',createdAt:record.submittedAt,
      text:JSON.stringify({prompt:'P14 合成反推配方：侧窗光、肩部留白。',sections:[{label:'图像类型',value:'合成测试图'}]})
    };
    const blob = await image(id);
    return {id,kind:'generate',state:'done',stage:'离线图片完成',createdAt:record.submittedAt,
      outputs:[{key:id,mime:blob.type,size:blob.size}],inputRoles:record.inputs};
  }

  download = async output => image(output.key);
  cancel = async id => ({id,state:'cancelled',stage:'离线取消'});
}
export const native = new AuditNative();
