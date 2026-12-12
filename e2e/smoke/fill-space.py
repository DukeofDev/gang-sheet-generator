from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e))); pg.on('console',lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('.tab[data-go=designs]')
    pg.set_input_files('#file',['asym.png','logo.svg','subject.jpg','small.png']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1200)
    cards=pg.locator('#list .item')
    # asym grand x3, les autres petits
    for i,(w,q) in enumerate([('5',3),('1.5',1),('1.2',1),('1',1)]):
        c=cards.nth(i); c.locator('.w').fill(w); c.locator('.w').press('Enter'); c.locator('.q').fill(str(q)); c.locator('.q').press('Enter')
    pg.wait_for_timeout(800)
    pg.click('.tab[data-go=sheet]'); pg.wait_for_timeout(800)
    print('avant:',pg.inner_text('#pageinfo'))
    pg.click('#fillgo'); pg.wait_for_timeout(400)
    print('proposition:',pg.inner_text('#filltxt'),'| ok visible',pg.is_visible('#fillok'))
    pg.screenshot(path='fl1.png')
    q_before=[cards.nth(i).locator('.q').input_value() for i in range(4)]
    pg.click('#fillok'); pg.wait_for_timeout(900)
    q_after=[cards.nth(i).locator('.q').input_value() for i in range(4)]
    print('quantites',q_before,'->',q_after,'| apres:',pg.inner_text('#pageinfo'),'| carte cachée',pg.is_hidden('#fillcard'))
    pg.click('#toast button'); pg.wait_for_timeout(700)
    print('annuler ->',[cards.nth(i).locator('.q').input_value() for i in range(4)],'|',pg.inner_text('#pageinfo'))
    pg.click('#fillgo'); pg.wait_for_timeout(300); pg.click('#fillno'); print('fermé:',pg.is_hidden('#fillcard'))
    box=pg.locator('#fillgo').bounding_box(); print('bouton',round(box['width']),'x',round(box['height']),'| scrollW',pg.evaluate('document.documentElement.scrollWidth'))
    print('erreurs:',errs); b.close()
