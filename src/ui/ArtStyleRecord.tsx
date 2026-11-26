import {ART_STYLE_ID, artFusions, artModes, artPreset} from '../shared/art-style/catalog';
import {artChoices,artTargetLabel} from '../shared/art-style/recipe';
import type {Snapshot} from '../shared/types';

export function ArtStyleRecord({snapshot}:{snapshot:Snapshot}) {
  const block=snapshot.editArtStyle??snapshot.inputs?.parameters?.find(item=>item.id===ART_STYLE_ID);
  if (!block?.artStyle) return null;
  const {choice}=block.artStyle;
  return <details className="detail-section">
    <summary>艺术表现记录 · {artModes[choice.mode]}</summary>
    <p>{artFusions[choice.fusion]} · {choice.compact?'精简正文':'完整正文'}</p>
    <ul>{artChoices(choice).map(([id,layer])=><li key={id}>
      {artPreset(layer.preset)?.name??layer.preset} · {artTargetLabel(layer.target)}
    </li>)}</ul>
    <pre className="prompt-record">{block.text}</pre>
  </details>;
}
