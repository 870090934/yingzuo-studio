import type {GroupEffect} from '../shared/professional-group';
import {paragraphSourceRevision,type Ledger} from './look-draft';

export const groupSourceKey=(l:Ledger,owner:string)=>'professional-group:source:'+JSON.stringify([l.creationKey,l.epoch,owner,paragraphSourceRevision(l,owner)]);
export interface GroupFieldSource {effect:GroupEffect;operationId:string}
