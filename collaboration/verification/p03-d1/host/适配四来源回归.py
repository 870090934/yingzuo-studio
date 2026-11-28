"""复用 A 的实际四来源探针，只更新 D1 的正文读取和旧版本样本形状。"""
from pathlib import Path
import sys

original, target = map(Path, sys.argv[1:])
script = original.read_text(encoding='utf-8')
changes = [
    ("const originalOut=await host(outRequest);",
     """const originalOut=await host(outRequest);
 assert.equal(originalOut.text,undefined);
 const bodyRequest={op:'read-overall',identity:originalOut.identity,resultRevision:1,purpose:'view'};
 const {text:originalText}=await host(bodyRequest);"""),
    ("originalOut.text);", "originalText);"),
    ("includes(originalOut.text)", "includes(originalText)"),
    ("strip:['trace','recipe']", "strip:['trace','recipe','overallVersioned']"),
    ("{table:'meta',id:batchKey,path:", "{table:'meta',id:'category-reverse:grant:'+outputId,path:['value'],strip:['overallRights']},\n   {table:'meta',id:batchKey,path:"),
    ("assert.equal(response.data.text,originalText);", "assert.equal(response.data.text,undefined);assert.equal((await host(bodyRequest)).text,originalText);"),
    ("await panel.locator('.category-reverse-shown pre').waitFor();", "await panel.locator('.category-reverse-shown pre').filter({hasText:originalText}).waitFor();"),
]
for before, after in changes:
    assert before in script, before
    script = script.replace(before, after)
target.write_text(script, encoding='utf-8')

