import type {AssetMeta} from '../shared/types';
import {isClassifiedAsset} from '../shared/category-reverse-actions';

export function canOpenLocalAssetWorkbench() {
 const url=new URL(window.location.href);
 return window.top===window&&url.pathname==='/index.html'&&
  !['embedded','tool','token'].some(key=>url.searchParams.has(key));
}

export function localMediaChoices(assets:readonly AssetMeta[]) {
 return assets.filter(asset=>asset.deletedAt===undefined&&!asset.pageUrl&&!asset.sourceUrl&&!isClassifiedAsset(asset));
}
