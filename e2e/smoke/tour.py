import zipfile, io, re
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('PAGEERR '+str(e))); pg.on('console',lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    print('onglet initial:',pg.evaluate("document.body.dataset.tab"),'| theme:',pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc')"))
    pg.screenshot(path='u1_pack_vide.png')
    pg.click('.tab[data-go=designs]'); pg.screenshot(path='u2_designs_vide.png')
    pg.set_input_files('#file',['asym.png','logo.svg','subject.jpg']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1200)
    cards=pg.locator('#list .item')
    print('cartes:',cards.count())
    for i in range(cards.count()):
        c=cards.nth(i); print('  ',c.locator('.nm').input_value(),'|',c.locator('.chip.fmt').inner_text(),'|',c.locator('.dpi').inner_text(),'|',c.locator('.chip.st').inner_text(),'|',c.locator('.w').input_value(),'po ×',c.locator('.q').input_value())
    pg.screenshot(path='u3_designs.png')
    # stepper largeur
    c0=cards.nth(0); d0=c0.locator('.dpi').inner_text(); c0.locator('.wp').click(); c0.locator('.wp').click(); pg.wait_for_timeout(300)
    print('largeur apres +0,2:',c0.locator('.w').input_value(),'| DPI',d0,'->',c0.locator('.dpi').inner_text())
    c0.locator('.qp').click(); print('quantite:',c0.locator('.q').input_value())
    # editeur PNG
    c0.locator('.ed').click(); pg.wait_for_selector('#subj:not([hidden])'); pg.wait_for_timeout(600)
    print('editeur: titre',pg.inner_text('#subjTitle'),'| label',pg.inner_text('#edlabel'),'| dpiexp',pg.inner_text('#dpiexp'))
    pg.screenshot(path='u4_editeur_taille.png')
    pg.click('#wpresets [data-w="4"]'); pg.wait_for_timeout(300); print('preset 4 po ->',pg.inner_text('#wval'),'|',pg.inner_text('#dpiexp'))
    pg.click('#maxdpi'); pg.wait_for_timeout(300); print('max 300 ->',pg.inner_text('#wval'),'|',pg.inner_text('#dpiexp'))
    pg.click('#edtools [data-tool=Detour]'); pg.wait_for_timeout(300); pg.screenshot(path='u5_editeur_detour.png')
    print('detour: rmbg',pg.is_checked('#rmbg'),'tools visibles',pg.is_visible('#tools'),'svgNote',pg.is_visible('#svgNote'))
    pg.click('#edtools [data-tool=Format]'); pg.wait_for_timeout(200); print('format:',pg.inner_text('#finfo').replace('\n',' | ')); pg.screenshot(path='u6_editeur_format.png')
    pg.click('#eddone'); pg.wait_for_timeout(300); print('editeur ferme:',pg.is_hidden('#subj'))
    # SVG editeur
    pg.locator('#list .item').nth(1).locator('.ed').click(); pg.wait_for_selector('#subj:not([hidden])'); pg.wait_for_timeout(500)
    pg.click('#edtools [data-tool=Detour]'); print('SVG detour: note visible',pg.is_visible('#svgNote'),'| tools cachés',pg.is_hidden('#rasterOnly'))
    pg.click('#edtools [data-tool=Taille]'); print('SVG taille:',pg.inner_text('#dpiexp'),'| max dpi visible',pg.is_visible('#maxdpi'))
    pg.screenshot(path='u7_editeur_svg.png'); pg.click('#edclose'); pg.wait_for_timeout(200)
    # JPG : editeur detourage + avant/apres
    pg.locator('#list .item').nth(2).locator('.ed').click(); pg.wait_for_selector('#subj:not([hidden])'); pg.wait_for_timeout(500)
    pg.click('#edtools [data-tool=Detour]'); pg.wait_for_timeout(300)
    h=lambda: pg.evaluate("(()=>{const c=document.getElementById('ed');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)n++;return [n,c.width*c.height]})()")
    print('JPG detoure (opaques,total):',h())
    box=pg.locator('#ba').bounding_box(); pg.mouse.move(box['x']+10,box['y']+10); pg.mouse.down(); pg.wait_for_timeout(300); print('  maintenu (avant):',h()); pg.mouse.up(); pg.wait_for_timeout(300); print('  relache (apres):',h())
    pg.click('#eddone')
    # Feuille
    pg.click('.tab[data-go=sheet]'); pg.wait_for_timeout(900); pg.screenshot(path='u8_feuille.png')
    print('count:',pg.inner_text('#count'),'| pageinfo',pg.inner_text('#pageinfo'),'| chips pages',pg.locator('#pagechips .chip').count())
    # tap tuile : centre du premier item
    pv=pg.locator('#pv'); bb=pv.bounding_box(); pg.mouse.click(bb['x']+bb['width']*0.2, bb['y']+bb['height']*0.15); pg.wait_for_timeout(700)
    print('tap tuile -> editeur ouvert:',pg.is_visible('#subj'),pg.inner_text('#subjTitle') if pg.is_visible('#subj') else '')
    if pg.is_visible('#subj'): pg.click('#edclose')
    # reglages
    pg.click('#openSet'); pg.wait_for_timeout(400); pg.screenshot(path='u9_reglages.png')
    pg.click('#sheetchips [data-v="11x17"]'); pg.wait_for_timeout(500); print('feuille 11x17 ->',pg.inner_text('#count'))
    pg.fill('#margin_r','10'); pg.dispatch_event('#margin_r','input'); print('marge:',pg.input_value('#margin'),pg.inner_text('#margin_v'))
    pg.click('#closeSet'); pg.wait_for_timeout(300)
    # Pack
    pg.click('.tab[data-go=pack]'); pg.wait_for_timeout(500); pg.screenshot(path='u10_pack.png')
    print('resume:',pg.inner_text('#sumBig'),'|',pg.inner_text('#sumChips').replace('\n',' | '),'| mode',pg.eval_on_selector('#modeSeg .segb[aria-checked=true]','e=>e.textContent'))
    print('A corriger visible:',pg.is_visible('#fix'),'|',pg.inner_text('#fixTitle'))
    # Export
    pg.fill('#pack','Pack Été'); pg.click('.tab[data-go=export]'); pg.wait_for_timeout(500); pg.screenshot(path='u11_export.png')
    print('checklist:',pg.inner_text('#check').replace('\n',' | '))
    liste=[x for x in pg.inner_text('#ziplist').split('\n') if x]; print('zip liste:',liste)
    with pg.expect_download(timeout=120000) as dl: pg.click('#zip')
    path=dl.value.path(); z=zipfile.ZipFile(path); names=z.namelist(); print('zip reel:',names,'| testzip',z.testzip(),'| identique a la liste:',sorted(names)==sorted(liste))
    # swipe retirer + annuler
    pg.click('.tab[data-go=designs]'); pg.wait_for_timeout(300)
    n0=pg.locator('#list .item').count(); it=pg.locator('#list .item').nth(1).locator('.in'); bx=it.bounding_box()
    cdp=ctx.new_cdp_session(pg); y=bx['y']+40; x0=bx['x']+25
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x0,'y':y}]})
    for dx in range(10,150,20): cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x0+dx,'y':y}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); pg.wait_for_timeout(500)
    print('swipe droite: cartes',n0,'->',pg.locator('#list .item').count(),'| toast:',pg.inner_text('#toast') if pg.is_visible('#toast') else None)
    pg.screenshot(path='u12_toast.png')
    pg.click('#toast button'); pg.wait_for_timeout(500); print('apres Annuler: cartes',pg.locator('#list .item').count())
    # theme
    pg.click('#themebtn'); pg.click('.th-opt[data-theme=lavande]'); pg.wait_for_timeout(300); acc=pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc')")
    pg.screenshot(path='u13_themes.png'); pg.reload(); pg.wait_for_timeout(1200); acc2=pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc')")
    print('theme lavande',acc.strip(),'-> apres rechargement',acc2.strip())
    print('scrollWidth',pg.evaluate("document.documentElement.scrollWidth"))
    b.close()
print('errors',errs)
