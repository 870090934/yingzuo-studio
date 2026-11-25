import type {LookSummary} from '../../shared/portrait-look';

// Older workers only return the base summary. Catalog capabilities are additive.
export interface CatalogLook extends LookSummary {
  catalogKind?:'portrait'|'layout'|'technique';
  availability?:'available'|'partial'|'reference';
  limitation?:string;
  scenarios?:readonly string[];
  illustrations?:readonly {src:string;alt:string;caption?:string}[];
}

const categoryLabels:Record<NonNullable<CatalogLook['catalogKind']>,string>={
  portrait:'人像摄影',
  technique:'局部艺术技法',
  layout:'相册版式',
};
const availabilityLabels:Record<NonNullable<CatalogLook['availability']>,string>={
  available:'可采用参数',
  partial:'部分参数可采用',
  reference:'仅供参考',
};

export const catalogCategory=(look:CatalogLook)=>look.catalogKind?categoryLabels[look.catalogKind]:look.category;
export const isReferenceLook=(look:CatalogLook|undefined)=>look?.catalogKind==='layout'||look?.availability==='reference';
export const catalogAvailability=(look:CatalogLook)=>isReferenceLook(look)?availabilityLabels.reference:
  look.availability?availabilityLabels[look.availability]:undefined;

export function catalogIllustrationPath(path:string){
  return /^portrait-look\/figures\/[\w-]+\.(?:webp|avif|png|jpe?g|svg)$/i.test(path)?path:undefined;
}
