export const assetRelationsOperation='asset.relations';

export type RelatedEntity=
 | {kind:'asset';id:string;title:string}
 | {kind:'categoryText';id:string;title:string;sourceId:string;revision:number}
 | {kind:'structureAnalysis'|'reversePrompt';id:string;title:string;sourceId:string};

export type AssetRelationTask=
 | {kind:'job';id:string;title:string}
 | {kind:'category';id:string;sourceId:string;view:'category'|'overall';title:string;outputId?:string};
export interface AssetRelation {
 related:RelatedEntity;
 direction:'input'|'output';
 relation:'generation'|'preparation'|'classification'|'continuation'|'structureAnalysis';
 purpose:string;
 detail?:string;
 task?:AssetRelationTask;
 evidence:'recorded'|'archived';
 occurredAt:number;
}
