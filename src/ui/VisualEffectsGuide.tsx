import type {Preset} from '../shared/configurator';
import {ParameterReference} from './ParameterReference';

const comparisons = [
  {name: '空间介质与粒子对照', src: 'visual-effects/spatial-media.webp'},
  {name: '局部错位与光迹对照', src: 'visual-effects/local-effects.webp'},
];

export function VisualEffectsGuide({preset}: {preset?: Preset}) {
  return <div className="quiet-note">
    {preset?.recommended_usage && <p>适合{preset.recommended_usage}</p>}
    {preset?.technical_notes && <p>{preset.technical_notes}</p>}
    <details>
      <summary>查看同角色静态对照</summary>
      <p>原创示意用于辨认空间层、遮挡和边界。</p>
      {comparisons.map(guide => <ParameterReference key={guide.src} {...guide} />)}
    </details>
  </div>;
}
