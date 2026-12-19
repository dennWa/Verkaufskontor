from playwright.sync_api import sync_playwright
from pathlib import Path
from tempfile import TemporaryDirectory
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
    print('OK')
