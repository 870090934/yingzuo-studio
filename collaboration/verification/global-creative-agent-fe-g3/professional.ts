import plans from '../global-agent-g1/professional/shots.json';

// The nine-shot browser replay inherits the fixed professional fixtures; it does
// not reconstruct prompts, plan identities or artistic evidence in the UI.
const nineShotCase=plans.find(plan=>plan.caseId==='AR02');
if(!nineShotCase||nineShotCase.shots.length!==9)throw Error('The #95 nine-shot fixture is missing');
export const professionalNineShotCase=nineShotCase;
