"""Local demonstration and production route-denial checks without database writes."""
import json
from playwright.sync_api import expect, sync_playwright
from phase17_integration import AI, OUT, read, save


def main():
    checks = []
    def check(name, value):
        checks.append({'name': name, 'passed': bool(value)})
        assert value, name
    with sync_playwright() as p:
        with p.chromium.launch(channel='msedge', headless=True) as browser:
            page = browser.new_page(viewport={'width':390,'height':844})
            page.add_init_script("Object.defineProperty(navigator,'gpu',{value:undefined})")
            errors = []; page.on('pageerror', lambda error:errors.append(str(error)))
            page.goto('http://127.0.0.1:3000/ai-test', wait_until='networkidle', timeout=120000)
            reference = read(OUT/'fresh_python_onnx_parity.json')['cases'][1]['image']
            page.get_by_label('Material photo', exact=True).set_input_files(AI/'datasets/materials-five-expanded-v2'/reference)
            page.get_by_role('button',name='Run Classification',exact=True).click()
            expect(page.get_by_role('heading',name='paper',exact=True)).to_be_visible(timeout=60000)
            check('real_demo_photo_prediction', True)
            for category in ['paper','textile','wood','plastic','organic']:
                page.get_by_label('Demo lot').select_option(category)
                page.get_by_label('Confirmed category').select_option(category)
                page.get_by_text('Complete AI result payload',exact=True).click()
                payload = json.loads(page.get_by_test_id('ai-result-payload').inner_text())
                check('demo_'+category, payload['sellerConfirmedCategory']==category and payload['predictedCategory']=='paper'
                      and payload['activation']['experimentalModels']=='inactive' and not payload['publication']['autoPublish'])
                if category=='paper':
                    check('paper_unavailable_in_demo', payload['coverage']=={'suitability':'unavailable','upcycling':'unavailable'}
                          and payload['legacy']['suitability']['score'] is None and not payload['upcycling']['recommendations'])
                check('mobile_payload_no_overflow_'+category, page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                if category=='textile':
                    page.screenshot(path=str(OUT/'demo-payload-mobile.png'),full_page=True)
                page.get_by_text('Complete AI result payload',exact=True).click()
            page.get_by_label('Risk evidence').select_option('medical_waste')
            page.get_by_text('Complete AI result payload',exact=True).click()
            payload=json.loads(page.get_by_test_id('ai-result-payload').inner_text())
            check('blocked_demo_no_actions', not payload['upcycling']['recommendations'] and payload['legacy']['safety']['status']=='blocked')
            page.get_by_text('Complete AI result payload',exact=True).click()
            page.get_by_label('Risk evidence').select_option('none')
            page.get_by_label('Use synthetic batch costs and yield',exact=True).check()
            page.get_by_text('Complete AI result payload',exact=True).click()
            payload=json.loads(page.get_by_test_id('ai-result-payload').inner_text())
            check('demo_synthetic_economics', any(r['economics']['cost'] is not None for r in payload['upcycling']['recommendations']))
            page.get_by_label('Risk evidence').select_option('conflicting')
            payload=json.loads(page.get_by_test_id('ai-result-payload').inner_text())
            check('conflict_demo_no_actions', not payload['upcycling']['recommendations'])
            page.set_viewport_size({'width':1280,'height':900})
            page.screenshot(path=str(OUT/'demo-desktop.png'),full_page=True)
            check('demo_no_browser_errors', not errors)
            for path in ['/ai-test', '/%61i-test', '/models/material-classifier-five-v2/best.onnx',
                '/models/material-classifier-five-v2/labels.json','/models/material-classifier-five-v2/model_metadata.json',
                '/models/material-classifier-five-v2/ort/ort-wasm-simd-threaded.asyncify.wasm',
                '/models/phase12-ood-v1/best.onnx','/models/phase13-hazard-v1/best.onnx',
                '/models/safety-screening-v1/best.onnx','/models/condition-classifier-phase72-weak-v1/best.onnx',
                '/ai/experiments/phase12-ood-v1/best.pt','/.env.local']:
                check('production_404_'+path, page.request.get('http://127.0.0.1:3018'+path).status==404)
    save('demo_production_results.json', {'checks':checks,'passed':sum(c['passed'] for c in checks),'failed':0,
         'authenticated_database_writes_tested':False})
    print(f'Passed {len(checks)} demo/production checks')


if __name__=='__main__':
    main()
