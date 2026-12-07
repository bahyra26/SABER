"""Headless Edge checks of current browser code, real assets and injected failures."""
import base64
import io
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
import onnxruntime as ort
import torch
from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright
from ultralytics import YOLO
from ultralytics.data.augment import classify_transforms

from phase17_integration import AI, ROOT, OUT, read, save
from phase15_material import MATERIAL

BASE = 'http://127.0.0.1:3000'
VERSION = 'material-classifier-five-v2'
LABELS = ['organic', 'paper', 'plastic', 'textile', 'wood']
COMPILED = ROOT / 'node_modules/.cache/phase17-browser'


def compile_modules():
    subprocess.run(['node', 'node_modules/typescript/bin/tsc', '--strict', '--skipLibCheck', '--target', 'ES2022',
                    '--module', 'ES2022', '--moduleResolution', 'bundler', '--outDir', str(COMPILED),
                    'src/lib/ai/material-classifier.ts'], cwd=ROOT, check=True)


def references():
    report = read(AI / f'models/{VERSION}/export/validation_report.json')
    selected = [next(r for r in report['predictions'] if r['target'] == label == LABELS[r['onnx_index']]
                     and max(r['onnx_probabilities']) > .9) for label in LABELS]
    model = YOLO(str(MATERIAL)).model.eval().cpu().float()
    torch.set_num_threads(2)
    session = ort.InferenceSession(str(AI / f'models/{VERSION}/browser-assets/best.onnx'), providers=['CPUExecutionProvider'])
    transform = classify_transforms(224)
    cases = []
    with torch.inference_mode():
        for row in selected:
            path = AI / 'datasets/materials-five-expanded-v2' / row['image']
            with Image.open(path) as im:
                rgb = ImageOps.exif_transpose(im).convert('RGB')
                tensor = transform(rgb).unsqueeze(0).float()
            pt = model(tensor); pt = pt[0] if isinstance(pt, (tuple, list)) else pt
            op = session.run(None, {'images': tensor.numpy()})[0][0]
            pt = pt.numpy()[0]
            assert np.max(np.abs(pt - op)) < .0001 and int(pt.argmax()) == int(op.argmax())
            cases.append({'image': row['image'], 'label': row['target'], 'base64': base64.b64encode(path.read_bytes()).decode(),
                          'pytorch': pt.tolist(), 'onnx': op.tolist()})
    save('fresh_python_onnx_parity.json', {'n': len(cases), 'retraining': False,
         'max_probability_error': max(max(abs(a-b) for a,b in zip(c['pytorch'], c['onnx'])) for c in cases),
         'cases': [{k:v for k,v in c.items() if k != 'base64'} for c in cases]})
    return cases


def serve_modules(route):
    path = urlparse(route.request.url).path
    if path == '/phase17-runtime.mjs':
        route.fulfill(content_type='text/javascript', body='''
import * as real from '/phase17-ort/ort.webgpu.bundle.min.mjs';
export const Tensor = real.Tensor;
export const env = real.env;
export const InferenceSession = { create: async (bytes, options) => {
  if (window.injectFailure === 'init') throw new Error('injected initialization failure');
  if (window.injectFailure === 'gpuInit' && options.executionProviders[0] === 'webgpu') throw new Error('injected WebGPU initialization failure');
  const session = await real.InferenceSession.create(bytes, options);
  return new Proxy(session, {get(target, key) {
    if (key === 'run') return async (...args) => {
      window.onTestRun?.();
      if (window.injectFailure === 'run' || (window.injectFailure === 'gpuRun' && options.executionProviders[0] === 'webgpu'))
        throw new Error('injected inference failure');
      if (window.runDelayMs) await new Promise(resolve=>setTimeout(resolve, window.runDelayMs));
      return target.run(...args);
    };
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  }});
}};
''')
        return
    if path.startswith('/phase17-ort/'):
        file = ROOT / 'node_modules/onnxruntime-web/dist' / Path(path).name
        route.fulfill(path=str(file), content_type='text/javascript' if file.suffix == '.mjs' else 'application/wasm')
        return
    relative = re.sub(r'^/phase17(?:-prod)?/', '', path)
    file = COMPILED / (relative if relative.endswith('.js') else relative + '.js')
    if not file.resolve().is_relative_to(COMPILED.resolve()) or not file.is_file():
        route.fulfill(status=404); return
    source = file.read_text(encoding='utf-8').replace('"onnxruntime-web/webgpu"', '"/phase17-runtime.mjs"')
    source = source.replace('process.env.NODE_ENV', '"production"' if path.startswith('/phase17-prod/') else '"development"')
    route.fulfill(body=source, content_type='text/javascript')


