import zipfile, io, time
from PIL import Image
from playwright.sync_api import sync_playwright
errs=[]
def run(tightPlacement):
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700); pg.click('.tab[data-go=designs]')
        pg.set_input_files('#file',['lshape.png','circle.png']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1000)
        L=pg.locator('#list .item').nth(0); R=pg.locator('#list .item').nth(1)
        L.locator('.w').fill('5'); L.locator('.w').press('Enter'); L.locator('.q').fill('3'); L.locator('.q').press('Enter')
        R.locator('.w').fill('1.5'); R.locator('.w').press('Enter'); R.locator('.q').fill('14'); R.locator('.q').press('Enter'); pg.wait_for_timeout(600)
        pg.click('.tab[data-go=sheet]'); pg.click('#openSet'); pg.wait_for_timeout(300)
        if tightPlacement: pg.check('#tightPlacement')
        pg.click('#closeSet'); t=time.time(); pg.wait_for_timeout(3000)
        txt=pg.inner_text('#count'); info=pg.inner_text('#pageinfo'); print('tightPlacement' if tightPlacement else 'classique','->',txt,'|',info); pg.screenshot(path=('ns_serre.png' if tightPlacement else 'ns_rect.png'),full_page=False)
        if tightPlacement:
            pg.click('.tab[data-go=export]'); pg.wait_for_timeout(300)
            for i in ['outpsd','outpdf']:
                if pg.is_checked('#'+i): pg.click('#'+i)
            if not pg.is_checked('#outpng'): pg.click('#outpng')
            with pg.expect_download(timeout=180000) as dl: pg.click('#go')
            f=dl.value; f.save_as('ns_sheet.png' if f.suggested_filename.endswith('.png') else 'ns_dl.zip'); print('dl',f.suggested_filename)
        b.close()
run(False); run(True); print('erreurs',errs)
