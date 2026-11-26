/** Resolve one property after normalization to an owner, instance and leaf. */
export function selectCandidate<T extends {entry:string;value:string}>(candidates:readonly T[], requested?:string):T|undefined {
 if(requested!==undefined)return candidates.find(c=>c.entry===requested);
 return new Set(candidates.map(c=>c.value)).size===1?candidates[0]:undefined;
}
