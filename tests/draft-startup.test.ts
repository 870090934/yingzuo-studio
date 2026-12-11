import assert from 'node:assert/strict';
import {test} from 'node:test';
import {draftStartupPreference,shouldOpenDraftStartup,storedDraftTarget} from '../src/ui/draft-startup';

test('startup uses restore for existing data, and stores only known display preferences', () => {
  assert.equal(draftStartupPreference({getItem: () => null}), 'restore');
  assert.equal(draftStartupPreference({getItem: () => 'previous-version'}), 'restore');
  assert.equal(draftStartupPreference({getItem: () => 'choose'}), 'choose');
  assert.equal(draftStartupPreference({getItem: () => 'blank'}), 'blank');
  assert.equal(draftStartupPreference({getItem: () => { throw new Error('disabled'); }}), 'restore');
});

test('restore opens only for a valid previous address and preserves the exact series or parent identity', () => {
  const data:Record<string,string>={'yingzuo.draft.startup-mode':'restore'};
  const storage={getItem:(key:string)=>data[key]??null};
  assert.equal(shouldOpenDraftStartup(storage),false);
  const address={draftId:'same-draft',scope:{kind:'seriesShot',planId:'series-2',planRevision:7,shotId:'stable-shot'}};
  data['yingzuo.draft.last-selection']=JSON.stringify(address);
  assert.equal(shouldOpenDraftStartup(storage),true);
  assert.deepEqual(storedDraftTarget(address),address);
  data['yingzuo.draft.last-selection']=JSON.stringify({...address,scope:{...address.scope,shotId:''}});
  assert.equal(shouldOpenDraftStartup(storage),false);
  assert.equal(storedDraftTarget({draftId:'x',scope:{kind:'localEdit',creationId:'parent'}}),undefined);
});
