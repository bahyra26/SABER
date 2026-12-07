"""Phase 18 immutable evidence ledger, local-environment probe and final verification."""
import argparse
import ast
import json
import os
import re
import socket
import subprocess
from pathlib import Path
from urllib.parse import urlparse

from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json

ROOT = AI.parent
OUT = AI / 'experiments/phase18-final-validation-v1'
P17 = AI / 'experiments/phase17-integration-v1'


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def save(name, value):
    write_json(OUT / name, value)


def git_files():
    output = subprocess.check_output(['git', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd=ROOT)
    return sorted(entry.decode('utf-8') for entry in output.split(b'\0') if entry)


def initialize():
    if (OUT / 'initial_state.json').exists():
        raise FileExistsError('Phase 18 already initialized')
    prior = read(P17 / 'completion_verification.json')
    frozen = read(P17 / 'freeze.json')
    allowed = set(prior['protection_storage']['authorized_ai_source_changes'])
    assert all(sha256_file(AI / p) == h for p, h in frozen.items() if p not in allowed)
    frozen = {p: sha256_file(AI / p) for p in frozen}
    for directory in [AI/'docs', AI/'scripts', P17, ROOT/'src', ROOT/'convex']:
        for path in directory.rglob('*'):
            if path.is_file() and '__pycache__' not in path.parts and 'phase18' not in path.name.lower():
                frozen[Path(os.path.relpath(path, AI)).as_posix()] = sha256_file(path)
    for name in ['package.json', 'pnpm-lock.yaml', 'next.config.ts', 'AGENTS.md', '.gitignore']:
        frozen['../'+name] = sha256_file(ROOT/name)
    size, count = directory_size_bytes(AI)
    save('initial_state.json', {'ai_bytes':size, 'ai_files':count, 'date':'2026-12-07',
         'phase17_final_ai_bytes':prior['final_storage']['ai_bytes'], 'prior_git_status':git_files()})
    save('freeze.json', frozen)
    probe_environment()


def probe_environment():
    path = ROOT/'.env.local'
    values = dict(re.findall(r'^([A-Z][A-Z0-9_]*)=(.*)$', path.read_text(encoding='utf-8') if path.exists() else '', re.M))
    url = urlparse(values.get('NEXT_PUBLIC_CONVEX_URL','').strip(chr(34)+chr(39)))
    local = url.hostname in {'localhost','127.0.0.1','::1'}
    listening = False
    if local and url.port:
        try:
            with socket.create_connection((url.hostname,url.port),timeout=1):
                listening = True
        except OSError:
            pass
    save('environment_readiness.json', {'env_file_present':path.exists(), 'convex_url_present':bool(url.hostname),
         'convex_loopback':local, 'convex_listener_available':listening,
         'anonymous_local_deployment':values.get('CONVEX_DEPLOYMENT','').startswith('anonymous:'),
         'deployment_key_present':bool(values.get('CONVEX_DEPLOY_KEY')), 'secret_values_emitted':False,
         'real_adapter_submission_implemented':False,
         'authenticated_chain_status':'BLOCKED',
         'reason':'Current real adapter throws unauthenticated/unavailable for seller submission; no suitable complete authenticated UI flow. No accounts or real database rows were created.'})


def verify():
    frozen = read(OUT/'freeze.json')
    changed = [p for p,h in frozen.items() if not (AI/p).is_file() or sha256_file(AI/p)!=h]
    authorized_docs = [p for p in changed if p == 'README.md']
    unexpected_changes = [p for p in changed if p not in authorized_docs]
    assert not unexpected_changes, unexpected_changes
    reviews = read(AI/'experiments/phase16-combined-evaluation-v1/consolidated_review_references.json')
    assert len(reviews)==len({r['sha256'] for r in reviews})==3435
    assert all(not r['human_verified'] and not r['expert_confirmed'] for r in reviews)
    models = read(AI/'experiments/phase16-combined-evaluation-v1/model_asset_inventory.json')
    assert all(sha256_file(AI/r['path'])==r['sha256'] for r in models)
    size,count = directory_size_bytes(AI)
    base = read(AI/'experiments/phase12-ood-v1/readiness.json')
    charge = base['prior_acquisition_peak_bytes']+max(0,size-base['baseline_ai_bytes'])
    assert charge < 5_000_000_000
    prior = set(read(OUT/'initial_state.json')['prior_git_status'])
    current = git_files()
    added = [row for row in current if row not in prior]
    unexpected = [row for row in added if not (row[3:].startswith('ai/scripts/') and 'phase18' in row.lower())
                  and row[3:] not in REQUIRED_DOCS and row[3:] != 'ai/README.md']
    assert not unexpected, unexpected
    risks=[]
    for row in added:
        path=ROOT/row[3:]
        if not path.is_file():
            continue
        content=path.read_text(encoding='utf-8',errors='replace')
        for number,line in enumerate(content.splitlines(),1):
            if re.search(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',line) or re.search(r'AIza[0-9A-Za-z_-]{35}',line):
                risks.append({'path':row[3:],'line':number,'reason':'high-confidence credential marker; value withheld'})
        assert path.stat().st_size < 5_000_000, path
    assert not risks, risks
    save('protection_hygiene_storage.json', {'protected_entries_checked':len(frozen),'changed_prior_entries':changed,
         'authorized_branding_document_changes':authorized_docs,'unexpected_protected_changes':unexpected_changes,
         'model_assets_checked':len(models),'unique_review_photos':len(reviews),'fabricated_reviews':0,
         'new_git_entries':added,'unexpected_git_entries':unexpected,'credential_markers':risks,
         'credential_scan_limit':'High-confidence markers on Phase18 new text only; not a full repository secret audit',
         'application_source_unchanged_since_phase17':True,'ai_bytes':size,'ai_files':count,
         'phase18_growth_since_phase17_bytes':size-read(OUT/'initial_state.json')['phase17_final_ai_bytes'],
         'cumulative_additional_charged_bytes':charge,'cap_bytes':5_000_000_000})


def complete():
    verify()
    missing=[p for p in REQUIRED_DOCS if not (ROOT/p).is_file()]
    assert not missing, missing
    broken=[]
    controls=[]
    for relative in REQUIRED_DOCS:
        path=ROOT/relative
        content=path.read_text(encoding='utf-8')
        assert content.startswith('# SABER'), relative
        assert content.count('```')%2==0, relative
        for number,line in enumerate(content.splitlines(),1):
            if any(ord(c)<32 and c!='\t' for c in line):
                controls.append({'path':relative,'line':number})
        for target in re.findall(r'\]\(([^)]+)\)',content):
            target_path=path.parent/target.split('#')[0]
            planned_completion=target_path.resolve()==(OUT/'completion_verification.json').resolve()
            if not target.startswith(('https://','http://')) and not target_path.exists() and not planned_completion:
                broken.append({'path':relative,'target':target})
    assert not controls, controls
    assert not broken, broken
    for path in (AI/'scripts').glob('*phase18*.py'):
        ast.parse(path.read_text(encoding='utf-8'))
    tests=read(OUT/'test_summary.json')
    assert tests['totals']=={'PASS':221,'FAIL':14,'SKIPPED':0,'NOT_TESTED':2,'BLOCKED':1}, tests
    commands=read(OUT/'command_results.json')
    assert all(r['exit_code']==(1 if r['name']=='security-regressions' else 0) for r in commands)
    changed=read(OUT/'protection_hygiene_storage.json')
    files=sorted(set(REQUIRED_DOCS+['ai/README.md']+[
        path.relative_to(ROOT).as_posix() for path in (AI/'scripts').glob('*phase18*') if path.is_file()]))
    result={'phase18_handoff_complete':True,'public_release_ready':False,'test_summary':tests,
        'scope_statuses':read(OUT/'release_readiness.json')['statuses'],
        'actual_authenticated_backend_security_findings':0,'actual_authenticated_database_tests':0,
        'model_retraining_runs':0,'experimental_model_activations':0,'new_exports':0,'dataset_downloads':0,
        'production_configuration_changes':False,'application_backend_source_changes':[],
        'protected_asset_deletions':0,'commits_created':0,'pushes_performed':0,
        'required_documents_missing':missing,'broken_document_links':broken,'document_control_characters':controls,
        'phase18_changed_files':files,'protection_hygiene':changed,
        'git_head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()}
    base=read(AI/'experiments/phase12-ood-v1/readiness.json')
    for _ in range(3):
        size,count=directory_size_bytes(AI)
        result['final_storage']={'ai_bytes':size,'ai_files':count,
            'phase18_growth_since_phase17_bytes':size-read(OUT/'initial_state.json')['phase17_final_ai_bytes'],
            'cumulative_additional_charged_bytes':base['prior_acquisition_peak_bytes']+max(0,size-base['baseline_ai_bytes']),
            'cap_bytes':5_000_000_000}
        save('completion_verification.json',result)
    assert result['final_storage']['cumulative_additional_charged_bytes']<5_000_000_000
    assert (OUT/'completion_verification.json').is_file()


REQUIRED_DOCS = ['ai/docs/'+name for name in ['PHASE18_FINAL_VALIDATION_REPORT.md','SABER_AI_FINAL_HANDOFF.md',
    'SABER_AI_BACKEND_REMEDIATION.md','SABER_AI_RELEASE_CHECKLIST.md','SABER_AI_KNOWN_LIMITATIONS.md','SABER_AI_QUICKSTART.md']]


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['initialize','verify','complete'])
    globals()[parser.parse_args().action]()
