import {useEffect, useRef, useState} from 'react';
import {
  professionalNavigationOperation, type ProfessionalNavigationTarget, type ProfessionalNavigationView,
} from '../../shared/professional-navigation';
import {rpc} from '../api';

export interface ProfessionalTrialVisit {
  target: ProfessionalNavigationTarget;
  contextKey: string;
}

export function ProfessionalTrialPreview({visit, contextKey, onReturn}: {
  visit: ProfessionalTrialVisit;
  contextKey: string;
  onReturn(): void;
}) {
  const [result, setResult] = useState<ProfessionalNavigationView>();
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const stale = visit.contextKey !== contextKey;

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    let active = true;
    if (!stale) void rpc<ProfessionalNavigationView>(professionalNavigationOperation, {
      request: {op: 'check', target: visit.target},
    }).then(view => { if (active) setResult(view); }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : '无法核对选中的版本');
    });
    return () => { active = false; };
  }, [visit, stale]);

  return <section aria-labelledby="professional-trial-title">
    <h3 ref={heading} tabIndex={-1} id="professional-trial-title">试拍预览</h3>
    {stale ? <p role="status">工作台作用域已变化，请返回原目录重新选择。</p>
      : error ? <p role="status">{error}</p>
      : result ? <dl className="metadata">
        <dt>方案</dt><dd>{result.name}</dd>
        <dt>版本</dt><dd>{result.target.kind === 'library'
          ? result.target.library.libraryVersion + ' · 配置修订 ' + result.target.library.ownerRevision
          : result.target.version}</dd>
        {result.detail && <><dt>定位内容</dt><dd>{result.detail}</dd></>}
      </dl> : <p role="status">正在核对所选版本…</p>}
    <button type="button" onClick={onReturn}>取消试拍并返回专业库</button>
  </section>;
}
