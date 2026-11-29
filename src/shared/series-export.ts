export const seriesExportOperation = 'series.export' as const;

export type SeriesExportRequest =
  | {op: 'open'; planId: string; planRevision: number; shotIds?: string[]}
  | {op: 'chunk'; token: string; offset: number}
  | {op: 'release'; token: string};
export interface SeriesExportOpened {token: string; total: number; name: string; files: number}
export interface SeriesExportChunk {data: string; nextOffset: number}
