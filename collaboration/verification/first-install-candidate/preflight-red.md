# 首次实包加载失败

固定制品源码 `b7d986080ffac1ebd97a4fd6df111be54350f7e2`。候选文件与 ZIP 校验通过。Chromium 148.0.7778.96 新资料实际启动后，旧副本的 ID 没有出现在 Extensions.getExtensions。等待十秒再次检查亦为空。随后使用另一份全新临时资料，仅向同一程序目录发 Extensions.loadUnpacked。浏览器给出的原文如下。

~~~
Protocol error (Extensions.loadUnpacked): 'content_security_policy.extension_pages': Insecure CSP value "blob:" in directive 'worker-src'.
~~~

两份制品采用相同 CSP。此次失败发生于写入合成资料之前，未执行助手、任务、模型或现用扩展操作。保留原失败及制品，不计入正式 PK01/PK02 通过。
