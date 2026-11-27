export const seriesFinalOperation='series.finalSelection' as const;

export interface SeriesFinalCandidate {
 planId:string;
 shotId:string;
 planRevision:number;
 creationId:string;
 creationVersion:string;
 jobId:string;
 assetId:string;
}

export interface SeriesFinalSelection extends SeriesFinalCandidate {
 reviewRevision:number;
}

export interface SeriesFinalReview {
 reviewRevision:number;
 selection?:SeriesFinalSelection;
 candidate?:SeriesFinalCandidate;
}

export interface SeriesFinalReceipt {
 requestId:string;
 previousSelection?:SeriesFinalSelection;
 selection:SeriesFinalSelection;
}

export interface SeriesFinalSelectRequest {
 op:'select';planId:string;shotId:string;creationId:string;creationVersion:string;
 expectedReviewRevision:number;requestId:string;
}

export type SeriesFinalRequest=
 | {op:'read';planId:string;shotId:string;creationId?:string}
 | {op:'check';planId:string;shotId:string;requestId:string}
 | SeriesFinalSelectRequest;
