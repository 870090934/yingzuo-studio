import type {Template} from './types';

export function textRecipeExport(rows:Template[]){
  const templates=rows.filter(row=>!row.deletedAt).map(row=>{
    const {id,kind,name,description,category,instruction,preserve,change,mode,count,ratio,batch,
      identityStrategy,version,sortOrder}=row;
    const variables=row.variables.map(({key,required,defaultValue,type,minimum,maximum,maxLength,values})=>
      ({key,required,defaultValue,type,minimum,maximum,maxLength,values}));
    const preserveFrom=row.preserveFrom&&{identity:row.preserveFrom.identity,reference:row.preserveFrom.reference};
    return {id,kind,name,description,category,instruction,preserve,change,mode,count,ratio,batch,
      identityStrategy,version,sortOrder,variables,preserveFrom};
  });
  return {format:'portrait-studio-text-beta-input' as const,schema:1 as const,templates};
}
