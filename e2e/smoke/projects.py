import zipfile
from playwright.sync_api import sync_playwright
errs=[]
def n_designs(pg): return pg.locator('#list .item').count()
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(locale='fr-CA',viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,accept_downloads=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(700); pg.click('.tab[data-go=designs]')
    pg.set_input_files('#file',['asym.png','logo.svg','subject.jpg']); pg.wait_for_function("document.getElementById('importmsg').textContent.includes('ajouté')",timeout=60000); pg.wait_for_timeout(1200)
    print('designs:',n_designs(pg))
    pg.click('.tab[data-go=sheet]'); pg.click('#openSet'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{const r=document.getElementById('outlineWidth_r'); r.value=2; r.dispatchEvent(new Event('input',{bubbles:true}));}"); pg.check('#cutLines'); pg.click('#closeSet')
    pg.fill('#pack','Été 2027') if pg.is_visible('#pack') else None
    pg.click('.tab[data-go=pack]'); pg.wait_for_timeout(400); pg.fill('#pack','Été 2027')
    pg.click('#projcard summary'); print('liste vide:',pg.locator('#pjlist li').all_inner_texts())
    pg.click('#pjver'); pg.wait_for_timeout(500); pg.click('#pjdup'); pg.wait_for_timeout(500); pg.click('#pjdup'); pg.wait_for_timeout(500); pg.click('#pjmod'); pg.wait_for_timeout(700)
    for t in pg.locator('#pjlist li').all_inner_texts(): print(' -',t.replace('\n',' | '))
    with pg.expect_download(timeout=60000) as dl: pg.click('#pjexp')
    path=dl.value.path(); name=dl.value.suggested_filename; z=zipfile.ZipFile(path); print('fichier:',name,z.namelist())
    pg.screenshot(path='pj1.png',full_page=True)
    # nouveau projet (avec version auto)
    pg.evaluate("document.getElementById('newproj').scrollIntoView()"); pg.click('#newproj'); pg.click('#newproj'); pg.wait_for_timeout(1500)
    print('après nouveau:',n_designs(pg),'| liste:',pg.locator('#pjlist li b').all_inner_texts())
    # import du fichier
    pg.set_input_files('#pjfile',path); pg.wait_for_timeout(3500)
    pg.click('.tab[data-go=designs]'); print('importé designs:',n_designs(pg))
    pg.click('.tab[data-go=sheet]'); pg.click('#openSet'); pg.wait_for_timeout(300); print('outlineWidth:',pg.input_value('#outlineWidth'),'cutLines:',pg.is_checked('#cutLines')); pg.click('#closeSet')
    pg.click('.tab[data-go=pack]'); print('nom:',pg.input_value('#pack'))
    # ouvrir un modèle
    pg.locator('#pjlist li').filter(has_text='Modèle').locator('button', has_text='Utiliser').click(); pg.wait_for_timeout(3500)
    pg.click('.tab[data-go=designs]'); print('modèle ouvert designs:',n_designs(pg))
    # fichier invalide
    open('faux.txt','w').write('nimporte quoi'); pg.click('.tab[data-go=pack]'); pg.set_input_files('#pjfile','faux.txt'); pg.wait_for_timeout(800); print('toast:',pg.inner_text('#toast'))
    # reprise auto après rechargement
    pg.wait_for_timeout(2500); pg.reload(); pg.wait_for_timeout(1500)
    if pg.is_visible('#resumeyes'): pg.click('#resumeyes'); pg.wait_for_timeout(2500)
    pg.click('.tab[data-go=designs]'); print('après rechargement designs:',n_designs(pg))
    pg.click('.tab[data-go=pack]'); pg.click('#projcard summary') if not pg.get_attribute('#projcard','open')!=None else None
    print('scrollW',pg.evaluate('document.documentElement.scrollWidth'),'erreurs',errs); b.close()
