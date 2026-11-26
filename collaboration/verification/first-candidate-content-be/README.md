# 五卡内容升版联验

修复后的 0.1.67.1 和 0.1.67.2 实包均已完成五卡交叉复核。[C06 结果、固定哈希与复跑方法](C06/交叉复核.md)。下文保留纯数据阶段的原失败记录。

现用 .67 与离线 #103 在这两份目录上相同。五卡生产数据候选为 1a9fe73cb34068ffd8472440a0c904af7376ab40。PS31 保持 r1。

| 证据 | 范围和结果 |
|---|---|
| option-equivalence.json | 两次分别从固定源码编译目录，六库顺序及完整摘要相等。PL-F07-01、PL-F07-02、PS25、PS37、PS43 的有效 owner/变量行分别为 8、8、11、14、13。包含实际选项和两版摘要与简报。 |
| data-only-upgrade.json | 合成 r1 写入、冻结、导出，随后用纯数据 r2 打开原持久库。五张旧草稿生成失败且撤销过期。PS31 对照成功。导入另一个库后的旧冻结历史和附件可读。 |
| browser-catalog.json | 隔离 Chromium 从工作台打开目录，检查五张新卡两版手动简报、两条角色说明、旧预览拒绝、原造型和持握、参考图数量，以及 PS31 的 r1。 |
| data-only-guard-results.json | 11 种负向变体，另验队列写入 CAS 和重复撤销。纯数据版本阻断所有旧版本，负例拒绝本身不足以判定兼容通过。PS31 原流程能通过两项独立断言。 |

在研究工作树根目录执行下列命令。需要本机可读取 #103 和纯数据候选的 Git 对象。所有输入为合成单像素、合成人物卡与本地草稿。

```powershell
node --import tsx collaboration/verification/first-candidate-content-be/prove-options.mjs
node --import tsx collaboration/verification/first-candidate-content-be/upgrade.mjs
npm run check
npm run build
node --import tsx --test --test-concurrency=2 "tests/*.test.ts"
node tests/portrait-look-catalog-host.cjs dist/be-browser
```

浏览器脚本读取环境变量 PLAYWRIGHT_CORE、CHROMIUM_PATH，使用临时工作资料和解包副本，关闭 Native Messaging、外网访问和内容脚本。测试读取正常生成预览和撤销。记录的纯数据候选常规回归为 679/679，类型检查和构建成功；升版专项按上述真实阻塞单列。

### Chromium 同资料升级

`browser-upgrade.cjs` 接受 r1 与候选两个已构建扩展目录。每张卡分配独立临时 Chromium 资料，旧包经真实工作台接口采用一项后退出；同一资料重启到新包，再读取生成预览、历史和撤销。均检查实际目录修订及同一 creationKey。两版都是 .67 时，临时资料内原 Service Worker 缓存会保存在测试隔离目录中，确保 Chromium 载入新脚本。IndexedDB 和扩展本地存储原位保留。浏览器的外网权限及 Native Messaging 已在测试副本关闭。该项只验本地生成预览和撤销，任务队列计数始终为零。

```powershell
node collaboration/verification/first-candidate-content-be/browser-upgrade.cjs dist/be-browser-r1/dist/extension dist/extension
```

data-only-browser-upgrade.json 复现五卡升级后原回执生成、撤销失败，PS31 全冻结字段一致、撤销成功。PS37 使用精简模式，其余用完整模式。
