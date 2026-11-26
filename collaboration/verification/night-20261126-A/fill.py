"""Fill the original A matrix using actual probe and suite evidence. Run from this directory."""
import csv, json
from pathlib import Path
p = Path(__file__).resolve().parent
ev = p / "evidence"
probes = json.loads((ev/"probe.json").read_text(encoding="utf8"))
lines = (ev/"verify.log").read_text(encoding="utf8")
assert "ℹ pass 640" in lines and "ℹ fail 0" in lines
browser = json.loads((ev/"verify-professional-reverse.log").read_text(encoding="utf8"))
rpc = {r["id"]:r for r in map(json.loads,(ev/"transactions.log").read_text(encoding="utf8").splitlines())}
plan = json.loads((ev/"plan.log").read_text(encoding="utf8"))
notes = """MU_LINER_UP 仅改眼线，保持 face-A 与原身份快照。
HA_FORM_BOB 单改齐颌短波波；身份附件与五官来源未变。
身份保留只选「人物」，TX03 当次生效，但旧卡原文「肤质必须重度磨皮」仍作为辅助描述发出。像素结果未知。
本次衣装生效，关闭的样片不在附件中；全量另走 JobManager 的拆解图及身份附件捕获。
PE_BASE_TURN 不移除 WA_DRESS_TRIM_CUFF 或 WA_CHEST_ROUND。断言用数据库真实文案「两圈袖口及各自接缝」。
S01 绑定坐姿，删除支撑物后编译拒绝；未绑定座椅的自然语言不在此保证内。
P01 绑定右手握扇，清空 prop 后编译拒绝；单凭文字提及折扇不构成锚点。
S11 近景和 LG10、PH09 均保留，编译器明确身材与透视的归属。无成片人体测量。
F03-01 的 F08/S10 输入叠加锁定 F10/R02，颜色仅 H01 保肤，画幅保持3:4。验证库编译与快照，不代表自动关联主灯。
真实灯层 LK02 锁定时 RGB 写入被拦。解锁后 LC13 取色会清除 LK 并保留其余灯层。
EL02 配合 IS08/DN05/FG07/NR05，各正文只出现一次，画质 preview.issues 为空。强保噪与强降噪需要确认，无统一组合提示。
锁定 PC_A01_TONE 的自定义青灰与背景丝印块共同入文，真人保持摄影质感。验证文字与快照。
背景丝印主体免转译且只发勾选人物图。另跑整幅转译授权失效测试。
移除 W01 后，窗后薄雾 window_mist 仍引用其已不存在的文字目标。当前没有共享目标有效性检查。
移除 M01 后，reflection_mismatch 仍引用该旧镜面。与 A14 同根但独立输入复现。
九镜逐镜冻结同一身份，仅第三镜含指定姿态。
仅第三镜取消样片，其余八镜的附件顺序仍是样片、人物。
镜头重排后保持原 shot.id，先前快照顺序不变。
第五镜单独 interrupted，恢复查询原 Native ID。九镜实际 submit 9 次、作品9份。
反推面部行只供观察，发型保留阻断。任务详情初始勾选为空。
第二窗保存新文字后原预览拒绝；重新核对只写相机 S10。
专业模式下旧「确认输出」仍使用原模板和变量；独立回执写入旧字段。
MU_LIPS_BRICK 单改唇色，切预设后仍保留锁定的 WA_CHEST_ROUND。
低位雾带 ground_mist 与背景丝印为独立模块，两者都进入编译正文。
实点现有摄影组合，只写所选镜头配置器。未选灯光及手写正文保持。此处观测的是配置器状态，不宣称已采用到生成草稿。
预览前没有写回按钮；预览后草稿仍未改，确认后 S04→S10，锁定 R01 保持。
作品局改实际快照仅当前图及明确的局改参考；原历史参考及原人物附件未传。
同一备份实存旧任务及新专业反推，导入后分别读回原回执，拒绝不一致的新格式。
实际采用 PS01 相机，再经草稿 CAS 移除艺术块。旧冻结仍含丝印，新冻结无丝印，采用回执、相机与手写原文保留。
仅调整唇峰的相对形态，传当前作品唯一底图，历史身份一致，明确保留口宽、唇量与嘴角。""".splitlines()
assert len(notes)==30
with (p/"test_matrix.csv").open(encoding="utf-8-sig",newline="") as f:
 reader=csv.DictReader(f); rows=list(reader); fields=reader.fieldnames
for i,row in enumerate(rows,1):
 k=row['case_id']; row['finding']=notes[i-1]
 row['runtime_coverage']='EXECUTED'
 if k in probes:
  row.update(actual_status=probes[k]['status'],repro_command='tsx probe.ts',evidence_url='evidence/probe.json#'+k)
 elif k in rpc:row.update(actual_status='PASS',repro_command='tsx transactions.ts',evidence_url='evidence/transactions.log')
 elif k in ['A25','A26']:
  assert plan[k]=='PASS';row.update(actual_status='PASS',repro_command='node plan.cjs (repo root; see README)',evidence_url='evidence/plan.log')
 elif k in ['A20','A21','A22']:
  assert browser[{'A20':'protectedHairAndFaceObservation','A21':'staleRejected','A22':'legacyCapture'}[k]]
  row.update(actual_status='PASS',runtime_coverage='ALREADY_COVERED_RERUN',repro_command='node scripts/verify-professional-reverse.cjs',evidence_url='evidence/verify-professional-reverse.log')
 elif k in ['A27','A28']:
  title='edit compilation uses the current work and selected modification attachments only' if k=='A27' else 'backup validates the independent profile/result together and restores alongside old jobs'
  assert '✔ '+title in lines
  row.update(actual_status='PASS',runtime_coverage='ALREADY_COVERED_RERUN',repro_command='npm test',evidence_url='evidence/verify.log#'+str(next(n for n,l in enumerate(lines.splitlines(),1) if '✔ '+title in l)))
 else:raise ValueError(k)
with (p/"test_matrix.csv").open("w",encoding="utf8",newline="") as f:
 wr=csv.DictWriter(f,fields,lineterminator="\n");wr.writeheader();wr.writerows(rows)
