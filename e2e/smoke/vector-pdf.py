import time
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700); pg.click('.tab[data-go=designs]')
    pg.set_input_files('#file',['shapes.svg','gradient.svg','lshape.png']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1200)
    w=[4,2,3]; q=[2,1,1]
    for i in range(3):
        it=pg.locator('#list .item').nth(i); it.locator('.w').fill(str(w[i])); it.locator('.w').press('Enter'); it.locator('.q').fill(str(q[i])); it.locator('.q').press('Enter')
    pg.wait_for_timeout(1500)
    pg.click('.tab[data-go=export]'); pg.wait_for_timeout(300)
    if pg.is_checked('#outpsd'): pg.click('#outpsd')
    for i in ['outpng','outpdf']:
        if not pg.is_checked('#'+i): pg.click('#'+i)
    dls=[]
    pg.on('download',lambda d: dls.append(d))
    pg.click('#go'); pg.wait_for_function("document.getElementById('msg').textContent.startsWith('Prêt')",timeout=180000); pg.wait_for_timeout(800)
    for d in dls: d.save_as(d.suggested_filename); print('dl',d.suggested_filename)
    print(pg.inner_text('#msg')); print('erreurs',errs); b.close()
