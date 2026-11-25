import type {CSSProperties} from 'react';
import type {Choice, Library} from '../shared/configurator';
import {sceneAnchors, sceneContactKinds, sceneContactPoint, sceneTargetNames, type SceneContext, type SceneTargetKey, type SceneTargets} from '../shared/scene-styling';

const contacts = {sit:'可坐', lean:'可倚', lie:'可躺', touch:'可触', grip:'可握'};
const casePoints: Record<string, {gridArea: string; short: string}> = {
  W01: {gridArea:'1 / 3 / 2 / 5', short:'超大窗'},
  S01: {gridArea:'2 / 1 / 3 / 3', short:'沙发朝南'},
  M01: {gridArea:'1 / 2 / 2 / 4', short:'穿衣镜'},
  S02: {gridArea:'2 / 1 / 3 / 3', short:'矮凳'},
  A01: {gridArea:'2 / 4 / 4 / 5', short:'软帘'},
  O08: {gridArea:'4 / 2 / 5 / 4', short:'门槛'},
};
const floorColors: Record<string, string> = {
  SC_F_CARPET:'#eacbd5', SC_F_STONE:'#d4c9c8', SC_F_TIMBER:'#e5ccb0', SC_F_CEMENT:'#d2d3d2',
};

export function ScenePlan({choice}: {choice: Choice}) {
  const anchors = sceneAnchors(choice);
  const points = anchors.filter(object => Object.hasOwn(casePoints, object.id));
  const rectangular = !choice.custom_values.layout?.trim() && choice.selections.layout?.[0] === 'SC_L_SINGLE';
  const floor = choice.custom_values.floor?.trim() ? undefined : choice.selections.floor?.[0];
  const pink = floor === 'SC_F_CARPET' || points.some(object => ['S01','W01'].includes(object.id));
  const fitting = points.some(object => ['M01','S02','A01','O08'].includes(object.id));
  return <section className="quiet-note scene-plan" aria-label="场景空间与接触点">
    <h4>场景空间与接触点</h4>
    {rectangular && pink !== fitting && <figure>
      <figcaption>北侧主墙 · 方位示意</figcaption>
      <div className="scene-plan-grid" style={{'--scene-floor': (floor && floorColors[floor]) || '#e8e9e7'} as CSSProperties}>
        {points.map(object => <span key={object.id} style={{gridArea:casePoints[object.id].gridArea}}>
          {object.id} {casePoints[object.id].short}
        </span>)}
        {floor === 'SC_F_CARPET' && <small style={{gridArea:'3 / 1 / 4 / 4'}}>R01 短绒地毯</small>}
      </div>
      <figcaption>南侧观察区 · 示意位置随选项更新</figcaption>
    </figure>}
    {anchors.length > 0 ? <ul>{anchors.map(object => <li key={object.id}>
      <strong>{object.name}</strong> · {object.position}
      <small>{object.contacts.length ? object.contacts.map(kind => contacts[kind]).join('、') + ' · ' + object.point : '无已确认接触用途'}</small>
    </li>)}</ul> : <p>当前没有选定可引用的场景实体。</p>}
  </section>;
}

export function SceneSources({context, adopted, onRemove}: {
  context: SceneContext; adopted: boolean; onRemove?: () => Promise<void>;
}) {
  const {inputs, sourceId, hasRecipe} = context;
  return <section className="quiet-note" aria-label="本次场景来源">
    <h4>本次场景来源</h4>
    <p>主样片 {inputs?.source && sourceId ? '已勾选' : '未就绪'} · 主白模 {inputs?.white && inputs.whiteId ? '已勾选' : '未就绪'} · 配方 {inputs?.recipe && hasRecipe ? '已勾选' : '未就绪'}</p>
    <p>图片在工作台选择。只沿用其中已确认的场景内容。</p>
    {adopted && onRemove && <button className="text-button" type="button" onClick={() => void onRemove()}>
      移除本次场景布景与道具
    </button>}
  </section>;
}

export function ScenePresetScope({lib, value, onChange}: {
  lib: Library; value: string; onChange: (value: string) => void;
}) {
  return <label className="field">预设载入范围<select aria-label="场景预设载入范围" value={value}
    onChange={event => onChange(event.target.value)}>
    <option value="">整套场景</option>
    {lib.variables.map(field => <option key={field.id} value={field.id}>仅{field.name}</option>)}
  </select></label>;
}

export function PoseSceneTargetPicker({choice, target, codes, binding, onSelect}: {
  choice?: Choice; target: SceneTargetKey; codes: readonly string[];
  binding?: SceneTargets[SceneTargetKey]; onSelect: (object?: {id: string; name: string; point?: string}) => void;
}) {
  const required = sceneContactKinds(target, codes);
  const options = sceneAnchors(choice).filter(object => required.every(kind => object.contacts.includes(kind)))
    .map(object => ({...object, point:sceneContactPoint(object,required)}));
  if (!options.length && !binding) return null;
  return <label className="field">{sceneTargetNames[target]} · 场景物件<select aria-label={sceneTargetNames[target] + '场景物件'}
    value={binding?.id ?? ''} onChange={event => onSelect(options.find(item => item.id === event.target.value))}>
    <option value="">手动描述已确认物件</option>
    {binding && !options.some(object => object.id === binding.id) && <option value={binding.id} disabled>{binding.name}（当前不可用）</option>}
    {options.map(object => <option key={object.id} value={object.id}>{object.name} · {object.point}</option>)}
  </select></label>;
}
