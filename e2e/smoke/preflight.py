from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},has_touch=True,is_mobile=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700)
    pg.click('.tab[data-go=designs]'); pg.set_input_files('#file',['pf_semi.png','pf_dust.png','pf_white.png','pf_thin.png','asym.png']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(3500)
    pg.click('.tab[data-go=pack]'); pg.wait_for_timeout(500)
    print('A corriger:',pg.inner_text('#fixTitle'))
    for li in pg.locator('#fixlist .fixi').all(): print(' -',li.inner_text().replace('\n',' | '))
    pg.screenshot(path='pf1.png',full_page=True)
    # corrections
    pg.locator('#fixlist button:has-text("Netteté des bords")').first.click(); pg.wait_for_timeout(1500)
    pg.locator('#fixlist button:has-text("Nettoyer")').first.click(); pg.wait_for_timeout(1500)
    print('apres corrections:'); 
    for li in pg.locator('#fixlist .fixi').all(): print(' -',li.inner_text().replace('\n',' | '))
    pg.click('.tab[data-go=export]'); pg.wait_for_timeout(500); print('checklist:',[x for x in pg.inner_text('#check').split('\n') if 'vérifier' in x or 'impression' in x])
    b.close()
print('errors',errs)
