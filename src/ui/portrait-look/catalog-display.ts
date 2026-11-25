import type {LookSummary} from '../../shared/portrait-look';

// Family metadata is optional so older catalogs keep the same presentation.
export type CatalogLook = LookSummary & {family?:string;researchCoordinate?:string};

const categoryLabels:Record<NonNullable<LookSummary['catalogKind']>,string>={
  portrait:'人像摄影',
  technique:'局部艺术技法',
  layout:'相册版式',
};
const availabilityLabels:Record<NonNullable<LookSummary['availability']>,string>={
  available:'可采用参数',
  partial:'部分参数可采用',
  reference:'仅供参考',
};

export const catalogCategory=(look:LookSummary)=>look.catalogKind?categoryLabels[look.catalogKind]:look.category;
export const isReferenceLook=(look:LookSummary|undefined)=>look?.catalogKind==='layout'||look?.availability==='reference';
export const catalogAvailability=(look:LookSummary)=>isReferenceLook(look)?availabilityLabels.reference:
  look.availability?availabilityLabels[look.availability]:undefined;

export function catalogFamilies(catalog:readonly CatalogLook[]){
  const byCoordinate=[...catalog].sort((left,right)=>
    (left.researchCoordinate??'ZZ').localeCompare(right.researchCoordinate??'ZZ'));
  return [...new Set(byCoordinate.flatMap(look=>look.family?[look.family]:[]))];
}

const searchText=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—−]/g,'-');

export function filterCatalog(catalog:readonly CatalogLook[], {query,category,family,favorites}:{
  query:string;category:string;family:string;favorites?:readonly string[];
}){
  const terms=searchText(query).trim().split(/\s+/).filter(Boolean);
  return catalog.filter(look=>{
    if((category&&catalogCategory(look)!==category)||(family&&look.family!==family)||(favorites&&!favorites.includes(look.id)))return false;
    const fields=[look.id,look.title,look.category,catalogCategory(look),look.description,look.limitation,
      look.family,look.researchCoordinate,...(look.scenarios??[])];
    return terms.every(term=>fields.some(field=>field&&searchText(field).includes(term)));
  });
}

export function catalogIllustrationPath(path:string){
  return /^portrait-look\/figures\/[\w-]+\.(?:webp|avif|png|jpe?g|svg)$/i.test(path)?path:undefined;
}
