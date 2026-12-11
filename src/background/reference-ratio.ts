import {closestReferenceRatio} from '../shared/camera-ratio';
import {snapshotReferences} from '../shared/domain';
import type {Snapshot} from '../shared/types';
import type {Store} from './store';

export async function freezeAutomaticReferenceRatio(db:Pick<Store,'get'>,snapshot:Snapshot){
 if(snapshot.ratio!=='auto'||snapshot.operation==='edit'||snapshot.preparation||snapshot.frozenLook||snapshot.directorImage)return;
 const [id]=snapshotReferences(snapshot);
 if(!id)return;
 const image=await db.get('assets',id);
 if(image&&!image.deletedAt)snapshot.ratio=closestReferenceRatio(image)??'auto';
}