CALL = '''async ({base64, type='image/jpeg', module='/phase17/ai/material-classifier.js'}) => {
 const api = await import(module);
 const file = new File([Uint8Array.from(atob(base64), c=>c.charCodeAt(0))], 'fixture', {type});
 let timings;
 const result = await api.analyzeMaterial(file, ()=>{}, new AbortController().signal, value=>timings=value);
 return {result, timings};
}'''


def image_data(size=(20, 30), fmt='PNG', exif=None):
    stream = io.BytesIO(); im = Image.new('RGB', size, (34, 98, 187))
    im.save(stream, fmt, **({'exif': exif} if exif else {}))
    return base64.b64encode(stream.getvalue()).decode()


def main():
    compile_modules(); cases = references(); results = {'modes': {}, 'checks': [], 'injected_failures_are_synthetic': True}
    def check(name, condition, detail=None):
        results['checks'].append({'name': name, 'passed': bool(condition), 'detail': detail})
        save('browser_results.json', results)
        assert condition, (name, detail)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        results['browser'] = browser.version
        for mode in ['automatic', 'wasm']:
            context = browser.new_context()
            if mode == 'wasm':
                context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            context.route('**/phase17**', serve_modules)
            page = context.new_page(); page.goto(BASE + '/ai-test', wait_until='networkidle', timeout=120000)
            fetches = []; page.on('request', lambda req: fetches.append(req.url) if req.url.endswith('/best.onnx') else None)
            rows = []
            for case in cases:
                value = page.evaluate(CALL, {'base64': case['base64']}); rows.append(value)
                result = value['result']; bylabel = {s['category']:s['confidence'] for s in result.get('scores', [])}
                error = max(abs(bylabel.get(label, -1) - score) for label, score in zip(LABELS, case['onnx']))
                check(mode + '_real_' + case['label'], result.get('predictedCategory') == case['label'] and error < .01, {'max_score_error': error, 'result': result})
            check(mode + '_cached_one_model_fetch', len(fetches) == 1, len(fetches))
            results['modes'][mode] = {'samples': rows, 'model_fetches': len(fetches),
                'memory': page.evaluate('performance.memory ? {usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize} : null'),
                'webgpu_adapter_available': page.evaluate('Boolean(navigator.gpu)')}
            if mode == 'automatic' and rows[0]['result'].get('provider') == 'webgpu':
                page.evaluate("window.injectFailure='gpuRun'")
                value = page.evaluate(CALL, {'base64':cases[0]['base64']})
                check('WebGPU_runtime_failure_same_asset_WASM_fallback', value['result'].get('provider')=='wasm'
                      and value['result'].get('predictedCategory')==cases[0]['label'] and len(fetches)==1, value)
            if mode == 'wasm':
                invalids = [('corrupt', base64.b64encode(b'not an image').decode(), 'image/jpeg'),
                            ('empty', '', 'image/jpeg'),
                            ('mime_signature_mismatch', image_data(), 'image/jpeg'),
                            ('unsupported_svg', base64.b64encode(b'<svg/>').decode(), 'image/svg+xml'),
                            ('large_dimensions', image_data((8200, 1)), 'image/png'),
                            ('large_pixels', image_data((5000, 5000)), 'image/png'),
                            ('large_bytes', base64.b64encode(b'0' * (5*1024*1024+1)).decode(), 'image/jpeg')]
                for name, data, mime in invalids:
                    value = page.evaluate(CALL, {'base64': data, 'type': mime})
                    check(name, value['result'].get('code') == 'invalid_image', value)
                for fmt, mime in [('PNG', 'image/png'), ('WEBP', 'image/webp')]:
                    value = page.evaluate(CALL, {'base64': image_data(fmt=fmt), 'type': mime})
                    check('decode_' + fmt, value['result']['status'] != 'error')
                exif = Image.Exif(); exif[274] = 6
                orientation = page.evaluate('''async data => {
                  const {preprocessMaterialImage}=await import('/phase17/ai/material-preprocessing.js');
                  const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'});
                  const bitmap=await createImageBitmap(blob,{imageOrientation:'from-image'});
                  const dimensions=[bitmap.width,bitmap.height];bitmap.close();
                  const tensor=await preprocessMaterialImage(blob,224);return {dimensions,length:tensor.length};
                }''', image_data((20, 30), 'JPEG', exif))
                check('EXIF_rotation', orientation == {'dimensions':[30,20], 'length':150528}, orientation)
                concurrent = page.evaluate('''async base64 => {
                  const {analyzeMaterial}=await import('/phase17/ai/material-classifier.js');
                  const file=new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'test.jpg',{type:'image/jpeg'});
                  const controller=new AbortController();
                  const first=analyzeMaterial(file,()=>{},controller.signal).then(()=> 'stale', error=>error.name);
                  controller.abort();
                  const rest=await Promise.all(Array.from({length:3},()=>analyzeMaterial(file,()=>{},new AbortController().signal)));
                  return {first:await first,rest};
                }''', cases[0]['base64'])
                check('concurrent_queue_and_aborted_result', concurrent['first'] == 'AbortError' and all(r['status'] != 'error' for r in concurrent['rest']))
                inflight = page.evaluate('''async base64 => {
                  const {analyzeMaterial}=await import('/phase17/ai/material-classifier.js');
                  const file=new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'test.jpg',{type:'image/jpeg'});
                  const controller=new AbortController();window.runDelayMs=100;
                  let entered;const running=new Promise(resolve=>entered=resolve);
                  window.onTestRun=()=>entered();
                  const old=analyzeMaterial(file,()=>{},controller.signal).then(()=> 'stale',error=>error.name);
                  await running;window.onTestRun=undefined;controller.abort();
                  const latest=await analyzeMaterial(file,()=>{},new AbortController().signal);
                  window.runDelayMs=0;return {old:await old,latest};
                }''', cases[0]['base64'])
                check('inflight_abort_preserves_latest_result', inflight['old']=='AbortError' and inflight['latest']['status']!='error')
                page.evaluate("window.injectFailure='run'")
                check('inference_failure', page.evaluate(CALL, {'base64':cases[0]['base64']})['result'].get('code') == 'inference_failed')
                page.evaluate('window.injectFailure=null')
            context.close()
        for fault in ['missing', 'corrupt', 'labels', 'init', 'gpuInit']:
            context = browser.new_context(); context.route('**/phase17**', serve_modules)
            context.add_init_script("Object.defineProperty(navigator,'gpu',{value:undefined})" if fault != 'gpuInit' else
                                    "Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>({})}})")
            if fault in ['missing','corrupt']:
                context.route('**/best.onnx', lambda route: route.fulfill(status=404 if fault == 'missing' else 200, body=b'corrupt'))
            if fault == 'labels':
                context.route('**/labels.json', lambda route: route.fulfill(json=list(reversed(LABELS))))
            page = context.new_page(); page.goto(BASE+'/ai-test', wait_until='networkidle', timeout=120000)
            page.evaluate('(fault)=>window.injectFailure=fault', fault)
            value = page.evaluate(CALL, {'base64':cases[0]['base64']})
            check('failure_' + fault, value['result'].get('code') == 'model_unavailable' if fault != 'gpuInit' else value['result'].get('provider') == 'wasm', value)
            if fault == 'missing':
                context.unroute('**/best.onnx'); page.evaluate('window.injectFailure=null')
                check('retry_after_initialization_failure', page.evaluate(CALL, {'base64':cases[0]['base64']})['result']['status'] != 'error')
            context.close()
        context = browser.new_context(); context.route('**/phase17**', serve_modules)
        page = context.new_page(); page.goto(BASE+'/ai-test', wait_until='networkidle', timeout=120000)
        value = page.evaluate(CALL, {'base64':cases[0]['base64'], 'module':'/phase17-prod/ai/material-classifier.js'})
        check('production_module_disabled', value['result'].get('code') == 'model_unavailable')
        for version in ['phase12-ood-v1','phase13-hazard-v1','safety-screening-v1','condition-classifier-phase72-weak-v1']:
            check('inactive_asset_' + version, page.request.get(BASE+f'/models/{version}/best.onnx').status == 404)
        context.close(); browser.close()
    results['passed'] = sum(c['passed'] for c in results['checks']); results['failed'] = len(results['checks'])-results['passed']
    save('browser_results.json', results)
    print(json.dumps({'passed':results['passed'], 'failed':results['failed'], 'browser':results['browser']}))


if __name__ == '__main__':
    main()
