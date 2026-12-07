"""Execute each requested QA suite once, preserving failures and prior evidence."""
import concurrent.futures
import shutil
import subprocess
import sys
import time

from phase18_validation import ROOT, OUT, save


def run(name, command, timeout=300):
    start=time.perf_counter()
    with (OUT/(name+'.log')).open('w',encoding='utf-8') as log:
        try:
            result=subprocess.run(command,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,timeout=timeout)
            code=result.returncode
        except subprocess.TimeoutExpired:
            code=None
            log.write('\nTIMEOUT\n')
    status={'name':name,'command':command,'exit_code':code,'elapsed_seconds':round(time.perf_counter()-start,3),
            'log':name+'.log','status':'PASS' if code==0 else 'FAIL' if code is not None else 'BLOCKED'}
    print(f'{name}: {status["status"]} (exit={code})',flush=True)
    return status


def main():
    pnpm=shutil.which('pnpm.cmd') or shutil.which('pnpm')
    assert pnpm
    commands=[('pnpm-test',[pnpm,'test']),
              ('python-tests',[sys.executable,'-m','unittest','discover','-s','ai/scripts','-p','test_*.py']),
              ('ai-ts-compile',['node','node_modules/typescript/bin/tsc','--strict','--skipLibCheck','--target','ES2023',
               '--module','commonjs','--esModuleInterop','--allowJs','--outDir','node_modules/.cache/phase18-tests',
               'convex/_generated/api.js','convex/_generated/server.js','ai/scripts/test_phase17_contract.ts',
               'ai/scripts/test_phase18_security.ts','ai/scripts/phase16_scenarios.ts'])]
    statuses=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures=[pool.submit(run,name,command) for name,command in commands]
        statuses.extend(f.result() for f in futures)
    if next(s for s in statuses if s['name']=='ai-ts-compile')['exit_code']==0:
        statuses.append(run('contract-tests',['node','ai/scripts/run_phase18_contract.mjs',
          'node_modules/.cache/phase18-tests/ai/scripts/test_phase17_contract.js']))
        statuses.append(run('business-scenarios',['node','node_modules/.cache/phase18-tests/ai/scripts/phase16_scenarios.js',
          'ai/experiments/phase18-final-validation-v1/business_scenarios.json']))
        statuses.append(run('security-regressions',['node','node_modules/.cache/phase18-tests/ai/scripts/test_phase18_security.js']))
    for name,command in [('typecheck',[pnpm,'typecheck']),('lint',[pnpm,'lint']),('build',[pnpm,'build'])]:
        statuses.append(run(name,command))
    save('command_results.json',statuses)
    print('Command ledger saved. Security failures remain FAIL.',flush=True)


if __name__=='__main__':
    main()
