"""Update the 60+15 matrix with integration evidence, retaining every historical field."""

from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re

SCOPE = Path(__file__).resolve().parent
PRIOR = SCOPE.parents[1] / "unified-backend-p06" / "scope"
NAME = "原60产品与15联动验收矩阵.csv"
INTEGRATION = "16b5e911c2cb02cf1a98df67f66703a47a4dc755"
SOURCE = "93dc2ba3f39c624a601c460f892b40f306f2c070"
HERE = "evidence-93dc2ba/"
ASSETS = "../assets/evidence-16b5e91/"
S0 = "four-stages"
S1 = "draft-targets"
S2 = "product-s6-s2-workbench"
S3 = "product-s3-scope-live"
S3_ID = "product-s3-scope-identity"
S4 = "product-s4-director-live"
S4_SERIES = "product-s4-series-impact"
S5 = "bridge-s5-execution-live"
S5_UI = "bridge-s5-ui-confirm"
S5_SERIES = "bridge-s5-series-and-processing"
S5_IMAGE = "bridge-s5-bytes-and-attempt"
S5_HISTORY = "bridge-s5-cross-draft-late-reverse"
S5_GRANT = "bridge-s5-receipt-policy-revision"
S5_SELECT = "bridge-execution-checkbox"
S6 = "bridge-s6-catalog-guards"
A = "p03-a"
B = "p03-b"
C = "p03-c"
D = "p03-d1"
JOINT = "combined-workbench"

# Each entry names only the scope observed during this integration.
FRESH = {
    "P00-01": ("标准工作台及复制旧稿入口可重新启动，读取不新增执行", S0, S1),
    "P00-02": ("旧窗修订、关闭或切稿后迟到守卫，同原号仅一次提交并可恢复", S1, S5_HISTORY),
    "P00-03": ("会话撤权、原号不可跨稿披露、失权票不得执行", S4, S5_GRANT, S5_IMAGE),
    "P02-03": ("四次启动实证保留旧原文、未知字段和新副本，分叉拒覆盖", S0, S2),
    "P02-04": ("同图换稿、迟到返回及原任务核对均保持目标绑定", S1, S5_HISTORY, A),
    "P03-01": ("原反推从工作台加载，分类面板配置只在当次会话保存", A, S1),
    "P03-02": ("四个入口、十类枚举、显式等值覆盖；仅整体不创建分类，同批也可并存", A, JOINT),
    "P03-03": ("图成功文字失败，只重试绑定的文字轨；原号、取消意图、未知计量和图像字节均核验", B, JOINT),
    "P03-04": ("分类三动作、逐用途拒绝与旧历史；整体副本、指定 P06 草稿采用/撤销和原号恢复", C, D, JOINT),
    "P04-02": ("S3 只对注册来源及专业叶编译；锁、贡献并存、选择和撤回按授权", S2, S3, S4),
    "P04-04": ("当前采纳回执撤销保留后续手写，同值再采用仍核来源代次", S2, S3),
    "P05-01": ("两个受信导演入口产生同一差异；取消、显式确认及精确撤销", S4, S4_SERIES),
    "P05-02": ("会话撤权、迟到、跨域和旧原号隔离", S4, S5_GRANT),
    "P06-01": ("四域读取及编译、旧稿副本、原文保持与局改父图", S0, S1, S2, S3, S5_SERIES, D),
    "P06-02": ("手改、排除、复原、自由全文、锁、无关 owner 修改及撤回后同值重采", S2, S3, S4),
    "P06-03": ("旧反推、换源并发、显式保存、跨窗丢回包按原号核对", S1, S4, S5_HISTORY, S5_UI, JOINT),
    "P06-04": ("执行预检、发送掩码和被消费模板/人物卡 CAS；只承认证据支持的原 attempt", S5, S5_SERIES, S5_IMAGE, S6),
    "P07-02": ("P03 原图轨成功后定向重试文字及原任务恢复；P06 未决回执原号重查", B, S5_UI),
    "P07-03": ("确切局改父作、原附件和原尝试；通道缺附件证据时显示未知", S5_SERIES, S5_IMAGE),
    "P08-02": ("非连续镜、重排后稳定镜 ID、有效计划修订和锁；局改父作独立", S1, S4_SERIES, S5_SERIES),
    "P08-04": ("已有正式片 ZIP 闭包、原收据、keep/copy 重放键和并发保护", "../assets/evidence-16b5e91/p11-l2-zip-and-old-reader.json"),
    "P10-01": ("人物卡主照片及显式附图选择在隔离制品按原人物入口保留；P06 只核本次消费的人物卡", "../assets/evidence-16b5e91/p10-dependency.json", S6),
    "P11-01": ("已登记库浏览和缩略图缓存、跨会话筛选及分类素材的用途投影", "../assets/evidence-16b5e91/p11-g01-visible-cache.json", C),
    "P11-02": ("分类保存与引用独立、加入不自动发送；持久原图回收后停止正文读取并支持恢复", "../assets/evidence-16b5e91/p11-l1-mixed.json", C, JOINT),
    "P11-03": ("混合引用逐项复核、跨稿持久引用阻止 purge；移除前后及只读旧档的边界", "../assets/evidence-16b5e91/p11-g03-persistent-closure.json", JOINT),
    "P12-01": ("旧原稿、反推历史的缺输入和缺配方保持；旧读端回退可读", S0, A, D),
    "P12-02": ("被使用模板改版使执行票失效且零写；无关模板不阻断", S6),
    "P12-03": ("同图同批原反推、分类处置和 P06 草稿显式交接；本次所消费模板单独校验", JOINT, S6),
    "P13-01": ("发送遮罩与本地保留分开，旧票不得发送已替换字节", S2, S3_ID, S5, S5_IMAGE),
    "P13-02": ("正文清空、禁用、未知与迟到原反推保持各自语义", S1, S2, S5_HISTORY),
    "P13-03": ("局改父作品/底图、加工历史、确切依赖和跨作拒绝", S1, S5_SERIES),
    "P13-04": ("加工输出改选等待旧票撤销，取消后不得执行且正确冻结", "product-s5-ui-confirm", S5_UI, S5_SERIES, S5_SELECT),
    "P14-03": ("四次启动旧读端回退、覆盖拒绝、ZIP 损坏和混装关联保护", S0, "../assets/evidence-16b5e91/p11-l2-mixed-v3-origins.json", "../assets/evidence-16b5e91/p11-l2-zip-and-old-reader.json"),
    "P14-04": ("未知原号只查、不重发；无真实通道制品不派发", S1, B, D, "p03-d1-stock"),
    "API-03": ("设置变更后仅实际消费对象影响执行预检，旧票有可见拒绝", S5, S6),
    "API-05": ("原票、原 Job/attempt 与本次附件证据各自核对；缺通道印证标未知", S5_IMAGE, S5_SERIES, B, A),
    "AG-03": ("双入口等价；只读预览、零写取消及原号撤销", S4),
    "AG-04": ("授权系列实际继承镜、锁和单镜边界；未准的字段不能被导演采用", S3, S4, S4_SERIES),
    "X-01": ("按原 Job/阶段选下游依赖，只派发明确确认的执行票", S5_SERIES, S5_SELECT),
    "X-02": ("真 owner/贡献及来源代次、结构化差异和同值去重；跨模块分类采用不改 P06 原稿", S2, S3, S4, JOINT),
    "X-03": ("稳定镜及原计划修订，非连续镜的冻结和版本/字节来源守卫", S1, S5_SERIES, S5_IMAGE),
    "X-04": ("已选用的人物或模板 revision 参与守卫；P11 分类资产按用途及当前有效性读回", S6, C, JOINT),
    "X-05": ("旧读端实际四阶段、同图跨稿不漏写和同次执行/原冻结的部分组合", S0, S2, S5, S5_SERIES),
}

