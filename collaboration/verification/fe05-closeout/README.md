# FE05 收尾

开发基线为总控验收的 FE05 `33154a5f0859e2ee93ea63820560e9dd791c1961`。采用、撤销、连续回执等既有验收沿用。 [总控验收](https://github.com/870090934/yingzuo-studio/pull/41#pullrequestreview-6064014862)

## 收尾行为

- 「核对原操作」保持只读。服务声明恢复能力且确认查不到登记时，才显示「结束未提交请求」。由后台结束并封存原编号，前端收到明确终态后解除同稿的待核对。
- 目录为空时按当前创作读取独立历史。回执继续显示原人物、风格和逐项变化。
- 「设置 → 完整资料备份」可选择恢复草稿及回执。默认普通导入。选中后以实际导入结果反馈，已有草稿冲突时保留文件与用户选项。
- 工作台按当前创作的实际能力反馈，普通输入和不相关历史作品沿用既有可用性。Look 生成等 D 阶段。

## 定向验证

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run build
$env:PLAYWRIGHT_CORE = '<playwright-core 包目录>'
$env:CHROMIUM_PATH = '<Chromium 可执行文件>'
node collaboration/verification/fe05-closeout/host.cjs
```

定向验收使用真实扩展和隔离合成资料。脚本不启用本机桥、不访问外部网站，结果默认写入系统临时目录 `yingzuo-fe05-closeout`。
