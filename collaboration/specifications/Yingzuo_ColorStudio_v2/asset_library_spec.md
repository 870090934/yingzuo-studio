# 资产库
建议先复用 meta 表，以 colorStudio:v2: 前缀存储独立记录及迁移标记，避免无必要升级DB；实际备份是否覆盖这些记录必须检查并显式扩展。图片只引用现有 assets/images ID，删除来源图后保留配色并标记来源不可用。每条资产稳定ID、schemaVersion、revision、createdAt、updatedAt、名称、标签、收藏、来源。用 Store.mutate 比较revision，冲突提示重新加载或另存，不覆盖其他窗口。禁止把原图base64写入配色JSON。删除前确认，引用中的配方采用冻结副本。内置预设只读，编辑另存。
