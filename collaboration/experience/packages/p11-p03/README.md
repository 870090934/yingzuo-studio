# P11 资产系统与 P03 多分类反推实施配置包

源码核查起点为 `0c1ff523a9f31a22a1efc98f4a6bc7fc9dd5f5e2`，实际业务基准为 `31351a7de0aeb8652dac9d379c00729428c357ee`。本包用于审批后续切片。证据以固定版本的源码、可复跑的测试和原分支的归属为准。设计中的字段、返回和状态不得直接计为已接通。

## 使用顺序

1. 读取[原统一台账](../../../verification/unified-backend-p06/后端剩余任务台账.csv)中 P11、P03 各两行，关联 P13 的 VIKO 历史。原 60+15 验收的整项状态沿用已签署的基线。
2. 先看 [P11 分包](p11/) 和 [P03 分包](p03/)，按真实资产、结果、Job 及授权的所有者确认适用范围。
3. 结合[跨模块准入与回退](跨模块准入与回退.md)审核具体切片。总控共同基线测试结果在[原宿主离线定向](baseline/原宿主离线定向.tap)。
4. 独审针对完整配置包提交号单独固定报告。正式开发逐片另行授权。

## 共同基线验证

Windows、Node 24.16.0，使用同依赖的隔离工作树。在本包根仓库执行以下命令（PowerShell）。只用仓库测试夹具。十二个原测试文件共 77 项，全部通过、零跳过；测试覆盖资产与图片用途、分类预览和动作、历史备份及专业反推旧入口。请分别读取两份分包的条目级证据，真实通道报价、供应商回执和外源许可仍需各自凭证。

```powershell
$cases = 'asset-retention','asset-intake','asset-access','backup','series-final-backup','category-reverse-preview','category-reverse-actions','category-reverse-runtime','category-reverse-professional','professional-reverse-protocol','professional-reverse-jobs','professional-reverse-adoption' | ForEach-Object { "tests/$_.test.ts" }
node ./node_modules/tsx/dist/cli.mjs --test --test-reporter=tap --test-concurrency=1 @cases
```

## 建议给负责人的第一项授权

先授权 P11 L2 的旧作品引用与回退保护，只使用合成旧档。其验收要比较引用字段明确为空、缺失和类型错误三种形状，读回删除及 ZIP 导入前后的资产、字节、引用和原归档，批准范围以独审逐片结论为准。通过后再以 L1 混合引用组合回归收口。P03 A 的既有入口和 B 的隔离分轨回归可以独立安排；涉及跨模块保存、参考、发送及复制的动作先满足 P11 的对应访问条件。真实外图与远端供应商另设授权，不影响本地切片顺序。
