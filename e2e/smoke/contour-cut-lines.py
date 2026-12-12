import zipfile, io, re
from PIL import Image
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700); pg.click('.tab[data-go=designs]')
    pg.set_input_files('#file',['asym.png','logo.svg']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1000)
    pg.click('.tab[data-go=sheet]'); pg.wait_for_timeout(800); c0=pg.inner_text('#count'); pg.screenshot(path='ct0.png')
    pg.click('#openSet'); pg.wait_for_timeout(400)
    pg.evaluate("()=>{const r=document.getElementById('outlineWidth_r'); r.value=3; r.dispatchEvent(new Event('input',{bubbles:true}));}")
    print('label:',pg.inner_text('#outlineWidth_v'),'| chips visibles:',pg.is_visible('#outlineColor'))
    pg.click('#outlineColor [data-c="#000000"]'); pg.click('#outlinePickLabel') if False else None
    pg.check('#cutLines'); pg.wait_for_timeout(300); pg.screenshot(path='ct_set.png')
    pg.click('#closeSet'); pg.wait_for_timeout(1500); c1=pg.inner_text('#count'); print('avant:',c0,'| après:',c1); pg.screenshot(path='ct1.png')
    pg.click('.tab[data-go=export]'); pg.wait_for_timeout(300)
    if pg.is_checked('#outpsd'): pg.click('#outpsd')
    if not pg.is_checked('#outpng'): pg.click('#outpng')
    if not pg.is_checked('#outpdf'): pg.click('#outpdf')
    pg.wait_for_function("!document.getElementById('zip').disabled",timeout=60000)
    with pg.expect_download(timeout=180000) as dl: pg.click('#zip')
    z=zipfile.ZipFile(dl.value.path()); print(z.namelist())
    for n in z.namelist():
        if 'gangsheet' in n and n.endswith('.png'): open('ct_sheet.png','wb').write(z.read(n)); print('png',Image.open(io.BytesIO(z.read(n))).size)
        if n.endswith('.pdf'):
            d=z.read(n); open('ct_sheet.pdf','wb').write(d); t=d.decode('latin1'); print('pdf',len(d),'CutContour' in t, t.count(' h S'))
    # reprise après rechargement
    pg.wait_for_timeout(2500); pg.reload(); pg.wait_for_timeout(1500)
    if pg.is_visible('#resumeyes'): pg.click('#resumeyes'); pg.wait_for_timeout(1500)
    pg.click('.tab[data-go=sheet]'); pg.wait_for_timeout(500); pg.click('#openSet'); pg.wait_for_timeout(300); print('persisté outlineWidth:',pg.input_value('#outlineWidth'),'cutLines:',pg.is_checked('#cutLines'),'noir:',pg.get_attribute('#outlineColor [data-c="#000000"]','aria-checked'))
    print('erreurs',errs); b.close()
