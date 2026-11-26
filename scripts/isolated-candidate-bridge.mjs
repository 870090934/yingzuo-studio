// Installed only by package-isolated-candidate.mjs. There is no transport.
const unavailable = '隔离候选未接模型通道，任务未发送。';
async function blocked() { throw new Error(unavailable); }
export const native = {
  connection: {connected: false, error: unavailable},
  status() { return Promise.resolve(this.connection); },
  request: blocked, upload: blocked, download: blocked
};
export class ChatGPTBridge {
  ownsTab() { return false; }
  async forgetTab() {}
  handle = blocked;
  async diagnostics() { return {available: false}; }
}
export class EvolinkBridge {}
