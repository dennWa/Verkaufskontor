# Verkaufskontor

Persönliche Verkaufsverwaltung für Kleinanzeigen, Vinted und eBay. Deutsche Oberfläche mit automatischem, hellem und dunklem Design. Keine Verbindung zu Marktplatzkonten.

## Lokal starten

Node.js 24 mit npm installieren. Im entpackten Projektordner ausführen.

```sh
npm ci
npm run dev
```

Die im Terminal ausgegebene localhost-Adresse öffnen. Möglichst immer denselben Browser, dasselbe Profil und dieselbe Adresse einschließlich Port nutzen. Der lokale Modus verwendet IndexedDB ohne Anmeldung. Er ist für ein eigenes, geschütztes Gerät gedacht. Wer das Browserprofil nutzen kann, hat Zugriff auf die Daten. Beim Löschen von Websitedaten, im Privatmodus oder bei Speicherbereinigung können sie verloren gehen.

## Arbeitsablauf

1. **Neuer Artikel** vergibt eine Nummer. Lagerort, Einkaufspreis, Wunschpreis und Bilder eintragen. Das erste gespeicherte Foto ist das Vorschaubild. Anhänge lassen sich über das Pfeilsymbol herunterladen. Der PNG-Button lädt alle Artikelfotos als PNG herunter, bei mehreren Fotos gesammelt als ZIP-Datei. Einzelne Fotos werden ebenfalls als PNG exportiert. Pro Datei sind bis zu 15 MB als JPG, PNG, WebP oder für Belege auch PDF vorgesehen. HEIC vorher umwandeln.
2. Unter **Anzeigen & Plattformpreise** den öffentlichen Artikellink für Kleinanzeigen, Vinted oder eBay einfügen. Beim Einfügen in ein leeres Linkfeld wird die Plattform als aktiv markiert. Leeren des Linkfelds entfernt das Häkchen. Der Aktivstatus lässt sich auch manuell setzen. **Vorschau laden** zeigt die abrufbaren Angaben. Titel, Beschreibung, Kategorie, Preise, weitere Artikeldetails und verfügbare Fotos können einzeln übernommen werden. Beim Speichern des Artikels wird für jeden Anzeigenlink eine Kopie der Vorschau einschließlich der abrufbaren Fotos gesichert, auch ohne Übernahme in die Artikelfelder. **Gesicherte Vorschau öffnen** zeigt die gespeicherte Kopie und erlaubt die erneute Übernahme und den Download der Fotos. Die Preisentwicklung und der QR-Code befinden sich am Ende des Formulars. Der Browser merkt sich den Klappzustand beider Abschnitte.
3. Im geöffneten Artikel **Verkaufen** wählen und Plattform, Verkaufspreis, Kosten und Übergabe eintragen. Nach dem Speichern erscheint der Artikel unter **Verkaufte Artikel**. Andere aktive Anzeigen erscheinen als Aufgabe. Auf der jeweiligen Plattform deaktivieren und anschließend das Häkchen entfernen. Für aktive Kleinanzeigen das Datum unter **Aktiv seit / zuletzt verlängert** erstmals manuell eintragen. Ab 52 Tagen werden sie orange markiert. **Als verlängert markieren** setzt das Datum auf den heutigen Tag und startet die Frist erneut.
4. **Finanzen** zeigt Verkäufe nach Verkaufsdatum einschließlich noch unbezahlter Beträge. Umsatz umfasst Verkaufspreis und erhaltenes Porto. Ergebnis zieht Einkauf, Versand, Verpackung und Gebühren ab. Leere Beträge zählen als null. Die Übersicht dient der eigenen Kalkulation. Excel exportiert die gefilterte Artikelliste ohne Anhänge.
5. **Einstellungen** erstellt ein unverschlüsseltes ZIP mit Artikeln, Papierkorb und Anhängen. Privat aufbewahren. Nur eigene Backups einspielen. Der Import ersetzt den Datenbestand. Vorher sichern. Große Backups benötigen entsprechend freien Arbeitsspeicher. Entfernte Anhänge und abgebrochene Uploads können als ungenutzte Dateien im Speicher verbleiben.

## Optionaler Mehrgerätebetrieb

1. Ein separates Supabase-Projekt und einen bestätigten Auth-Benutzer mit Passwort anlegen. Öffentliche Registrierungen deaktivieren.
2. In einer privaten Kopie von setup.sql den Platzhalter DEINE-USER-UUID durch die UUID des Benutzers ersetzen und einmal im SQL-Editor ausführen. Die Tabellen- und Bucket-Regeln sind auf diesen Benutzer ausgelegt.
3. Für lokale Tests in .env.local oder beim Hosting als Build-Variablen setzen.

```ini
VITE_SUPABASE_URL=https://PROJEKT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=DEIN_PUBLISHABLE_KEY
```

Nur den öffentlichen Projektschlüssel verwenden. Niemals Service-Schlüssel, Passwörter, private SQL-Kopien oder Backups einchecken. Ohne beide Variablen startet der lokale Modus. Vor dem Umstieg ein Backup erstellen und nach der Anmeldung importieren.

4. Build mit npm run build erstellen und dist über HTTPS bereitstellen, etwa als Vite-Projekt auf Vercel. Die Seite muss beim ersten Aufruf die Anmeldung zeigen. Zugriff mit abgemeldeter Sitzung und zweitem, nicht berechtigtem Benutzer vor echten Daten prüfen. Auf dem iPhone über Safari zum Home-Bildschirm hinzufügen. Kein garantierter Offline-Start.
5. QR-Codes enthalten die aktuelle Adresse mit Artikel-ID. Für geräteübergreifende Nutzung eine stabile HTTPS-Adresse verwenden. Vor Änderungen nach einem Gerätewechsel neu laden. Bei konkurrierenden Änderungen verhindert die Versionsprüfung das Überschreiben des neueren Stands.

Der Anzeigenimport läuft über `/api/anzeigen-import`. Die Route ist in Vite für die lokale Entwicklung und Vorschau sowie als Node-Funktion für Vercel eingebunden. Für statisches Hosting von `dist` braucht die Route einen separaten Server. Der Hosting-Server muss die öffentlichen Marktplatzseiten und ihre Bildserver erreichen können.

## Tests

npm run build prüft die Typen und erstellt den Produktionsbuild. Für den lokalen Browser-Test Python mit Playwright und Chromium installieren. Bei laufendem lokalen Server ohne Cloud-Konfiguration in einem zweiten Terminal python smoke.py ausführen. APP_URL überschreibt http://localhost:5173 und CHROMIUM optional den Browserpfad. Der Test verwendet ein temporäres Browserprofil.

`node --test server/listing-import.test.mjs` prüft das Auslesen von Anzeigen mit HTML-Beispielen.
