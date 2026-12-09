#!/usr/bin/env python3
"""Frame-by-frame capture of the demo in headless Chrome (GPU) with Playwright.
Usage:  python3 capture.py stills 2,6,9.5 [W H] [outdir]   -> PNG stills at trailer times
        python3 capture.py film [W H] [outdir]             -> every frame at 24 fps -> frames/ (PNG)
Time is fixed per frame (everything is a function of T), so the result does not depend on render speed."""
import base64, functools, http.server, os, sys, threading, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
mode = sys.argv[1]
args = sys.argv[2:]
times = None
if mode == 'stills': times = [float(x) for x in args.pop(0).split(',')]
W = int(args[0]) if len(args) > 0 else 1440
H = int(args[1]) if len(args) > 1 else 603
out = args[2] if len(args) > 2 else os.path.join(HERE, 'frames' if mode == 'film' else 'stills')
os.makedirs(out, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=HERE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_address[1]}/index.html?w={W}&h={H}&t=0' + os.environ.get('QUERY', '')

with sync_playwright() as p:
    args_ = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu']
    try: b = p.chromium.launch(channel='chrome', headless=True, args=args_)
    except Exception: b = p.chromium.launch(headless=True, args=args_)
    pg = b.new_page(viewport={'width': W, 'height': int(W * 9 / 16)})
    logs = []
    pg.on('console', lambda m: logs.append(m.text))
    pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    t0 = time.time()
    pg.goto(url)
    pg.wait_for_function('window.__ready === true', timeout=180000)
    print('ready in %.1fs' % (time.time() - t0), [l for l in logs][:20], flush=True)
    print('gpu', pg.evaluate("(() => { const g = document.querySelector('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })()"), flush=True)
    if mode == 'stills':
        for t in times:
            d = pg.evaluate('(t) => window.__png(t)', t)
            open(os.path.join(out, 't%05.2f.png' % t), 'wb').write(base64.b64decode(d.split(',', 1)[1]))
        print('stills', len(times), '%.1fs' % (time.time() - t0))
    else:
        dur = pg.evaluate('window.__dur'); fps = 24
        n = int(round(dur * fps))
        for i in range(n):
            d = pg.evaluate('(t) => window.__png(t)', i / fps)
            open(os.path.join(out, 'f%04d.png' % i), 'wb').write(base64.b64decode(d.split(',', 1)[1]))
            if i % 48 == 0: print('frame', i, '/', n, '%.1fs' % (time.time() - t0), flush=True)
        print('film frames', n, '%.1fs' % (time.time() - t0))
    errs = [l for l in logs if 'ERROR' in l.upper() or 'warn' in l.lower()]
    if errs: print('console:', errs[:30])
    b.close()
srv.shutdown()
