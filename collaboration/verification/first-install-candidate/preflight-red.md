# 首次实包加载失败

固定制品源码 `b7d986080ffac1ebd97a4fd6df111be54350f7e2`。候选文件与 ZIP 校验通过。Chromium 148.0.7778.96 新资料实际启动后，旧副本的 ID 没有出现在 Extensions.getExtensions。等待十秒再次检查亦为空。随后使用另一份全新临时资料，仅向同一程序目录发 Extensions.loadUnpacked。浏览器给出的原文如下。

~~~
Protocol error (Extensions.loadUnpacked): 'content_security_policy.extension_pages': Insecure CSP value "blob:" in directive 'worker-src'.
~~~

两份制品采用相同 CSP。此次失败发生于写入合成资料之前，未执行助手、任务、模型或现用扩展操作。保留原失败及制品，不计入正式 PK01/PK02 通过。

## 后续实包反例

| 制品固定 SHA | 实际输入与结果 |
| --- | --- |
| `b3e666ddd2cdea02086103a33fb2efb72b6a3480` | 两版在全新资料页均报 `React is not defined`。后台 state 成功，工作台 body 为空。 |
| `dd31832a26b077f64f0e6f08b79cd7720df9495b` | 修正 JSX 后，单独加载新版可打开助手；同一 profile 从旧到新加载时，浏览器登记显示新目录、新版本，浏览器逐文件 SHA 与新版 ZIP 一致，但后台 `agent.open` 返回旧版的「不支持的操作」。 |
| `3056da0fb4854cbe73a1448ed36d866f17f47ad8` | 版本专属后台文件名使部分升级实测成功，但交替启动仍可复现升版时前台留在「读取本机图片、人物卡和任务记录…」，回退时没有后台接收方。使用同一专用资料对照，仅在每次关闭后保留式移开合成 profile 的 `Default/Service Worker` 缓存，新旧两个正文和四次后台版本行为均恢复。正式验收要求实际启动器实施切换。 |

上表为实际隔离 Chromium 或制品启动器访问结果。候选制品、临时资料和原失败记录分别保留，均未使用真实用户数据库。
