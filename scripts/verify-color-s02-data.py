"""Verify the S02 formal data against the two reviewed Git inputs, offline.

Run from any directory in a checkout containing the #8 and #13 review commits.
"""
from collections import Counter
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from subprocess import check_output
from zipfile import ZipFile
import json
import re


ROOT = Path(__file__).resolve().parents[1]
SPEC = 'collaboration/specifications/color-configurator'
CATALOG = f'3c391619:{SPEC}/s02-48/S02_48_Preset_Design_Catalog.json'
ARCHIVE = f'783085d250d394b974ba3cc91d40ad66175d92bb:{SPEC}/input/ColorConfigurator_D05_R1_Review.zip'
DATA = ROOT / 'src/shared/parameter-libraries/photographic-color.json'


def git_bytes(revision):
    return check_output(['git', 'show', revision], cwd=ROOT)


def by_id(rows):
    result = {row['id']: row for row in rows}
    assert len(result) == len(rows), 'duplicate record ID'
    return result


def validate():
    catalog = json.loads(git_bytes(CATALOG))
    archive = git_bytes(ARCHIVE)
    assert sha256(archive).hexdigest() == catalog['validated_d05_r1_archive_sha256']
    with ZipFile(BytesIO(archive)) as bundle:
        baseline = json.loads(bundle.read('photographic_color.d05.r1.proposal.json'))
        metadata = json.loads(bundle.read('preset_metadata.d05.r1.proposal.json'))

    data = json.loads(DATA.read_text(encoding='utf-8'))
    variables = by_id(data['variables'])
    groups = by_id(data['groups'])
    assert len(groups) == 30 and len(variables) == 37
    assert Counter(v for g in groups.values() for v in g['variables']) == Counter(variables.keys())
    baseline_ids = set()
    for v in baseline['variables']:
        current = variables[v['id']]
        for key, value in v.items():
            if key != 'options':
                assert current[key] == value, (v['id'], key)
        present = by_id(current['options'])
        for option in v['options']:
            baseline_ids.add(option['id'])
            assert all(present[option['id']][k] == value for k, value in option.items()), option['id']

    options = by_id([o for v in variables.values() for o in v['options']])
    new_ids = options.keys() - baseline_ids
    assert len(baseline_ids) == 146
    assert sum(o.get('emit_prompt', True) is False for o in options.values()) == 8
    for v in variables.values():
        assert v['agent_metadata']['authorization_level'] == 'read_only', v['id']
    for o in options.values():
        assert o['prompt'].strip() and o['short_prompt'].strip()
        sem = o['semantic']
        assert sem['layer'] in {'overall', 'value', 'composition', 'guard'}
        assert sem['scope'] and sem['concept'] and sem['phrase'] and isinstance(sem['priority'], int)

    designs = by_id(catalog['presets'])
    presets = by_id(data['presets'])
    assert presets.keys() == designs.keys()
    assert Counter(p['category'] for p in presets.values()) == {'photography': 24, 'art_color': 24}
    selected = set()
    for pid, p in presets.items():
        expected = designs[pid]
        assert all(p[k] == expected[k] for k in ('name', 'label_zh', 'category', 'source_design_code', 'color_intent_zh')), pid
        assert p['label_en'] and p['reference_images'] == [] and not p.get('adoptedPalette'), pid
        assert all(p[k] for k in ('description', 'visual_effect', 'recommended_usage', 'technical_notes', 'core_combination', 'protection_conditions', 'conflicts')), pid
        assert p['agent_metadata']['authorization_level'] == 'read_only'
        palette = p['candidate_palette']
        assert [s['hex'] for s in palette] == expected['candidate_hex'], pid
        assert sum(s['role'] == 'dominant' for s in palette) == 1, pid
        assert all(set(s) == {'hex', 'role'} and re.fullmatch(r'#[0-9A-F]{6}', s['hex']) and s['role'] in {'dominant', 'secondary', 'accent', 'balance', 'deep'} for s in palette), pid
        for variable, ids in p['selections'].items():
            assert len(ids) == 1 and ids[0] in by_id(variables[variable]['options']), (pid, variable)
            selected.update(ids)
    assert new_ids <= selected, sorted(new_ids - selected)
    six = by_id(baseline['presets'])
    assert len(six) == 6
    for pid, original in six.items():
        current = presets[pid]
        assert all(current['selections'].get(k) == ids for k, ids in original['selections'].items()), pid
        assert len(current['selections']) > len(original['selections']), pid
        assert all(current[k] == original[k] for k in ('custom_values', 'recommended_usage', 'technical_notes', 'core_combination', 'description')), pid
        assert original['visual_effect'] in current['visual_effect'], pid
        assert current['candidate_palette'] == metadata['presets'][pid]['palette_candidate'], pid
    assert len({json.dumps(p['selections'], sort_keys=True) for p in presets.values()}) == 48
    print(f'{len(presets)} presets, {len(six)} compatible mappings, {len(variables)} variables, '
          f'{len(baseline_ids)} baseline + {len(new_ids)} additions, '
          f'{sum(len(p["candidate_palette"]) for p in presets.values())} candidate swatches: OK')


if __name__ == '__main__':
    validate()

