import glob, time
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e))); pg.on('console',lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.evaluate("window.__lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push(Math.round(e.duration))}).observe({entryTypes:['longtask']})")
    pg.click('.tab[data-go=designs]'); files=sorted(glob.glob('mix60/*'))
    t=time.time(); pg.set_input_files('#file',files); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=180000); t1=time.time()-t
    pg.wait_for_function("document.getElementById('gauge') && !document.getElementById('gauge').hidden",timeout=60000); t2=time.time()-t
    print('60 designs PNG/JPG/WebP/SVG : import',round(t1,1),'s | première feuille + jauge',round(t2,1),'s | cartes',pg.locator('#list .item').count())
    # replan seul : changer une quantité
    c=pg.locator('#list .item').nth(5); t=time.time(); c.locator('.qp').click()
    pg.wait_for_function("document.getElementById('gaugetxt').textContent.length>0"); pg.wait_for_timeout(600)
    print('gauge:',pg.inner_text('#gaugetxt'),'| longtasks (ms):',sorted(pg.evaluate('window.__lt'),reverse=True)[:6],'| mémoire JS (Mo):',round(pg.evaluate('performance.memory?performance.memory.usedJSHeapSize/1048576:-1')))
    print('erreurs:',errs); b.close()