REMAINING = {
    "P03-02": "正式供应商及有权配方验证独立安排。仅用合成来源。",
    "P03-03": "正式供应商结算和真实网络中断结果另验。原未知计量保持未知。",
    "P03-04": "VIKO 私有结构、十二栏批量收录及真实配方不在本轮。",
    "P06-01": "真实资料和远端模型同一流程待授权；此轮仅合成。",
    "P06-04": "同一真实通道的实际附件证明、专业生成效果与费用待授权。",
    "P11-02": "外部素材的逐图权利与真实供应商发送仍独立。",
    "P11-03": "其他整理操作的整项状态及非本轮迁移后数据另行验证。",
    "P14-04": "实际装机与正式发布另行准入。未知费用不改判。",
}
EXTRA = ["统一候选旧整项状态", "统一候选已证子合同", "统一候选证据", "统一候选整项剩余", "统一候选SHA", "统一产品SHA"]


def links(keys):
    result = [key if key.startswith("../") else HERE + key + ".json" for key in keys]
    assert all((SCOPE / path).is_file() for path in result), result
    return " | ".join(result)


def main():
    source = PRIOR / NAME
    with source.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        fields = reader.fieldnames
        historical = list(reader)
    assert fields and len(historical) == len({row["原号"] for row in historical}) == 75
    assert Counter(row["矩阵"] for row in historical) == {"产品60": 60, "联动15": 15}
    assert set(FRESH) <= {row["原号"] for row in historical}
    previous_references = ("本轮专项证据", "既有 S6 专项证据")
    fresh_rows = []
    for row in historical:
        row_id = row["原号"]
        for column in previous_references:
            for path in filter(None, row[column].split(" | ")):
                assert (PRIOR / path).is_file(), (row_id, path)
        entry = FRESH.get(row_id)
        historical_remaining = row["原剩余条件（结合增量阅读）"]
        addition = REMAINING.get(row_id)
        remainder = historical_remaining + ("。本轮补注：" + addition if addition else "")
        fresh_rows.append(dict(row, **{
            EXTRA[0]: row["整项证据等级"],
            EXTRA[1]: entry[0] if entry else "本轮未登记该整项的新增 DEV-B 实证，沿用原范围和证据等级。",
            EXTRA[2]: links(entry[1:]) if entry else "",
            EXTRA[3]: remainder,
            EXTRA[4]: INTEGRATION,
            EXTRA[5]: SOURCE,
        }))
    output = SCOPE / NAME
    with output.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=[*fields, *EXTRA], lineterminator="\n")
        writer.writeheader()
        writer.writerows(fresh_rows)
    with output.open(encoding="utf-8-sig", newline="") as stream:
        readback = list(csv.DictReader(stream))
    assert [{key: row[key] for key in fields} for row in readback] == historical
    assert all(re.fullmatch(r"(?:P\d\d|API|AG|X)-\d\d", row["原号"]) for row in readback)
    summary = {
        "integration": INTEGRATION, "product": SOURCE, "rows": len(readback),
        "sections": dict(Counter(row["矩阵"] for row in readback)),
        "historicalWholeRowGradesPreserved": dict(Counter(row["整项证据等级"] for row in readback)),
        "rowsWithFreshSubcontractEvidence": len(FRESH), "rowsWithHistoricalCoverageOnly": len(readback) - len(FRESH),
        "matrixSha256": hashlib.sha256(output.read_bytes()).hexdigest(),
    }
    (SCOPE / "matrix-validation.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
                                                  encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
