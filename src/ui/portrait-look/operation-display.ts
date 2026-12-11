import type {Difference, Inspection, Mode, Owner, Slot} from '../../shared/portrait-look';

export const ownerLabels = {
  camera_variation: '相机变化',
  photographic_color: '摄影色彩',
  lighting: '光影',
  skin_surface: '肤质',
  female_body: '身材',
  image_quality: '画质',
} satisfies Record<Owner, string>;
export const modeLabels: Record<Mode, string> = {full:'完整', short:'精简'};
export const referenceRoles: Record<Slot['role'],string> = {
  source:'样片', identity:'人物参考', decompose:'拆解参考', white:'白模参考', sketch:'线稿参考', depth:'深度图参考', other:'其他参考', modification:'修改参考',
};
export const changeLabels: Record<Difference['kind'],string> = {
  add:'新增', replace:'替换', remove:'移除', reconfirm:'重新确认',
};

/** Project the server's full confirmation set, in order. Never reconstruct it from the UI selection. */
export function confirmationRows(view: Pick<Inspection, 'differences' | 'confirmationIds' | 'picked'>) {
  if (!view.picked.length || !view.confirmationIds.length) return undefined;
  const byId = new Map(view.differences.map(row => [row.id, row]));
  const ids = new Set(view.confirmationIds);
  if (ids.size !== view.confirmationIds.length || byId.size !== view.differences.length) return undefined;
  const rows: Difference[] = [];
  for (const id of view.confirmationIds) {
    const row = byId.get(id);
    if (!row) return undefined;
    rows.push(row);
  }
  const requested = new Set(view.picked);
  const displayed = rows.filter(row => row.source === 'selection');
  if (requested.size !== view.picked.length || displayed.length !== requested.size ||
      displayed.some(row => !requested.has(row.id))) return undefined;
  const displayedGroups = new Set(displayed.map(row => row.group));
  if (view.differences.some(row => row.source==='derived' && displayedGroups.has(row.group) && !ids.has(row.id))) {
    return undefined;
  }
  return rows;
}
