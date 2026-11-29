/** B13 areas are presentation and routing hints. Only the original host can authorize an edit. */
export const directorSuggestionAreas = {
  reference: {name:'参考素材', owner:'原参考选择器', guidance:'注明资产 ID、修订、具体视角和预期用途。展示、选为参考与实际随请求发送分别核准。'},
  profession: {name:'专业设置', owner:'原参数库', guidance:'给出库、字段、选项、版本和可见判据；独立灯须有启用的稳定实例。确认交原配置器或已映射的受信预览。'},
  editor: {name:'创作编辑', owner:'P06 草稿', guidance:'注明稿域、稿和段落修订，区分手改、锁、排除及建议替换的原句。文本采用需独立勾选。'},
  local_edit: {name:'局部修改', owner:'原作品局改', guidance:'绑定父作品、目标叶区、人物或物件与本轮修改要求；说明相邻保留区。局改正文仅作用于该稿。'},
  generation_options: {name:'生成参数', owner:'工作台执行预检', guidance:'核对已选模型实际支持的画幅、数量和单次预算。缺模型能力或报价时留待预检。'},
  plan: {name:'整套方案', owner:'原方案库及各参数所有者', guidance:'分列已存方案 ID、修订、各项目的主辅来源和差异。跨所有者缺少共同事务时仅分项建议。'},
} as const;

export function describeDirectorSuggestionArea(target:string) {
  return Object.hasOwn(directorSuggestionAreas,target)
    ? directorSuggestionAreas[target as keyof typeof directorSuggestionAreas]
    : undefined;
}

export function directorSuggestionInstructions() {
  const areas=Object.entries(directorSuggestionAreas).map(([area,{name,guidance}])=>area+'（'+name+'）：'+guidance);
  return ['建议按实际目标填写 suggestions.target；可分项提出，不补齐无关类。未映射的原话保留在 advice，未知前提放入 unknowns。建议面板与对话卡应引用同一来源修订；查看、反馈和忽略均不代表采用。',
    ...areas].join('\n');
}
