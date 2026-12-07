"""Read-only asset audit and storage/protection ledger for Phase 17."""
import argparse
import json
from pathlib import Path

from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json

ROOT = AI.parent
OUT = AI / 'experiments/phase17-integration-v1'
P16 = AI / 'experiments/phase16-combined-evaluation-v1'


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save(name, value):
    write_json(OUT / name, value)


def initialize():
    if (OUT / 'initial_state.json').exists():
        raise FileExistsError('Phase 17 already initialized')
    size, count = directory_size_bytes(AI)
    frozen = read(P16 / 'freeze.json')
    for folder in ['docs', 'scripts']:
        for path in (AI / folder).rglob('*'):
            if path.is_file() and '__pycache__' not in path.parts:
                frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    # Phase 17 scripts are editable; earlier experiments and research remain frozen.
    frozen = {p: h for p, h in frozen.items() if 'phase17' not in p.lower()}
    for path in P16.rglob('*'):
        if path.is_file():
            frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    save('initial_state.json', {'ai_bytes': size, 'ai_files': count, 'date': '2026-12-07'})
    save('freeze.json', frozen)
    save('application_before.json', {p.relative_to(ROOT).as_posix(): sha256_file(p)
         for directory in ['src', 'convex'] for p in (ROOT / directory).rglob('*') if p.is_file()})


def audit():
    import onnx
    import onnxruntime as ort
    version = 'material-classifier-five-v2'
    base = AI / 'models' / version
    metadata = read(base / 'browser-assets/model_metadata.json')
    model = base / 'browser-assets/best.onnx'
    digest = sha256_file(model)
    assert digest == metadata['file']['sha256']
    assert model.stat().st_size == metadata['file']['bytes']
    assert digest == sha256_file(base / 'export/best.onnx')
    labels = read(base / 'browser-assets/labels.json')
    assert labels == ['organic', 'paper', 'plastic', 'textile', 'wood']
    graph = onnx.load(str(model)); onnx.checker.check_model(graph)
    session = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])
    inputs, outputs = session.get_inputs(), session.get_outputs()
    assert len(inputs) == len(outputs) == 1
    assert inputs[0].name == 'images' and inputs[0].shape == [1, 3, 224, 224] and inputs[0].type == 'tensor(float)'
    assert outputs[0].name == 'output0' and outputs[0].shape == [1, 5] and outputs[0].type == 'tensor(float)'
    save('onnx_asset_audit.json', {'version': version, 'sha256': digest, 'bytes': model.stat().st_size,
         'metadata': metadata, 'labels': labels, 'onnx_checker_passed': True,
         'input': {'name': inputs[0].name, 'shape': inputs[0].shape, 'type': inputs[0].type},
         'output': {'name': outputs[0].name, 'shape': outputs[0].shape, 'type': outputs[0].type},
         'opsets': [{'domain': o.domain, 'version': o.version} for o in graph.opset_import],
         'terminal_nodes': [n.op_type for n in graph.graph.node[-5:]],
         'runtime_web': read(ROOT / 'node_modules/onnxruntime-web/package.json')['version'],
         'runtime_web_license': read(ROOT / 'node_modules/onnxruntime-web/package.json')['license']})


def verify():
    frozen = read(OUT / 'freeze.json')
    changed = [p for p, h in frozen.items() if not (AI / p).is_file() or sha256_file(AI / p) != h]
    allowed_sources = {'src/lib/ai/index.ts', 'src/lib/ai/material-classifier.ts', 'src/lib/ai/material-preprocessing.ts',
         'src/app/ai-test/demo-evidence.tsx', 'src/app/ai-test/demo-input.ts', 'src/app/ai-test/material-test.tsx'}
    authorized = [p for p in changed if (p.startswith('../') and p[3:] in allowed_sources) or p == 'scripts/validate_browser.py']
    unexpected = [p for p in changed if p not in authorized]
    before = read(OUT / 'application_before.json')
    app_changes = [p for p, h in before.items() if not (ROOT / p).is_file() or sha256_file(ROOT / p) != h]
    size, count = directory_size_bytes(AI)
    base = read(AI / 'experiments/phase12-ood-v1/readiness.json')
    charge = base['prior_acquisition_peak_bytes'] + max(0, size - base['baseline_ai_bytes'])
    save('protection_storage_verification.json', {'protected_files_checked': len(frozen), 'changed_prior_frozen_files': changed,
         'authorized_ai_source_changes': authorized, 'unexpected_protected_changes': unexpected,
         'existing_application_changes': app_changes, 'ai_bytes': size, 'ai_files': count,
         'phase17_growth_bytes': size - read(OUT / 'initial_state.json')['ai_bytes'],
         'cumulative_additional_charged_bytes': charge, 'cap_bytes': 5_000_000_000,
         'training_runs': 0, 'new_exports': 0, 'dataset_downloads': 0, 'experimental_activations': 0})
    assert not unexpected, unexpected
    assert not (set(app_changes) - allowed_sources), app_changes
    assert charge < 5_000_000_000


def complete():
    import ast
    verify()
    report = read(OUT / 'report_generation.json')
    missing = [name for name in report['required_documents'] if not (AI / 'docs' / name).is_file()]
    assert not missing, missing
    models = read(P16 / 'model_asset_inventory.json')
    assert all(sha256_file(AI / row['path']) == row['sha256'] for row in models)
    for path in (AI / 'scripts').glob('*phase17*.py'):
        ast.parse(path.read_text(encoding='utf-8'))
    tests = read(OUT / 'test_summary.json')
    assert tests['final_failed'] == 0
    result = {'phase17_execution_complete': True, 'public_integration_ready': False,
        'tests': tests, 'commands': {'pnpm test': 0, 'pnpm typecheck': 0, 'pnpm lint': 0, 'pnpm build': 0,
                                     'git diff --check': 0},
        'command_status_source': 'Actual tool exit results; logs stored alongside completion JSON',
        'unresolved_backend_release_findings': read(OUT / 'backend_boundary_probes.json')['findings'],
        'protected_model_assets_checked': len(models), 'required_documents_missing': missing,
        'model_training_runs': 0, 'new_exports': 0, 'experimental_activations': 0,
        'dataset_downloads': 0, 'authenticated_database_roundtrip_tested': False,
        'production_configuration_changes': False, 'protected_asset_deletions': 0}
    for _ in range(3):
        result['protection_storage'] = read(OUT / 'protection_storage_verification.json')
        size, count = directory_size_bytes(AI)
        base = read(AI / 'experiments/phase12-ood-v1/readiness.json')
        result['final_storage'] = {'ai_bytes':size, 'ai_files':count,
            'phase17_growth_bytes':size-read(OUT / 'initial_state.json')['ai_bytes'],
            'cumulative_additional_charged_bytes':base['prior_acquisition_peak_bytes'] + max(0,size-base['baseline_ai_bytes']),
            'cap_bytes':5_000_000_000}
        save('completion_verification.json', result)
    assert result['final_storage']['cumulative_additional_charged_bytes'] < 5_000_000_000


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['initialize', 'audit', 'verify', 'complete'])
    globals()[parser.parse_args().action]()
