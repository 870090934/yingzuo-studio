import {useLayoutEffect, useRef, useState} from 'react';
import {seriesExportOperation, type SeriesExportChunk, type SeriesExportOpened} from '../shared/series-export';
import type {StoryboardPlan} from '../shared/storyboard';
import {downloadBlob, rpc} from './api';

export function SeriesExportControl({plan, shotIds, disabled}: {
  plan: StoryboardPlan;
  shotIds: readonly string[];
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const current = useRef<object | undefined>(undefined);
  const id = JSON.stringify([plan.id, plan.revision, shotIds]);
  useLayoutEffect(() => {
    setBusy(false);
    setNotice('');
    return () => { current.current = undefined; };
  }, [id]);

  async function run() {
    if (current.current) return;
    const visit = {};
    current.current = visit;
    setBusy(true);
    setNotice('');
    let opened: SeriesExportOpened | undefined;
    try {
      opened = await rpc<SeriesExportOpened>(seriesExportOperation, {request: {
        op: 'open', planId: plan.id, planRevision: plan.revision, ...(shotIds.length ? {shotIds: [...shotIds]} : {}),
      }});
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let offset = 0;
      while (offset < opened.total && current.current === visit) {
        const reply = await rpc<SeriesExportChunk>(seriesExportOperation, {request: {op: 'chunk', token: opened.token, offset}});
        const block = Uint8Array.from(atob(reply.data), byte => byte.charCodeAt(0));
        if (!block.length || reply.nextOffset !== offset + block.length || reply.nextOffset > opened.total)
          throw new Error('本地导出数据不完整，请重新选择');
        chunks.push(block);
        offset = reply.nextOffset;
      }
      if (current.current !== visit) return;
      downloadBlob(new Blob(chunks, {type: 'application/zip'}), opened.name);
      setNotice('已交给浏览器保存 ' + opened.files + ' 张正式片。');
    } catch (reason) {
      if (current.current === visit) setNotice(reason instanceof Error ? reason.message : '暂时无法导出正式片');
    } finally {
      if (opened) void rpc(seriesExportOperation, {request: {op: 'release', token: opened.token}}).catch(() => {});
      if (current.current === visit) { current.current = undefined; setBusy(false); }
    }
  }

  return <>
    <button type="button" className="button small" disabled={busy || disabled} onClick={() => void run()}>
      {busy ? '正在打包正式片…' : shotIds.length ? '按镜序导出已选正式片' : '按镜序导出正式片'}
    </button>
    {notice && <p role="status">{notice}</p>}
  </>;
}
