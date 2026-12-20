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

1. **Neuer Artikel** vergibt eine Nummer. Lagerort, Einkaufspreis, Wunschpreis und Bilder eintragen. Das erste gespeicherte Foto ist das Vorschaubild. Anhänge lassen sich über das Pfeilsymbol herunterladen. Pro Datei sind bis zu 15 MB als JPG, PNG, WebP oder für Belege auch PDF vorgesehen. HEIC vorher umwandeln.
2. Unter **Anzeigen & Plattformpreise** den öffentlichen Artikellink für Kleinanzeigen, Vinted oder eBay einfügen. **Vorschau laden** zeigt die abrufbaren Angaben. Titel, Beschreibung, Kategorie, Preise, zusätzliche Artikeldetails und verfügbare Fotos können einzeln zur Übernahme gewählt werden. Bereits ausgefüllte Felder lassen sich gezielt zum Ersetzen auswählen. **Speichern** übernimmt die Auswahl in den Artikel. Status und Aktivstatus lassen sich wie bisher manuell pflegen. Die Historie zeigt Änderungen des Wunschpreises beim Speichern. Der Browser merkt sich den Klappzustand von **Anzeigen & Plattformpreise** und **Preisverlauf & QR-Code**.
3. **Verkauft** wählen und tatsächliche Preise, Kosten, Plattform und Übergabe eintragen. Andere aktive Anzeigen erscheinen als Aufgabe. Auf der Plattform selbst deaktivieren und anschließend das Häkchen entfernen. Fällige Erinnerungen erscheinen beim Öffnen der App, ohne Push-Nachrichten.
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
