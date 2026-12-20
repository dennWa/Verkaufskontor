from playwright.sync_api import sync_playwright
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlparse
from zipfile import ZipFile
import os

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    p = browser.new_page(viewport={"width":390,"height":844})
    p.set_default_timeout(5000)
    p.on('pageerror',lambda e: print(e))
    p.goto(os.getenv("APP_URL","http://localhost:5173"))
    def click(name):
        p.get_by_role('button',name=name,exact=True).first.click()
    def fill(name,value):
        p.get_by_label(name).first.fill(value)
    def fits():
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    click('Neuer Artikel')
    fill('Artikelname','Testartikel')
    fill('Einkauf','20')
    fill('Wunschpreis','42')
    p.locator('form select').first.select_option('Verkauft')
    fill('Verkaufspreis','39')
    fill('Versandkosten','4.50')
    fill('Porto erhalten','3')
    fill('Verpackung','0.50')
    fill('Gebühren','2.50')
    p.get_by_label('Vinted aktiv').check()
    png=p.screenshot()
    p.locator('input[type=file]').first.set_input_files(dict(name='test.png',mimeType='image/png',buffer=png))
    p.locator('input[type=file]').last.set_input_files(dict(name='test.pdf',mimeType='application/pdf',buffer=b'%PDF-1.4'))
    click('Speichern')
    p.get_by_text('Vinted deaktivieren',exact=False).wait_for()
    p.reload()
    p.get_by_text('14,50',exact=False).first.wait_for()
    p.locator('.product img').wait_for()
    fits()
    with p.expect_download() as d:
        click('Excel')
    with ZipFile(d.value.path()) as z:
        assert '14.5' in z.read('xl/worksheets/sheet1.xml').decode()
    click('Einstellungen')
    with p.expect_download() as d:
        click('Backup erstellen')
    path=Path(tmp)/'backup.zip'
    d.value.save_as(path)
    with ZipFile(path) as z:
        assert len(z.namelist())==3
    click('Artikel')
    p.locator('.product').click()
    p.locator('footer').get_by_text('Papierkorb').click()
    p.locator('.product').wait_for(state='detached')
    click('Einstellungen')
    p.on('dialog',lambda dialog:dialog.accept())
    p.locator('input[type=file]').set_input_files(path)
    p.get_by_text('Bitte warten …').wait_for(state='hidden')
    click('Artikel')
    p.locator('.product img').wait_for()
    p.set_viewport_size(dict(width=1366,height=850))
    click('Übersicht')
    fits()

    p.set_viewport_size(dict(width=390,height=844))
    description = 'Erster Absatz.\n\nZweiter Absatz mit\nUmbruch.'
    listing_url = 'https://www.kleinanzeigen.de/s-anzeige/kamera/1234-245-101'
    photos = [f'https://images.kleinanzeigen.de/api/v1/prod-ads/images/{i}' for i in range(2)]

    def imported_ad(route):
        query = parse_qs(urlparse(route.request.url).query)
        if query.get('typ') == ['bild']:
            if query['url'] == [photos[0]]:
                route.fulfill(content_type='image/png', body=png)
            else:
                route.fulfill(status=502)
        else:
            assert query == {'plattform': ['Kleinanzeigen'], 'url': [listing_url]}
            route.fulfill(json={
                'title': 'Importierte Kamera',
                'description': description,
                'shortDescription': False,
                'price': 2499,
                'category': 'Foto',
                'attributes': [{'label': 'Zustand', 'value': 'Gut'}],
                'images': photos,
            })

    p.route('**/api/anzeigen-import?*', imported_ad)
    click('Neuer Artikel')
    fill('Kategorie', 'Eigene Kategorie')
    history = p.get_by_text('Preisverlauf & QR-Code', exact=True)
    listings = p.get_by_text('Anzeigen & Plattformpreise', exact=True)
    assert not listings.locator('..').evaluate('(details) => details.open')
    history.focus()
    history.press('Enter')
    listings.click()
    fill('Kleinanzeigen-Anzeigenlink', listing_url)
    click('Vorschau laden')
    p.get_by_text('Importierte Kamera', exact=True).wait_for()
    assert not p.get_by_label('Kategorie (vorhandenen Wert ersetzen)', exact=True).is_checked()
    assert p.get_by_role('textbox', name='Artikelname', exact=True).input_value() == ''
    click('Auswahl übernehmen')
    p.get_by_text('1 von 2 Fotos konnten nicht geladen werden.').wait_for()
    assert p.get_by_label('Artikelname', exact=True).input_value() == 'Importierte Kamera'
    assert p.locator('form textarea').input_value() == description
    assert p.get_by_label('Kategorie', exact=True).input_value() == 'Eigene Kategorie'
    assert p.get_by_label('Wunschpreis').input_value() == '24.99'
    assert p.get_by_role('region', name='Kleinanzeigen', exact=True).get_by_label('Angebot').input_value() == '24.99'
    fits()
    click('Speichern')
    product = p.locator('.product').filter(has_text='Importierte Kamera')
    product.locator('img').wait_for()
    product.click()
    assert listings.locator('..').evaluate('(details) => details.open')
    assert history.locator('..').evaluate('(details) => details.open')
    assert p.locator('form textarea').input_value() == description
    assert p.get_by_text('Zustand', exact=True).is_visible()
    listings.click()
    p.locator('form select').first.select_option('Inseriert')
    click('Speichern')
    p.reload()
    product.click()
    assert not listings.locator('..').evaluate('(details) => details.open')
    assert history.locator('..').evaluate('(details) => details.open')
    print('OK')
