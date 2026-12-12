import zipfile
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700)
    pg.click('.tab[data-go=designs]'); pg.set_input_files('#file',['asym.png','logo.svg','small.png']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(800)
    n=lambda: pg.locator('#list .item').count()
    rows=lambda: [(pg.locator('#list .item').nth(i).locator('.nm').input_value(),pg.locator('#list .item').nth(i).locator('.w').input_value(),pg.locator('#list .item').nth(i).locator('.dpi').inner_text()) for i in range(n())]
    print('depart',rows())
    pg.click('#selmode'); pg.locator('#list .item').nth(0).locator('.in').click(position={'x':200,'y':20}); pg.click('#bulkVariants'); pg.wait_for_timeout(200)
    pg.screenshot(path='v1.png'); pg.click('#varcreate'); pg.wait_for_timeout(500)
    print('apres variantes (asym 2 po):',n(),rows(),'|',pg.inner_text('#toast').split('\n')[0])
    pg.click('#varpanel button#varcreate') if pg.is_visible('#varcreate') else None
    pg.click('#bulkVariants'); pg.click('#varcreate'); pg.wait_for_timeout(300); print('2e fois:',n(),'|',pg.inner_text('#toast').split('\n')[0])
    pg.click('#bulkUndo'); pg.wait_for_timeout(300); print('annuler ->',n())
    pg.click('#bulkNone'); pg.click('#bulkVariants') if not pg.is_visible('#varcreate') else None; pg.click('#varcreate'); pg.wait_for_timeout(500); print('sans selection = tous:',n(),'|',pg.inner_text('#toast').split('\n')[0])
    pg.click('#bulkDone'); pg.click('.tab[data-go=export]'); pg.wait_for_timeout(600)
    liste=[x for x in pg.inner_text('#ziplist').split('\n') if x]; print('zip liste',len(liste))
    with pg.expect_download(timeout=120000) as dl: pg.click('#zip')
    z=zipfile.ZipFile(dl.value.path()); print('zip',len(z.namelist()),'fichiers', 'ok' if z.testzip() is None else 'KO', sorted(x for x in z.namelist() if x.endswith('.png') and 'gangsheet' not in x)[:4])
    b.close()
print('errors',errs)
