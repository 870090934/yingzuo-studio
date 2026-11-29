import assert from 'node:assert/strict';
import {test} from 'node:test';
import {draftStartupPreference} from '../src/ui/draft-startup';

test('startup uses restore for existing data, and stores only known display preferences', () => {
  assert.equal(draftStartupPreference({getItem: () => null}), 'restore');
  assert.equal(draftStartupPreference({getItem: () => 'previous-version'}), 'restore');
  assert.equal(draftStartupPreference({getItem: () => 'choose'}), 'choose');
  assert.equal(draftStartupPreference({getItem: () => 'blank'}), 'blank');
  assert.equal(draftStartupPreference({getItem: () => { throw new Error('disabled'); }}), 'restore');
});
