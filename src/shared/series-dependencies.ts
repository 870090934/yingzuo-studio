import type {SeriesFinalCandidate} from './series-final';

export const seriesDependencyOperation='series.dependencies' as const;

export interface SeriesCandidateRef {
  creationId:string;
  creationVersion:string;
}
export interface SeriesAnchor extends SeriesFinalCandidate {
  assetVersion:string;
  attemptId?:string;
}
export interface SeriesDependency {
  anchorId:string;
  revision:number;
  sourceShotId:string;
  targetShotId:string;
  purpose:'continuity';
  candidate?:SeriesAnchor;
}
export interface SeriesDependencyPlan {planId:string;planRevision:number}
interface Edge {sourceShotId:string;targetShotId:string}
export interface SeriesDependencyChoice extends Edge {
  action:'bind'|'remove';
  candidate?:SeriesCandidateRef;
}
export interface SeriesDependencyPreview extends SeriesDependencyPlan {
  before?:SeriesDependency;
  after?:SeriesDependency;
  choice:SeriesDependencyChoice;
  expectedRevision:number;
  token:string;
}
export interface SeriesDependencyReceipt extends SeriesDependencyPlan {
  operationId:string;
  revision:number;
  sourceShotId:string;
  targetShotId:string;
  before?:SeriesDependency;
  after?:SeriesDependency;
}
export type SeriesDependencyReason='anchor-required'|'source-removed'|'target-removed'|'candidate-unavailable'|'upstream-waiting';
export interface SeriesDependencyView extends SeriesDependencyPlan {
  revision:number;
  edges:{edge:SeriesDependency;reason?:SeriesDependencyReason}[];
  shots:{shotId:string;state:'independent'|'local-ready'|'waiting';canDispatch:boolean}[];
}
export interface SeriesDependencyCandidate extends SeriesCandidateRef {
  jobId:string;
  assetId:string;
  name:string;
  frozenRevision:number;
}
export type SeriesDependencyRequest =
  | ({op:'read'} & SeriesDependencyPlan)
  | ({op:'candidates';sourceShotId:string} & SeriesDependencyPlan)
  | ({op:'preview';choice:SeriesDependencyChoice;expectedRevision:number} & SeriesDependencyPlan)
  | ({op:'confirm';token:string;operationId:string} & SeriesDependencyPlan)
  | {op:'cancel';token:string}
  | {op:'check';planId:string;operationId:string};
