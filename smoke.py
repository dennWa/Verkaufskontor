from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import date, timedelta
import json
import base64
import struct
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
    design = p.get_by_role('group', name='Design')
    for mode in ('Dark', 'Light', 'Cozy'):
        design.get_by_role('button', name=mode).click()
        assert p.locator('html').get_attribute('data-theme') == mode.lower()
        fits()
    p.reload()
    assert design.get_by_role('button', name='Cozy').get_attribute('aria-pressed') == 'true'
    click('Neuer Artikel')
    assert p.locator('textarea').evaluate('(el) => el.compareDocumentPosition(document.querySelector("input[type=file]")) & Node.DOCUMENT_POSITION_FOLLOWING')
    assert p.locator('input[type=file]').first.evaluate('(el) => el.compareDocumentPosition(document.querySelector("details")) & Node.DOCUMENT_POSITION_FOLLOWING')
    assert not p.get_by_label('Wiedervorlage').count()
    assert not p.get_by_label('Erinnerungstext').count()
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
    jpeg=p.screenshot(type='jpeg')
    webp=base64.b64decode(p.evaluate('''() => {
        const c = document.createElement('canvas');
        c.width = 40; c.height = 20;
        c.getContext('2d').fillRect(0, 0, 40, 20);
        return c.toDataURL('image/webp').split(',')[1];
    }'''))
    p.locator('input[type=file]').first.set_input_files([
        dict(name='test.png',mimeType='image/png',buffer=png),
        dict(name='test.jpg',mimeType='image/jpeg',buffer=jpeg),
        dict(name='web.webp',mimeType='image/webp',buffer=webp),
    ])
    p.locator('input[type=file]').last.set_input_files(dict(name='test.pdf',mimeType='application/pdf',buffer=b'%PDF-1.4'))
    # Export pending photos in their original dimensions, with duplicate stems and different formats.
    png_magic = b'\x89PNG\r\n\x1a\n'
    def check_photo_zip():
        with p.expect_download() as d:
            click('Alle Fotos als PNG herunterladen')
        assert d.value.suggested_filename == 'ART-0001-Fotos.zip'
        with ZipFile(d.value.path()) as z:
            assert z.namelist() == ['01-test.png', '02-test.png', '03-web.png']
            for name in z.namelist():
                assert z.read(name).startswith(png_magic)
            assert z.read('01-test.png') == png
            assert struct.unpack('>II', z.read('02-test.png')[16:24]) == (390, 844)
            assert struct.unpack('>II', z.read('03-web.png')[16:24]) == (40, 20)
    check_photo_zip()
    with p.expect_download() as d:
        p.locator('form .line').filter(has_text='test.jpg').get_by_role('button', name='Herunterladen').click()
    assert d.value.suggested_filename == 'test.png'
    assert Path(d.value.path()).read_bytes().startswith(png_magic)
    with p.expect_download() as d:
        p.locator('form .line').filter(has_text='test.pdf').get_by_role('button', name='Herunterladen').click()
    assert d.value.suggested_filename == 'test.pdf'
    click('Speichern')
    p.locator('form').wait_for(state='detached')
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
        assert len(z.namelist())==5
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
    p.locator('.product').click()
    check_photo_zip()
    click('Schließen')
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
    p.locator('form').wait_for(state='detached')
    product = p.locator('.product').filter(has_text='Importierte Kamera')
    product.locator('img').wait_for()
    assert product.locator('.platform-badge').all_text_contents() == ['K']
    product.click()
    assert listings.locator('..').evaluate('(details) => details.open')
    assert history.locator('..').evaluate('(details) => details.open')
    assert p.locator('form textarea').input_value() == description
    assert p.get_by_text('Zustand', exact=True).is_visible()
    listings.click()
    p.locator('form select').first.select_option('Inseriert')
    click('Speichern')
    p.locator('form').wait_for(state='detached')
    p.reload()
    product.click()
    assert not listings.locator('..').evaluate('(details) => details.open')
    assert history.locator('..').evaluate('(details) => details.open')
    # New links are backed up independently, even without importing their fields.
    listings.click()
    vinted_url = 'https://www.vinted.de/items/12345-kamera'
    ebay_url = 'https://www.ebay.de/itm/123456789012'
    def other_ad(route):
        query = parse_qs(urlparse(route.request.url).query)
        platform = query['plattform'][0]
        if query.get('typ') == ['bild']:
            route.fulfill(content_type='image/png', body=png)
        else:
            route.fulfill(json={
                'title': platform + ' Kamera',
                'description': platform + ' Beschreibung',
                'shortDescription': False,
                'price': 3000,
                'category': 'Foto',
                'attributes': [{'label': 'Zustand', 'value': 'Gut'}],
                'images': ['https://i.ebayimg.com/images/kamera.jpg' if platform == 'eBay'
                           else 'https://images1.vinted.net/kamera.jpg'],
            })
    p.unroute('**/api/anzeigen-import?*', imported_ad)
    p.route('**/api/anzeigen-import?*', other_ad)
    vinted_active = p.get_by_label('Vinted aktiv')
    fill('Vinted-Anzeigenlink', vinted_url)
    assert vinted_active.is_checked()
    vinted_active.uncheck()
    assert not vinted_active.is_checked()
    vinted_active.check()
    fill('Vinted-Anzeigenlink', '')
    assert not vinted_active.is_checked()
    fill('Vinted-Anzeigenlink', vinted_url)
    assert vinted_active.is_checked()
    fill('eBay-Anzeigenlink', ebay_url)
    assert p.get_by_label('eBay aktiv').is_checked()
    vinted = p.get_by_role('region', name='Vinted', exact=True)
    vinted.get_by_role('button', name='Vorschau laden', exact=True).click()
    vinted.get_by_text('Vinted Kamera', exact=True).wait_for()
    vinted.get_by_role('button', name='Abbrechen', exact=True).click()
    p.get_by_label('Kleinanzeigen aktiv').check()
    p.get_by_label('Vinted aktiv').check()
    p.get_by_label('eBay aktiv').check()
    since = p.get_by_label('Aktiv seit / zuletzt verlängert')
    assert since.input_value() == ''
    assert p.get_by_role('button', name='Verlängert & speichern').is_disabled()
    click('Speichern')
    p.locator('form').wait_for(state='detached')
    assert product.locator('.platform-badge').all_text_contents() == ['K', 'V', 'E']
    for platform, url in [('Kleinanzeigen', listing_url), ('Vinted', vinted_url), ('eBay', ebay_url)]:
        assert product.get_by_role('link', name=platform + '-Anzeige öffnen').get_attribute('href') == url
    p.context.route(vinted_url, lambda route: route.fulfill(body='Vinted-Testanzeige'))
    with p.expect_popup() as popup:
        product.get_by_role('link', name='Vinted-Anzeige öffnen').click()
    popup.value.wait_for_url(vinted_url)
    popup.value.close()
    assert not p.locator('.editor-form').count()
    fits()
    p.reload()
    product.click()
    assert since.input_value() == ''
    p.get_by_label('Vinted aktiv').uncheck()
    p.get_by_label('eBay aktiv').uncheck()
    since.fill((date.today() - timedelta(days=51)).isoformat())
    click('Speichern')
    p.locator('form').wait_for(state='detached')
    assert product.locator('.platform-badge').all_text_contents() == ['K']
    assert 'renewal-due' not in product.get_attribute('class')
    p.reload()
    product.click()
    p.unroute('**/api/anzeigen-import?*', other_ad)
    p.route('**/api/anzeigen-import?*', lambda route: route.fulfill(status=502))
    ka = p.get_by_role('region', name='Kleinanzeigen', exact=True)
    # The archive is usable after the marketplace goes offline, including its photos.
    p.get_by_role('button', name='Anhang entfernen').click()
    fill('Beschreibung', 'Geänderte Beschreibung')
    ka.get_by_role('button', name='Gesicherte Vorschau öffnen').click()
    archive = p.get_by_role('dialog', name='Gesicherte Kleinanzeigen-Vorschau')
    archive.locator('img').wait_for()
    assert archive.get_by_text(description, exact=True).is_visible()
    assert p.evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth')
    archive.get_by_role('button', name='Alles auswählen').click()
    archive.get_by_role('button', name='Auswahl übernehmen').click()
    assert p.locator('form textarea').input_value() == description
    p.locator('form .line img').wait_for()
    assert p.locator('form .line img').count() == 1
    for platform in ['Vinted', 'eBay']:
        p.get_by_role('region', name=platform, exact=True).get_by_role('button', name='Gesicherte Vorschau öffnen').click()
        archive = p.get_by_role('dialog', name=f'Gesicherte {platform}-Vorschau')
        archive.get_by_text(platform + ' Beschreibung', exact=True).wait_for()
        archive.locator('img').wait_for()
        archive.get_by_role('button', name='Vorschau schließen').click()
    # The deadline starts exactly on day 52 and is cleared by recording renewal.
    since.fill((date.today() - timedelta(days=52)).isoformat())
    click('Speichern')
    p.locator('form').wait_for(state='detached')
    product.locator('.renewal-label').wait_for()
    p.reload()
    product.locator('.renewal-label').wait_for()
    product.click()
    assert p.get_by_text('Kleinanzeigen verlängern', exact=True).last.is_visible()
    click('Als verlängert markieren')
    p.locator('form').wait_for(state='detached')
    product.locator('.renewal-label').wait_for(state='detached')
    p.reload()
    assert 'renewal-due' not in product.get_attribute('class')
    product.click()
    assert since.input_value() == date.today().isoformat()
    # Sell from the article header and verify grouping, sale price and platform.
    click('Verkaufen')
    p.get_by_label('Verkauft über').select_option('eBay')
    fill('Verkaufspreis', '37.50')
    click('Speichern')
    p.locator('form').wait_for(state='detached')
    sold_group = p.locator('.article-group').filter(has_text='Verkaufte Artikel')
    sold_group.locator('.product').filter(has_text='Importierte Kamera').get_by_text('37,50', exact=False).wait_for()
    assert 'renewal-due' not in product.get_attribute('class')
    # Verify both shared and archive-only image files are part of the backup.
    click('Einstellungen')
    with p.expect_download() as d:
        click('Backup erstellen')
    archive_path = Path(tmp) / 'anzeigen-backup.zip'
    d.value.save_as(archive_path)
    with ZipFile(archive_path) as z:
        items = json.loads(z.read('kontor.json'))['items']
        article = next(a for a in items if a['name'] == 'Importierte Kamera')
        for platform in ['Kleinanzeigen', 'Vinted', 'eBay']:
            f = article['listings'][platform]['preview']['photos'][0]
            assert f['id'] in z.namelist()
    # Restore into a different browser context with no existing attachments.
    p = browser.new_page(viewport={'width': 390, 'height': 844})
    p.set_default_timeout(5000)
    p.goto(os.getenv('APP_URL', 'http://localhost:5173'))
    p.on('dialog', lambda dialog: dialog.accept())
    p.route('**/api/anzeigen-import?*', lambda route: route.fulfill(status=502))
    click('Einstellungen')
    p.locator('input[type=file]').set_input_files(archive_path)
    p.get_by_text('Bitte warten …').wait_for(state='hidden')
    click('Artikel')
    product = p.locator('.product').filter(has_text='Importierte Kamera')
    product.locator('img').wait_for()
    product.click()
    # Sold articles open their platform section by default.
    for platform in ['Kleinanzeigen', 'Vinted', 'eBay']:
        p.get_by_role('region', name=platform, exact=True).get_by_role('button', name='Gesicherte Vorschau öffnen').click()
        archive = p.get_by_role('dialog', name=f'Gesicherte {platform}-Vorschau')
        archive.locator('img').wait_for()
        archive.get_by_role('button', name='Vorschau schließen').click()
    p.get_by_role('region', name='Kleinanzeigen', exact=True).get_by_role('button', name='Gesicherte Vorschau öffnen').click()
    archive = p.get_by_role('dialog', name='Gesicherte Kleinanzeigen-Vorschau')
    archive.locator('img').wait_for()
    with p.expect_download() as d:
        archive.get_by_role('button', name='Foto speichern').click()
    assert Path(d.value.path()).read_bytes() == png
    archive.get_by_role('button', name='Vorschau schließen').click()
    with p.expect_download() as d:
        click('Alle Fotos als PNG herunterladen')
    assert d.value.suggested_filename == 'Kleinanzeigen-1.png'
    assert Path(d.value.path()).read_bytes() == png
    for size in [dict(width=390, height=844), dict(width=1366, height=850)]:
        p.set_viewport_size(size)
        fits()
        assert p.locator('form').evaluate('(form) => form.getBoundingClientRect().width <= innerWidth && form.getBoundingClientRect().height <= innerHeight')
        assert p.locator('.editor-scroll').evaluate('(fields) => fields.scrollWidth <= fields.clientWidth')
        assert p.locator('form header').bounding_box()['y'] >= 0
        footer = p.locator('form footer').bounding_box()
        assert footer['y'] + footer['height'] <= size['height']
        assert p.locator('form footer').get_by_role('button', name='Speichern').is_visible()
    blocked_ebay_url = 'https://www.ebay.de/itm/123456789987'
    fill('eBay-Anzeigenlink', blocked_ebay_url)
    with p.expect_response(lambda response: '/api/anzeigen-import' in response.url and response.status == 502):
        click('Speichern')
    p.locator('.editor-form').wait_for(state='detached')
    assert not p.get_by_text('Artikel gespeichert.', exact=False).count()
    product.click()
    assert p.get_by_label('eBay-Anzeigenlink').input_value() == blocked_ebay_url
    print('OK')
