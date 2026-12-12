"""Language detection, manual language switch, and absence of French text in the English UI."""
import re
from playwright.sync_api import sync_playwright

errs = []
FRENCH_MARKERS = ['Largeur', 'Hauteur', 'Retirer', 'Dupliquer', 'Modifier', 'Feuille', 'feuille', 'Copies sur', 'Reprendre',
                  'Ajouter', 'Exporter', 'Couleur', 'Remplir', 'Annuler', 'Enregistr', 'Imprimer', 'Choisir', 'Réglages',
                  'Fermer', 'Supprimer', 'Télécharger']


def open_page(browser, locale):
    ctx = browser.new_context(locale=locale, viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                              has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.goto('http://localhost:8765/index.html')
    page.wait_for_timeout(700)
    return page


def french_hits(page):
    text = page.evaluate("document.getElementById('screens').textContent + ' ' + document.getElementById('themes').textContent")
    return sorted({w for w in FRENCH_MARKERS if w in text})


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = open_page(b, 'en-US')
    print('english browser -> html lang:', pg.get_attribute('html', 'lang'))
    print('english tab labels:', [e.inner_text() for e in pg.locator('.tab').all()])
    pg.click('.tab[data-go=designs]')
    pg.set_input_files('#file', ['asym.png', 'logo.svg'])
    pg.wait_for_function("document.getElementById('importmsg').textContent.toLowerCase().includes('added')", timeout=60000)
    pg.wait_for_timeout(800)
    card = pg.locator('#list .item').nth(0)
    print('english card text:', re.sub(r'\s+', ' ', card.inner_text()))
    print('card width aria:', card.locator('.w').get_attribute('aria-label'), '| link aria:', card.locator('.lk').get_attribute('aria-label'))
    pg.screenshot(path='lang-en-designs.png')
    for tab in ('sheet', 'prep', 'export'):
        if pg.locator(f'.tab[data-go={tab}]').count():
            pg.click(f'.tab[data-go={tab}]'); pg.wait_for_timeout(500); pg.screenshot(path=f'lang-en-{tab}.png')
    print('french words left in english UI:', french_hits(pg))
    # manual switch to French, then back to automatic (= English for this browser)
    pg.click('#themebtn'); pg.click('#langseg [data-lang=fr]'); pg.wait_for_timeout(1500)
    print('after choosing French -> html lang:', pg.get_attribute('html', 'lang'))
    if pg.is_visible('#resumeyes'):
        print('resume prompt in French:', pg.inner_text('#resumeyes'))
        pg.click('#resumeyes'); pg.wait_for_timeout(1000)
    pg.click('.tab[data-go=designs]'); pg.wait_for_timeout(400)
    print('card kept after switch:', pg.locator('#list .item').count())
    print('french card button:', pg.locator('#list .item').nth(0).locator('.mx').inner_text())
    pg.screenshot(path='lang-fr-designs.png')
    pg.reload(); pg.wait_for_timeout(1000)
    print('French choice persists:', pg.get_attribute('html', 'lang'))
    pg.click('#themebtn'); pg.click('#langseg [data-lang=auto]'); pg.wait_for_timeout(1500)
    print('auto again -> html lang:', pg.get_attribute('html', 'lang'))
    b.close()

    b = p.chromium.launch()
    pg = open_page(b, 'fr-CA')
    print('french browser -> html lang:', pg.get_attribute('html', 'lang'))
    b.close()
print('errors', errs)
