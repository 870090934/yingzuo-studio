import csv, hashlib, json, sys
from pathlib import Path
import openpyxl

origin, current_book, current_csv, output, tree = map(Path,sys.argv[1:])
old=openpyxl.load_workbook(origin,read_only=True,data_only=True)
new=openpyxl.load_workbook(current_book,read_only=True,data_only=True)
def rows(sheet):
    return [list(row) for row in sheet.iter_rows(values_only=True) if any(v is not None for v in row)]
def normalized(row):
    return ["" if v is None else str(v) for v in row]
def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()
assert digest(origin)=="28f6b8c7d32f162c91b1e46bae3af773325cc0042211f6859eac41047ad4f90c"
legacy=rows(old["待选开发切片"])
latest=rows(new["后端剩余任务"])
with current_csv.open(encoding="utf-8-sig",newline="") as stream:
    rendered=list(csv.reader(stream))
assert [normalized(row) for row in latest]==rendered
assert len(legacy)==len(rendered)==31
fields=[(0,0),(1,2),(2,1),(3,6),(4,5),(5,7),(6,8),(7,9)]
for index,(older,current) in enumerate(zip(legacy[1:],rendered[1:]),2):
    for i,j in fields:
        assert normalized(older)[i]==current[j], (index,legacy[0][i],rendered[0][j])
    assert current[3] and current[4],index
spec=tree/"collaboration/experience/spec"
def ids(sheet):
    data=rows(sheet)
    ix=next(i for i,f in enumerate(data[0]) if str(f).lower() in {"id","编号","原号"})
    return [row[ix] for row in data[1:]]
def csv_ids(file):
    with file.open(encoding='utf-8-sig',newline='') as stream:
        return [row["id"] for row in csv.DictReader(stream)]
pairs=[("产品60","acceptance.csv",60),("联动15","联动正反验收.csv",15)]
for sheet,file,count in pairs:
    left,right=ids(old[sheet]),csv_ids(spec/file)
    assert len(left)==len(right)==count and set(left)==set(right),(sheet,set(left)^set(right))
result={"origin_sha256":digest(origin),"xlsx_sha256":digest(current_book),"csv_sha256":digest(current_csv),"rows":30,"unchanged_original_columns":8,"original_values_compared":240,"formats_equal":True,"original_product_ids":60,"original_joined_ids":15}
output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps(result,ensure_ascii=False))
