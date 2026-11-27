# P04／P08 独立审核证据

本目录的 TypeScript 不参与运行包，供总控、主开发与 DEV-B 联审。代码直接调用既有只读 Store 适配器与分镜编译器。合成权限来自测试宿主，仅用于核结构、过期和撤权，逐图传输角色样例使用人为构造的同源回执。

## 复跑

在 #115 同基线的隔离源码树使用 Node 24 和锁定依赖。

```powershell
npm ci --offline --no-audit --no-fund
npm run check
$probe = 'collaboration/verification/full-experience-dev-b/read-only-review.test.ts'
.\node_modules\.bin\tsc.cmd --ignoreConfig --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022,DOM,DOM.Iterable --resolveJsonModule --skipLibCheck --esModuleInterop --types node,chrome,react,react-dom $probe
node --import tsx --test $probe
node --import tsx --test tests/global-agent-g1.test.ts tests/storyboard.test.ts tests/category-reverse-actions.test.ts
node --import tsx --test --test-concurrency=1 'tests/*.test.ts'
```

## 本轮记录

- Node v24.16.0。类型检查、审核样件严格类型检查通过。样件 6/6（末轮约 0.52 秒），原定向 20/20（约 1.63 秒），串行原回归 746/746（约 163.52 秒）。
- 已验真实只读路径仅访问 creations/jobs/assets，事务全为 readonly，所有数据表前后相同。B11 对冻结前后两份已授权投影执行纯比较，测试确认原输入不变、无批准或操作编号。现用宿主中权威签批、账本和执行计数的跨入口联验尚未运行。
- 同 ID 原请求出现两次时凭位置分别还原 source／identity。不同 attempt、缺记录及同位置冲突返回未知。真实来源接线保持归档选图，原 attempt 未联验时不会补逐项角色。
- Series 用原九镜计划非连续选两镜，编译输出仍依计划顺序。本地普通素材无父作，已有工作使用真实 Creation 的底图。此证据未点击产品入口和新多选控件。分镜依赖与预算、正式片和回退保留在后续验收。
- 所有实验使用隔离数据库或合成通道，运行代码和本机安装未变。正常产品浏览器操作、模型实测及产品矩阵仍待准入。
