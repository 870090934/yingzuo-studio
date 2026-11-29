import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {professionalNavigationRequest} from '../src/background/professional-navigation';
import {Store} from '../src/background/store';
import {initialConfig} from '../src/shared/configurator';
import {workspaceParameterLibraries} from '../src/shared/parameter-catalog';
import type {ProfessionalLibraryDirectoryEntry} from '../src/shared/professional-navigation';
import {blankTemplate} from '../src/ui/Templates';

test('P09 first directory read stays zero-write, and precise field navigation rejects an older owner revision', async () => {
  const db = new Store('professional-navigation-' + crypto.randomUUID());
  try {
    const directory = await professionalNavigationRequest(db, {op: 'list'}) as ProfessionalLibraryDirectoryEntry[];
    assert.equal(directory.length, 12);
    assert.deepEqual(await db.all('meta'), []);
    const camera = directory.find(entry => entry.library.owner === 'camera_variation')!;
    const target = {kind: 'library', library: camera.library, fieldId: 'aspect_ratio'};
    const result = await professionalNavigationRequest(db, {op: 'check', target});
    assert.deepEqual(result, {target, name: camera.name, detail: camera.fields.find(row => row.id === 'aspect_ratio')?.name});
    assert.deepEqual(await db.all('meta'), []);
    const light = directory.find(entry => entry.library.owner === 'lighting')!;
    await assert.rejects(professionalNavigationRequest(db, {op: 'check',
      target: {kind: 'library', library: light.library, fieldId: 'LH'}}), /重新选择/);

    const library = workspaceParameterLibraries.camera_variation;
    const owner = {id: 'camera_variation', version: 1, config: initialConfig(library)};
    await db.put('meta', {id: 'parameter-library:camera_variation', value: owner});
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target}), /重新选择/);
    const changed = {...target, library: {...target.library, ownerRevision: 1}};
    assert.deepEqual(await professionalNavigationRequest(db, {op: 'check', target: changed}), {...result, target: changed});
    assert.deepEqual(await db.all('meta'), [{id: 'parameter-library:camera_variation', value: owner}]);
  } finally { await db.close(); }
});

test('P09 template trial keeps precise kind/version, with no job or draft writes', async () => {
  const db = new Store('professional-template-trial-' + crypto.randomUUID());
  try {
    const template = {...blankTemplate('generation'), id: 'example', version: 2, name: '离线合成试拍'};
    await db.put('templates', template);
    const target = {kind: 'template', id: 'example', version: 2, templateKind: 'generation'};
    assert.deepEqual(await professionalNavigationRequest(db, {op: 'check', target}),
      {target, name: template.name, detail: template.description});
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target: {...target, version: 1}}), /重新选择/);
    await assert.rejects(professionalNavigationRequest(db, {op: 'check', target: {...target, templateKind: 'body'}}), /重新选择/);
    assert.deepEqual(await db.all('meta'), []);
    assert.deepEqual(await db.all('jobs'), []);
    assert.deepEqual(await db.all('templates'), [template]);
  } finally { await db.close(); }
});
