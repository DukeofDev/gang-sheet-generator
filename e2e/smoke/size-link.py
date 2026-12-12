import zipfile, struct
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700)
    pg.click('.tab[data-go=designs]'); pg.set_input_files('#file',['asym.png','logo.svg']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(800)
    c=pg.locator('#list .item').nth(0)
    g=lambda: (c.locator('.w').input_value(),c.locator('.h').input_value(),c.locator('.dpi').inner_text(),c.locator('.lk').get_attribute('aria-pressed'))
    print('depart (asym 2:1)',g()); pg.screenshot(path='t1.png')
    c.locator('.wp').click(); pg.wait_for_timeout(200); print('largeur +0,1 (lie):',g())
    c.locator('.hp').click(); pg.wait_for_timeout(200); print('hauteur +0,1 (lie):',g())
    c.locator('.lk').click(); pg.wait_for_timeout(200); print('delie:',g())
    c.locator('.hp').click(); c.locator('.hp').click(); pg.wait_for_timeout(200); print('hauteur +0,2 delie:',g(),'| hint:',c.locator('.lkhint').inner_text())
    c.locator('.wp').click(); pg.wait_for_timeout(200); print('largeur +0,1 delie (hauteur fixe):',g())
    pg.screenshot(path='t2.png')
    c.locator('.lkhint').click(); pg.wait_for_timeout(200); print('proportions d origine:',g(),'| hint visible',c.locator('.lkhint').is_visible())
    c.locator('.lk').click(); c.locator('.hp').click(); c.locator('.hp').click(); pg.wait_for_timeout(200); print('re-lie puis hauteur +0,2:',g())
    # stretch then export: check the pixels of the individual PNG
    c.locator('.lk').click(); c.locator('.h').fill('1'); c.locator('.h').dispatch_event('input'); pg.wait_for_timeout(300); c.locator('.w').fill('2'); c.locator('.w').dispatch_event('input'); pg.wait_for_timeout(300)
    print('etire 2 x 1 :',g())
    c.locator('.ed').click(); pg.wait_for_selector('#subj:not([hidden])'); pg.wait_for_timeout(500); print('editeur label:',pg.inner_text('#wval'),'| edwv/edhv',pg.input_value('#edwv'),pg.input_value('#edhv'),'| lien',pg.get_attribute('#edlink','aria-pressed'),'| hint',pg.inner_text('#edreset'))
    pg.click('#edhp'); pg.wait_for_timeout(200); print('editeur hauteur + :',pg.input_value('#edwv'),pg.input_value('#edhv')); pg.screenshot(path='t3.png')
    pg.click('#edlink'); pg.click('#edwp'); pg.wait_for_timeout(200); print('editeur lie puis largeur + :',pg.input_value('#edwv'),pg.input_value('#edhv'))
    pg.click('#eddone'); pg.wait_for_timeout(300)
    # recharge : persistance
    pg.wait_for_timeout(2500); pg.reload(); pg.wait_for_timeout(1500)
    if pg.is_visible('#resumeyes'): pg.click('#resumeyes'); pg.wait_for_timeout(1500)
    pg.click('.tab[data-go=designs]'); c=pg.locator('#list .item').nth(0); print('apres rechargement:',(c.locator('.w').input_value(),c.locator('.h').input_value(),c.locator('.lk').get_attribute('aria-pressed')))
    # export: dimensions of the individual PNG
    pg.click('.tab[data-go=export]'); pg.wait_for_timeout(600)
    with pg.expect_download(timeout=120000) as dl: pg.click('#zip')
    z=zipfile.ZipFile(dl.value.path())
    for n in z.namelist():
        if n.endswith('.png') and 'gangsheet' not in n:
            d=z.read(n); w,h=struct.unpack('>II',d[16:24]); print(n,w,'x',h,'px')
    pg.click('.tab[data-go=sheet]'); pg.wait_for_timeout(600); pg.screenshot(path='t4.png')
    b.close()
print('errors',errs)
