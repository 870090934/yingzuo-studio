
import {poseReferenceStatus, poseSourceNames, type PoseContext} from '../shared/pose-expression';
import type {ParameterBlock} from '../shared/parameter-blocks';

export type PoseReferenceSlot = 'white' | 'sketch' | 'source';
export type PoseReferenceProps = {
  context: PoseContext;
  names?: Partial<Record<PoseReferenceSlot, string>>;
  onPick?: (slot: PoseReferenceSlot) => void;
  onRemove?: () => Promise<void>;
};

export function PoseReferenceContext({context, names, onPick, onRemove, active}: PoseReferenceProps & {active?: ParameterBlock}) {
  const status = poseReferenceStatus(context);
  return <section className="pose-context" aria-label="本次姿态来源">
    <h4>本次姿态来源</h4>
    <p>左右按人物自身。预设参考图仅供浏览。</p>
    <ul>
      {(['white', 'sketch', 'source'] as const).map(slot => <li key={slot}>
        <span>{poseSourceNames[slot]} · {status[slot] ? names?.[slot] ?? '已勾选' : '未勾选有效图片'}</span>
        {onPick && <button type="button" className="text-button" onClick={() => onPick(slot)}
          aria-label={'在工作台选择' + poseSourceNames[slot]}>选择</button>}
      </li>)}
      <li>{poseSourceNames.recipe} · {status.recipe ? '已勾选' : '未勾选有效配方'}</li>
    </ul>
    {active && <details>
      <summary>已采用到工作台</summary>
      <p className="pose-adopted-text">{active.text}</p>
      {onRemove && <button type="button" className="text-button" onClick={() => void onRemove()}>移除本次姿态与表演</button>}
    </details>}
  </section>;
}
