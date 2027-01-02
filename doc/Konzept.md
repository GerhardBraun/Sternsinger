# Sternsinger-App – technisches Konzept

Stand: 26.12.2026 · Grundlage: [Projektplan.md](../Projektplan.md) und die Struktur von `025_Sternsinger/Sternsinger.xlsx`

## 1. Was die Excel-Datei schon leistet

| Blatt | Inhalt | Verwendung in der App |
|---|---|---|
| **Besuche** | Familienbestand (Name, Vorname, PLZ, Straße, HNr, Telefon, Bemerkungen, Notizen); je Jahr (2007–2023 + „akt“) ein **Besuchscode** | Stammdaten + Besuchshistorie (einmaliger Import) |
| **Straßenverzeichnis (2)** | Straße → Stadtteil-Abkürzung, **Bezirk** (Nr.), Planquadrat | Nachbarschaft wird beim Erfassen der Adresse automatisch ermittelt |
| **Zeittafel** | je Tag eine Spalte mit Slots 20…99 → Namen | entspricht der Planungsansicht (Spalten je Tag) |
| **Ergebnisse** | Sammelergebnis je Tag und Jahr seit 2007, Weiteres, Bank&Barkasse, Kollekten Sa/So/6.1., Anzahl Besuche, Pausen | Vorjahresvergleich (einmaliger Import) |
| **Bank&Barkasse** | Kontoauszug-Export der Sparkasse (CSV-Spalten: Buchungstag, Verwendungszweck, Begünstigter/Zahlungspflichtiger, IBAN, Betrag …) | Vorlage für den Import der Überweisungen |
| **Sternsinger, 2007–2019** | Kinder mit Geburtstag, Telefon und Verfügbarkeit je Tag | im Projektplan nicht vorgesehen → siehe offene Frage F5 |

**Besuchscode** (aus der Formel in Spalte R): `TSM` = Tag `T`.1., Uhrzeit `1S:M0`.
Beispiel `124` → 1.1. 12:40, `614` → 6.1. 11:40. Ein Slot entspricht 10 Minuten; der Tag läuft von 10:00 bis 19:50.
Daneben gibt es Sondercodes wie `999`, `990`, `910` und `100` (Kopfzeile) → Bedeutung siehe F3.

## 2. Architektur

- **PWA nach dem Muster Fahrtenbuch/Heizungsanlage**: Vite + React + TypeScript, `idb-keyval` (IndexedDB), `vite-plugin-pwa`, Deploy über GitHub Pages, eigenes Git-Repo.
- **Datenschutz**: Das Repository enthält **nur den Programmcode**, keinerlei Personendaten. Diese liegen ausschließlich im Browser-Speicher der Geräte und in den Übertragungsdateien.
  Der Import aus Excel läuft im Browser: Die xlsx-Datei wird ausgewählt, im Browser gelesen und nicht hochgeladen.
- **Übertragungsdatei verschlüsselt** (AES-GCM über Web Crypto, Passwort): Die Datei landet in OneDrive, in einem Messenger oder im Download-Ordner – unverschlüsselt wären dort Namen, Adressen, Telefonnummern und Spenden lesbar.
- Ansichten passen sich der Bildschirmbreite an: Laptop → Tage als Spalten nebeneinander, Smartphone → Tage untereinander.

## 3. Datenmodell (Entwurf)

```ts
Haushalt {                 // dauerhaft, jahresübergreifend
  id; name; vorname;       // „Dörte u. Matthias“ bleibt Freitext
  strasse; hnr; plz; stadtteil;
  bezirk;                  // aus Straßenverzeichnis, manuell überschreibbar
  telefon; whatsapp: boolean;
  gestrichen?: { grund; seit };   // Wegzug, Tod → auch künftige Jahre
  pausenstation: boolean; tagesabschluss: boolean;
  bemerkung;               // dauerhaft (z. B. „Eingang unten!“)
  historie: { [jahr]: Besuchscode } // importiert
}

Jahrgang {                 // je Aktion, z. B. 2027
  jahr; tage: Tag[];       // Tage der Aktion mit Startzeit
  kollekten: { sa; so; epiphanie };
}

Teilnahme {                // Haushalt × Jahrgang
  haushaltId; jahr;
  status: 'offen' | 'nicht_erreicht' | 'zugesagt' | 'abgesagt';
  ausschluss: Zeitraum[]; wunsch: Zeitraum[];   // Tag ± von–bis
  geplant?: Zeitpunkt;     // berechnet aus der Position in der Tagesliste
  mitgeteilt?: { zeit; toleranzMin };           // „1.1. 16:30 ± 30“
  tatsaechlich?: Zeitpunkt;                     // im Begleitmodus gesetzt
  notiz;
}

Tagesliste: Eintrag[]      // Reihenfolge = Plan
Eintrag = Besuch(haushaltId) | Puffer(+n / −n Slots) | Pause(n Slots, Ort?)
        | Gruppe(bezirk/Name, Einträge[])      // als Block verschiebbar

Spende { haushaltId?; datum; betrag; art: 'bar' | 'ueberweisung';
         quittung: 'nicht_erbeten' | 'offen' | 'ausgestellt'; bankRef? }
Zaehlung { tag; muenzenBetrag: {0.01…2: €}; scheineAnzahl: {5…500: n} }
```

**Zeitberechnung**: Startzeit des Tages + Summe der Slots aller vorangehenden Einträge × 10 min.
Besuch = 1 Slot, Puffer = ±n, Pause = 3–4. Ein negativer Puffer kann direkt in einer Gruppe stehen („5 Besuche in 3 Slots“).
Nach jeder Verschiebung wird die ganze Tagesliste neu berechnet. Die App warnt bei Konflikten (geplante Zeit liegt in einer Ausschlusszeit, Wunschzeit wird verfehlt, Abweichung von der mitgeteilten Zeit über die Toleranz hinaus).

## 4. Ansichten

1. **Verzeichnis** – Suchen und Filtern (Bezirk, Status), neue Familie erfassen; der Bezirk wird beim Eingeben der Straße vorgeschlagen.
2. **Abfrage** (Weihnachten bis Neujahr) – Liste nach Bezirken geordnet, Schnellerfassung von Status, Ausschluss- und Wunschzeiten. Knöpfe für Anruf (`tel:`) und WhatsApp (`wa.me`), wenn möglich mit vorformuliertem Text.
3. **Planung** (Laptop) – eine Spalte je Tag mit kompakten Zeilen „12:40 Muster, Anna · Beispielweg 3 · Bez. 11“. Ein Klick klappt Telefon und Notizen auf. Zeilen und Gruppen lassen sich per Drag & Drop verschieben. Eine Spalte „noch nicht eingeplant“ zeigt die übrigen Familien. Die Wunschzeit aus der Vorjahreshistorie dient als Startvorschlag.
4. **Begleitung** (Smartphone) – der aktuelle Tag einspaltig, der nächste Besuch hervorgehoben. Ein Tippen auf „besucht“ setzt die tatsächliche Zeit, dazu ein Betrag bei einer Quittungsbitte und Schnellnotizen. Die Verspätung gegenüber dem Plan wird angezeigt, ebenso Anruf- und WhatsApp-Knöpfe („wir kommen ca. 15 Min. später“).
5. **Auswertung** – Zählhilfe (Münzen als Betrag, Scheine als Anzahl) je Tag, Kollekten (Sa/So → Bistumskasse, 6.1. → Hilfswerk), Gesamtergebnis, Vergleich mit den Vorjahren.
6. **Spendenquittungen** – sortiert nach Eingangsdatum, Beträge unter 50 € am Ende jedes Tages; Export als CSV bzw. xlsx.
7. **Bankimport** – CSV der Sparkasse einlesen. Die Zuordnung zu Haushalten wird über Name und IBAN vorgeschlagen. Die IBAN wird gemerkt, damit der Vorschlag im Folgejahr automatisch kommt.

## 5. Synchronisierung Laptop ↔ Smartphone

Es wird nie gleichzeitig gearbeitet, daher reicht ein Dateiaustausch:

- **Laptop → Handy** („Tourpaket“): der komplette Datenstand als verschlüsselte Datei → am Handy „Importieren“.
- **Handy → Laptop** („Rückmeldung“): ebenfalls der komplette Stand. Beim Einlesen gilt je Datensatz der jüngere Änderungszeitstempel, und eine Übersicht zeigt, was sich geändert hat (Ist-Zeiten, Status, Neuanmeldungen, Beträge).
- Transportweg: OneDrive-Ordner (an beiden Geräten vorhanden) oder Teilen/Anhängen. Kein Server, kein Konto.

## 6. Etappen

Bis zum Beginn der Aktion am 1.1. sind es noch 5 Tage. Deshalb diese Reihenfolge:

| Etappe | Inhalt | Ziel |
|---|---|---|
| **E1** | Grundgerüst, Excel-Import (Besuche, Straßenverzeichnis), Verzeichnis, Abfrage-Erfassung | 27./28.12. |
| **E2** | Tagesplanung mit Drag & Drop, Gruppen, Zeitberechnung, mitgeteilte Zeit | 29./30.12. |
| **E3** | Begleitmodus Smartphone, verschlüsselter Dateiaustausch | 31.12. |
| **E4** | Zählhilfe, Kollekten, Tagesergebnisse, Quittungsliste | während der Aktion (bis 6.1.) |
| **E5** | Bankimport, Vorjahresvergleich (Import Ergebnisse), Kartenansicht | danach |

Die Excel-Datei bleibt in diesem Jahr parallel die Rückfallebene.

## 7. Entscheidungen (26.12.2026)

- **Tage**: 1.–3.1. fest, 4./5.1. nach Bedarf (in „Daten“ zuschaltbar). Neustart nach zwei Jahren Pause (2025, 2026) – weniger Besuche als früher zu erwarten.
- **Eine Gruppe**: je Tag genau eine Tour. Die „…2“-Spalten der Kinderlisten waren Schichten der Kinder.
- **Codes**: `999` gestrichen, `990` abgesagt (dieses Jahr), `910` nicht erreicht, volle Hunderter = Kopfzeilen je Tag. Ungeklärt: `900` (vermutlich Kopfzeile des Abschnitts „nicht erreicht“), `810` (5×) – werden als „Code …“ angezeigt.
- **Spalte „akt“** = 2024 (letzte Aktion vor der Pause); beim Import einstellbar.
- **Bezirke**: Einteilung des Straßenverzeichnisses für alle Stadtteile übernehmen.
- **Kinder**: dieses Jahr nicht (feste Gruppe).
- **Geräte**: Planung am Laptop, Begleitung auf dem **iPad** der Begleitfahrerin (Safari, „Zum Home-Bildschirm“), Android-Handy als Reserve.

## 8. Stand

- **E1 umgesetzt** (26.12.): Gerüst, Excel-Import (Besuche + Straßenverzeichnis, Abgleich bei erneutem Import), Verzeichnis mit Suche/Filtern/Bezirksgruppen, Karte je Familie (Status, Ausschluss-/Wunschzeiten je Tag mit Uhrzeit, Kontakt, Merkmale, Historie), verschlüsselte Übertragungsdatei mit Abgleich (jüngere Änderung gewinnt), Aktionstage mit Startzeit.
- Telefonnummern ohne führende 0 erhalten für Anruf/WhatsApp die Ortsvorwahl (Einstellung, Standard 05662).
- **E2 umgesetzt** (26.12.): Registerkarte „Planung“ – Spalte „Nicht eingeplant“ (nach Bezirken, Bezirkskopf als Ganzes ziehbar) und je Tag eine Spalte mit kompakten Zeilen (Zeit, Name, Adresse, Symbole). Drag & Drop für Zeilen und Gruppen (Griff ⠿), obere/untere Zeilenhälfte = davor/danach, einzelne Einträge übernehmen die Gruppe des Ziels, Gruppen werden nie geschachtelt. Puffer ±10 min (negativ = schneller), Pausen ab 30 min mit Ort (Vorschläge: Pausenstationen). Zeitberechnung nach jeder Änderung; Tagesbeginn im Spaltenkopf. Hinweise ⚠ bei Ausschlusszeit, verfehltem Wunsch, Abweichung von mitgeteilter Zeit, abgesagt/gestrichen, doppelt eingeplant. „Mitteilen“ je Besuch (± 30/60/90) oder je Gruppe (Mitte des Zeitfensters, Toleranz = halbe Spanne, mind. 30); WhatsApp-Link mit vorformuliertem Text. „Vorschlag aus Jahr …“ übernimmt Tage, Reihenfolge, Lücken (Puffer/Pause) und Anfangszeiten eines Vorjahres, Gruppen je Bezirksfolge ab 2 Familien. Geplante Zeit auch im Verzeichnis.
- Drag & Drop ist für Maus (Laptop) gebaut; auf dem iPad stehen in der aufgeklappten Zeile ↑/↓, „→ Tag …“ und „aus Plan“ zur Verfügung.
- **Erweiterung 30.12.** (Projektplan, Abschnitt „Anforderung und Wünsche“): Verzeichnis zusätzlich als sortierbare Tabelle (u. a. nach Vorname für den Abgleich mit dem WhatsApp-Broadcast; Status und WhatsApp direkt änderbar). Kommunikationsprotokoll mit Zeitstempel je Familie und allgemein (Registerkarte „Protokoll“); Status-, Zeiten- und Mitteilungsänderungen werden automatisch eingetragen (Zeiten/Status innerhalb von 5 min zusammengefasst, jede Mitteilung einzeln). Mitgeteilte Zeit in Viertelstunden: Eingabe [3][2][1][Uhrzeit][1][2][3], 14:10/14:20 zählen wie 14:15; gespeichert z. B. „14:40 ± 2“ = 14:15–15:15, mit Zeitpunkt der Mitteilung. Feld für die protokollierte Besuchszeit angelegt (Erfassung folgt im Begleitmodus).
- **Regelbasierte Planung 30.12.** (Projektplan, „Skizze des Planungssystems“): `bezirksplan.ts` berechnet aus den Regeln die Abschnitte BEZ.TAG.NUM (im Projektplan „Arbeitskopien“). Bezirk: Jahr → fest → Straßenverzeichnis; TAG.NUM = fest („⊕ hier einordnen“) oder kleinster erlaubter Wert (Besuchstage des Bezirks, Ganztags-Ausschluss, Wunschtage, Sperren durch „⊖ hier herausnehmen“). Ankerzeiten mit Lücken-/Überlappungsmarken, Zeitrahmen, terminierte Abschnitte nach Beginn, übrige nach Bezirksnummer angehängt (Zeiten bis 99:50). Kürzel-Eingabe 42/96/352 für Anker- und Mitteilungszeit. Registerkarten: „Planung“ einspaltig, „Übersicht“ mehrspaltig aus demselben Ergebnis; die frühere Handplanung (Ziehen) bleibt über die Übersicht erreichbar, ist aber nicht mehr Grundlage der geplanten Zeiten. Haushalt: Mobil, E-Mail, Bezirk fest; Teilnahme: Bezirk (Jahr), fest, gesperrt, anker, puffer. Noch offen: isNeighbour-Matrix (Datenfeld angelegt), Standardreihenfolge im Verzeichnis änderbar.
- **Regeländerung 30.12. (Benutzer):** Bis auf Weiteres nur Abschnitte BEZ.TAG.0 (Teilabschnitte am selben Tag erst, wenn das Regelwerk dafür geklärt ist). „⊖ hier herausnehmen“ sperrt den Tag; der Besuch kommt in den bestehenden Abschnitt desselben Bezirks mit der kleinsten erlaubten Tageszahl, gibt es keinen, in einen neuen mit der kleinsten erlaubten Tageszahl (zweiter Durchgang nach allen übrigen Zuordnungen). Ankerzeit mit anderem Tag (z. B. 435 in 11.2.0) ordnet den Besuch BEZ.4.0 zu (bestehend oder neu); hat der bisherige Abschnitt sonst keine Ankerzeit, ziehen alle seine Besuche mit (außer bei Ausschluss des neuen Tages).
- **Rückfrage 30.12.:** Würde eine Ankerzeit mit anderem Tag den ganzen Abschnitt mitnehmen, fragt die App zuerst: „Ganzen Abschnitt verlegen (n Besuche)“, „Nur diesen Besuch“ oder „Abbrechen“ (Abbrechen lässt alles unverändert).
- **Teilabschnitte 30.12. (Benutzer):** Die Rückfrage kommt auch bei einer Ankerzeit am selben Tag, wenn der Abschnitt sonst keine Ankerzeit hat (und der Besuch bisher keine hatte): „Ganzer Abschnitt“ = der Abschnitt richtet sich nach dieser Ankerzeit; „Nur dieser Besuch“ = neuer Teilabschnitt BEZ.TAG.n (nächste freie Nummer, gespeichert als `fest {tag, num, teil: true}`). Nur so angelegte Teilabschnitte gelten; ältere `fest` mit NUM > 0 ohne `teil` bleiben .0. „⊖“ in einem Teilabschnitt führt in den Hauptabschnitt .0 zurück (Ankerzeit bleibt), „⊕“ dort ordnet fest in den Teilabschnitt ein.
- **Prinzip „möglichst wenige Abschnitte je Bezirk“ 30.12. (Benutzer):** Familien ohne feste Zuordnung und ohne Sperre werden je Bezirk so verteilt, dass zu den schon feststehenden Tagen (feste Zuordnungen) möglichst wenige weitere Tage hinzukommen; jede Familie kommt dann auf den frühesten gewählten Tag, den sie erlaubt. Beispiel: schließt eine Familie in Bezirk 82 den 1. und 4.1. aus, kommen auch die Familien ohne Wunsch- und Ausschlusszeiten nach 82.2.0. „⊖ hier herausnehmen“ wirkt unverändert nur auf den einen Besuch (zweiter Durchgang).
- **Ankerzeiten halten ihren Tag fest 30.12. (Benutzer, „sehr wichtig“):** Jede Ankerzeit ordnet ihren Besuch fest dem Abschnitt zu, in dem sie eingetragen wird (`fest`, bei Teilabschnitten mit `teil`). Ältere Ankerzeiten ohne feste Zuordnung – auch aus eingelesenen Dateien älterer Stände – werden beim Laden automatisch in ihrem jetzigen Abschnitt festgehalten (App.tsx). Ändern sich später die Wunsch- und Ausschlusszeiten, bleibt der Besuch mit ⚠ stehen. Löschen der Ankerzeit löst die feste Zuordnung nicht (📌 löst sie).
- **Abschnittsfeld 30.12. (Benutzer):** Neben der Ankerzeit ein Eingabe- und Anzeigefeld „TAG.NUM“ (1.1 = Teilabschnitt 1 am 1.1., 2 = 2.0; auch „1,1“). Eingabe ordnet den Besuch fest dort ein (`fest`, bei NUM > 0 mit `teil`); so werden Teilabschnitte manuell zusammengestellt. „⊖“ in einem Teilabschnitt ordnet fest in den Standardabschnitt desselben Tages zurück. Besuche ohne feste Zuordnung folgen weiter „möglichst wenige Abschnitte“ und können dadurch mitwandern.
- **Freie Besuche bleiben 30.12. (Benutzer):** Bei „möglichst wenige Abschnitte“ zählen nur die Wunsch- und Ausschlusszeiten der freien Besuche selbst; von Hand festgelegte Besuche (Abschnittsfeld, ⊕, Ankerzeit) ziehen freie Besuche nicht mehr in ihren Abschnitt. Bezirk-82-Beispiel gilt weiter (dort entsteht 82.2.0 durch Ausschlusszeiten).
- **Telefonnummern 30.12.:** Anzeige mit abgesetzter Vorwahl („05662 1234“, „0171 2345678“, „+49 171 2345678“; Vorwahlliste der Umgebung, Handy 4-stellig, sonst 5-stellig; vorhandene Trennung im Original wird übernommen). Mehrere Nummern in einem Feld („… od. …“, „… o. …“, „1234/0171…“, Komma) werden getrennt, jede mit eigenem tel:-Link; WhatsApp nimmt Mobil, sonst eine Handynummer aus dem Telefonfeld.
- **Sortierleiste und Abschnittsauswahl 30.12. (Benutzer):** Links in der Planung je Tag die Reihenfolge der Abschnitte (↑/↓ oder ziehen, Klick springt zum Abschnitt, „Standard“ setzt zurück); gespeichert in `BezirksPlan.abschnittFolge[Tag]`. Standard: Teilabschnitte nach Bezirk und Nummer, dann die .0 nach Bezirk. Neue Abschnitte bleiben an ihrem Standardplatz. Zeiten: Abschnitte ohne Ankerzeit schließen in dieser Folge an den vorigen an (erster ab Tagesbeginn); Abschnitte mit Ankerzeit behalten ihre Zeiten, Lücke/Überlappung zum vorigen wird markiert. Das Abschnittsfeld ist eine Auswahlliste der bestehenden Abschnitte des Bezirks mit „neu …“ (Abfrage TAG.NUM, Vorschlag nächste freie Nummer am selben Tag). ⚠ und 📌 behalten ihren Platz, auch wenn sie nicht angezeigt werden.
- **Absage in der Planung 30.12. (Benutzer):** Im Aufklappfeld „Wunsch- und Ausschlusszeiten“ der Planung ein Knopf „abgesagt“ (setzt den Status, Eintrag ins Protokoll). Abgesagte Familien stehen am Ende der Planung in einer aufklappbaren Liste „Abgesagt (n)“; ↺ nimmt die Absage zurück (Status „offen“).
- **Abschnitt verlegen 30.12. (Benutzer):** Auswahlfeld TAG.NUM auch im Abschnittskopf: verlegt alle Besuche des Abschnitts fest in einen bestehenden Abschnitt des Bezirks oder „neu …“ (z. B. ganzen Teilabschnitt auf einen anderen Tag). Besuche, die den Zieltag ausgeschlossen haben, bleiben (Hinweis mit Namen). Reihenfolge der Besuche wird übernommen bzw. angehängt; ein neuer Abschnitt am selben Tag übernimmt den Platz in der Sortierleiste. `ordnen` entfernt doppelte Einträge der gespeicherten Reihenfolge.
- **E3 Begleitmodus 31.12.:** Registerkarte „Tour“ (zuletzt gewählte Registerkarte wird gemerkt, auf dem iPad öffnet die App also wieder mit „Tour“). Tagesauswahl (heute vorgewählt), Stand „besucht · niemand da · offen · Verzug“, nächste Station groß (Name, Adresse mit Kartenlink, Plan- und voraussichtliche Zeit, mitgeteiltes Fenster, Merkmale, Notiz/Bemerkung), große Knöpfe „✓ besucht“ / „✕ niemand da“ (jetzige Uhrzeit, korrigierbar, zurücknehmbar), Anruf je Nummer, WhatsApp mit Text „gegen HH:MM“, Quittungsbitte mit Betrag, Notiz/Protokoll. Liste aller Stationen nach Abschnitten mit voraussichtlicher Zeit; ⚠ ✉ = voraussichtlich außerhalb der Mitteilung. Verzug = letzte tatsächliche Besuchszeit − Plan, heute mindestens die Überfälligkeit der nächsten Station. Daten: `besucht.art` ('besucht' | 'nicht_da'), `spende {betrag, quittung}`, `tourGeaendert`; Protokollarten „Besuch“ und „Spende“. Abgleich: Tourdaten kommen vom Gerät mit der jüngeren Toureingabe, auch wenn der übrige Datensatz am anderen Gerät jünger ist.
- **Tour-Erweiterung 31.12. (Benutzer):** Quittung/Betrag aus der Tour entfernt (erst bei Zählung/Auswertung). Liste mit Spalten Plan · voraussichtlich · Name · Anschrift · Telefon · mitgeteilt · Status (⚠ früh / ⚠ spät). Geöffnete Karte: neue Mitteilung mit [3][2][1] Zeit [1][2][3] (vorbelegt mit der voraussichtlichen Zeit beim Öffnen) und Umstellen: ⏫ als Nächstes (gleicher Bezirk: vor die nächste Station, ggf. fest in deren Abschnitt; anderer Bezirk: ganzer Abschnitt hinter den laufenden in der Sortierleiste), ↑/↓ im Abschnitt, ⏬ ans Ende des Abschnitts. Umstellungen auf dem iPad ändern den Bezirksplan; beim Abgleich gilt für ihn weiterhin „jüngerer Stand gewinnt“.
- **Anzeige 31.12. (Benutzer):** Tour-Liste: geplante Zeit fett, voraussichtliche grau, „⚠ früh/spät“ direkt hinter der voraussichtlichen Zeit. Oben stehen bleibend (sticky unter der App-Kopfzeile, Höhe als CSS-Variable `--kopf-h`/`--werkzeug-h` aus `hoehe.ts`): in der Tour Tagesleiste, nächste Station und Spaltenüberschriften; in der Planung die Suchleiste (Sortierleiste darunter); im Verzeichnis Suchleiste und Summenzeile.
- **Tour kompakter, Simulation 31.12. (Benutzer):** Name und Adresse in einer Zeile (nächste Station und Listenkarte); „besucht“ im 5-Minuten-Raster (auch bei Korrektur); Wunsch- und Ausschlusszeiten (ZeitenEditor) im Aufklappfeld der Listenkarte. **Simulationsmodus:** „▶ Simulation“ in der Tour-Kopfzeile sichert den gesamten Datenstand (IndexedDB-Schlüssel `simulation`, übersteht Neuladen); simulierte Uhrzeit mit Kürzel (dreistellig wechselt auch den Tag), −5/+5, ⟲ Tagesbeginn; der gewählte Tag gilt als „heute“. Alles wird wie auf der echten Tour erfasst und protokolliert. Während der Simulation violettes Banner in der App-Kopfzeile; Übertragung, Excel-Import und Löschen sind gesperrt. „beenden“ spielt den gesicherten Stand vollständig zurück.
- **Bezirksfilter 31.12. (Benutzer):** Auswahl „alle Bezirke | Bezirk n · Ort (Mitglieder)“ in der Suchleiste der Planung; zeigt nur die Abschnitte dieses Bezirks über alle Tage (auch „Nicht einplanbar“ und „Abgesagt“ gefiltert), daneben die Abschnitte mit Besuchszahl; in der Sortierleiste sind die Abschnitte des Bezirks hervorgehoben, die übrigen gedimmt (Reihenfolge bleibt vollständig bedienbar).

- **31.12.2026 – Mitteilung setzt Status:** Wird eine Besuchszeit mitgeteilt („✉ mitgeteilt“ in Familienkarte, Planung oder Tour), wird der Status zugleich auf „zugesagt“ gesetzt (mit Protokolleintrag). Das Löschen einer Mitteilung ändert den Status nicht.

- **31.12.2026 – Verzeichnis nach wirksamem Bezirk:** Die Gruppierung im Verzeichnis (und die Bezirksspalte der Tabelle) folgt jetzt dem wirksamen Bezirk („Bezirk nur 2027“ > „Bezirk fest“ > Straßenverzeichnis), auch für abgesagte und gestrichene Familien. Die Gruppenüberschrift nennt den Stadtteil des Bezirks laut Straßenverzeichnis, sodass von Hand zugeordnete Familien unter derselben Überschrift stehen.

- **31.12.2026 – E4 Auswertung (Zählhilfe, Spenden):** Neue Registerkarte „Auswertung“ mit vier Ansichten.
  - *Zählhilfe:* beliebig viele Zählungen (Art: Sammlung je Aktionstag, Kollekte 6.1., Kollekte Sa/So, Sonstiges; optionale Bezeichnung und Notiz). Münzen 2 € … 1 ct als Betrag (Stückzahl wird angezeigt, ⚠ wenn der Betrag nicht zur Stückelung passt), Scheine 500 … 5 € als Anzahl, dazu „ohne Stückelung“ (z. B. Scheck). Gespeichert unter `zaehlungen-JAHR` (`Zaehlung`), im Datenstand als `zaehlungen`; Abgleich je Zählung (jüngere gewinnt), gelöschte Zählungen werden nur markiert.
  - *Spenden:* `Teilnahme.spende` erweitert um `art` ('bar' | 'ueberweisung'), `datum` (Eingang; bei bar Standard = Besuchstag) und `ausgestellt` (Zeitstempel). Quittungsstand: nicht erbeten / noch nicht / ausgestellt. Erfassung über die Suche in „Spenden“ oder in der Familienkarte („Spende JAHR“). Änderungen setzen `tourGeaendert` (Abgleich wie Tourdaten) und werden protokolliert.
  - *Quittungsliste:* nach Eingangsdatum, je Tag zuerst Beträge ab 50 €, danach „unter 50 € – abwägen“; Ausgestellt per Knopf; Export als CSV (Semikolon, UTF-8 mit BOM, für Excel).
  - *Ergebnis:* je Tag Besuche, niemand da, gezählter Betrag, Ø je Besuch; Sammelergebnis → Hilfswerk = Sammlung + Sonstiges + Kollekte 6.1. + persönlich zugeordnete Überweisungen; Kollekte Sa/So → Bistumskasse getrennt. Barspenden mit Quittung sind in der Zählung enthalten und werden nicht doppelt gerechnet.
  - Offen: Bankimport (Kontoauszug), Vorjahresvergleich (Import der Ergebnisse 2007 ff.).

- **31.12.2026 – Bankimport (Auswertung → „Bank“):** Kontoauszug als Sparkassen-CSV (CSV-CAMT oder CSV-MT940; Windows-1252 oder UTF-8, Trennzeichen automatisch) oder als Excel-Blatt mit denselben Spalten (bevorzugt „Bank&Barkasse“). Spalten werden über die Überschriften erkannt (Buchungstag, Verwendungszweck, Beguenstigter/Zahlungspflichtiger bzw. Name Zahlungsbeteiligter, Betrag, Info).
  - Vorschau der Gutschriften im Zeitraum (Standard 1.12. des Vorjahres bis 31.3.); vorausgewählt sind neue Gutschriften mit „Sternsinger“, „Dreikönig“, „C+M+B“, „Kindermission“ oder „Spende“. Belastungen werden übergangen.
  - `Buchung` (Schlüssel `buchungen-JAHR`, im Datenstand `buchungen`): id aus Buchungstag, Betrag, Zahler, Zweck (+ laufende Nummer bei gleichen Buchungen in einer Datei) – erneuter Import erkennt übernommene Gutschriften. **Keine IBAN gespeichert.** Abgleich je Buchung (jüngere gewinnt).
  - Zuordnung zu Familien: Wortvergleich (ohne Akzente, ae/oe/ue = ä/ö/ü) über Zahler und Verwendungszweck; Pflicht ist ein Treffer im Nachnamen, dazu Vorname (+5), Straße (+4), Hausnummer (+2). Automatisch nur bei mindestens Name + Vorname bzw. Name + Straße + Nr. und klarem Abstand zum nächsten Kandidaten; solche Zuordnungen sind golden markiert (✓ bestätigt). Sonst Vorschlagsknöpfe bzw. Suchfeld „Familie zuordnen …“. Zuordnungen werden im Familienprotokoll vermerkt. Mit den Daten 2021–2026 aus „Bank&Barkasse“ und dem Familienbestand: 89 von 160 automatisch, 29 mit Vorschlägen, 42 ohne Treffer.
  - Quittung je Buchung (Standard „erbeten“, wenn der Verwendungszweck Quittung/Bescheinigung nennt); Buchungen erscheinen in der Quittungsliste (ohne Familie mit Hinweis „Anschrift fehlt“). „✕“ schließt eine Gutschrift aus (gehört nicht zur Aktion).
  - Ergebnis: Überweisungen = alle übernommenen, nicht ausgeschlossenen Gutschriften + von Hand erfasste Überweisungen von Familien ohne zugeordnete Gutschrift (keine Doppelzählung). Export der Buchungen mit Zuordnung als CSV.

- **01.01.2027 – Vorjahresvergleich (Auswertung → „Vorjahre“):** Einmaliger Import des Excel-Blatts „Ergebnisse“ (Sternsinger.xlsx). Erkannt werden die Zeile mit den Jahreszahlen, die Tageszeilen (Beschriftung = Datum im Januar → Tag 1–6) für Sammlung und – nach „Anzahl Besuche“ – für die Besuche, sowie „Weiteres“, „Bank&Barkasse“, „Kollekte Sa“, „Kollekte So“, „Kollekte 6.1.“. Summen-, Differenz- und Pausenzeilen werden nicht übernommen (Pausen enthalten Namen), sondern neu berechnet. Gespeichert jahresunabhängig unter `vorjahre` (`Vorjahr`), im Datenstand `vorjahre`, Abgleich je Jahr.
  - Tabelle Jahre × Kennzahlen (letzte 5/10/alle Jahre): Sammlung je Tag, Weiteres, Sammlung gesamt, Überweisungen, Kollekte 6.1., an das Hilfswerk, Kollekte Sa/So, Gesamt (wie Excel, inkl. Sa/So), Besuche je Tag und gesamt, Ø je Besuch (Sammlung der Tage / Besuche), Differenz zum Vorjahr. Das laufende Jahr kommt aus der App (Zählungen, Bankimport, Kollekten, Tour) und ist golden markiert.
  - Prüfung mit dem Blatt: Sammlung und Gesamt stimmen für alle 20 Jahre (2007–2026) mit den Summenzeilen überein. Die Besuchssumme der Tageszeilen weicht 2007 und 2014–2020 von der Excel-Summenzeile (Zeile 22) ab – offen, welche Zählung gilt.

- **01.01.2027 – Besuchszahlen der Vorjahre (Benutzer):** Es gilt die Excel-Summenzeile (ohne Beschriftung, direkt nach „Diff Maximum“; dort von Hand korrigiert), gespeichert als `Vorjahr.besucheGesamt`; die Tageszeilen bleiben für die Anzeige je Tag. Nach dem Einlesen stimmen Sammlung, Gesamt und Besuche für alle 20 Jahre mit dem Blatt überein. Bereits eingelesene Vorjahre müssen dafür einmal neu eingelesen werden.

- **01.01.2027 – Planung: Aufklappfeld vollständiger (Benutzer):** Statusknöpfe (noch nicht angefragt … abgesagt) direkt im Aufklappfeld; der Knopf „abgesagt“ in den Wunsch- und Ausschlusszeiten entfällt. Die Besuche der Vorjahre (Historie) stehen jetzt im Bereich Wunsch- und Ausschlusszeiten (Verzeichnis, Planung, Tour) statt am Ende der Familienkarte. Neues Aufklappfeld „Spende“ nach Kontaktdaten (Überschrift mit Betrag/Quittungsstand). Telefonknöpfe werden in der Planung nicht wiederholt (stehen in der Hauptzeile). Verzeichnis: ohne Festnetznummer zeigt der Telefonknopf die Mobilnummer; WhatsApp-Knopf auch dann.

- **01.01.2027 – Verzögerte Neuberechnung in der Planung (Benutzer):** Wird im geöffneten Eintrag der eingeplante Tag ausgeschlossen oder „abgesagt“ gewählt (allgemein: Status/Zeiten ändern den Abschnitt des geöffneten Besuchs), bleibt die bisherige Planung stehen („eingefroren“), der Eintrag bleibt offen und bearbeitbar; Hinweis mit Knopf „geplante Zeit neu berechnen“. Beim Schließen bzw. Öffnen einer anderen Zeile ohne Knopfdruck fragt die App „Geplante Zeit neu berechnen?“ (OK = neu berechnen und wechseln, Abbrechen = Eintrag bleibt offen). Wird die Änderung zurückgenommen, entfällt der Hinweis. Einheitlich „Kommunikationsprotokoll“ (auch Planung und Tour). Familienkarte: ein Knopf je Nummer (☎ Telefon, 📱 Mobil).

- **01.01.2027 – Tour-Karte wie Planung (Benutzer):** Aufklappfeld eines Besuchs in der Tour mit denselben vier Aufklappfeldern der 2. Ebene wie in der Planung: Kommunikationsprotokoll (mit Anzahl), Wunsch- und Ausschlusszeiten (mit Vorjahren), Kontaktdaten (eigene Straßenliste), Spende (Überschrift mit Kurzfassung, `spendeKurz`).

- **01.01.2027 – Spaltenbreiten Name/Anschrift (Benutzer):** In Planung und Tour höchstens 10,8 em (Name mit ca. 23 Zeichen) bzw. 11,9 em (Straße mit Hausnummer, ca. 23 Zeichen); längere Namen werden am Ende abgeschnitten. Anschriften werden in der Mitte gekürzt, die letzten 7 Zeichen bleiben sichtbar („Musterstr…aße 12b“; Komponente `MitteKuerzen`, voller Text als Tooltip). Übriger Platz geht in der Planung an Kontakt/WAZ, in der Tour an die Telefonspalte.

- **01.01.2027 – Tooltips und WhatsApp-Spalte (Benutzer):** Voller Name als Tooltip in Planung und Tour. Planung: WhatsApp (💬, Link öffnet den Chat) in eigener schmaler Spalte vor den Telefonnummern (`Kontakt waSpalte`); auf schmalen Bildschirmen unter der Uhrzeit.

- **01.01.2027 – Mehrere Besuche unter einer Adresse (Benutzer):** `Haushalt.besucheFest` (alle Jahre) und `Teilnahme.besuche` (nur dieses Jahr, hat Vorrang), Standard 1; Eingabe in den Kontaktdaten. Ein Eintrag mit n Besuchen belegt n Zeitslots (n × 10 min + Puffer) und zählt n-fach in Abschnitts-, Tages- und Ergebniszählung (Planung, Übersicht, Tour, Auswertung). Kennzeichen „n×“ am Namen.

- **01.01.2027 – Besuchszahl beim Erfassen, „Jahr abschließen“ (Benutzer):** Mehrfachbesuche belegen nur n × 10 min (Puffer nur, wenn von Hand gesetzt). „besucht“/„niemand da“ speichert `besucht.anzahl`; Ergebnis und Tour-Stand zählen damit (`erfassteBesuche`), spätere Änderungen an `besucheFest` wirken nicht zurück; eine Korrektur „Besuche nur JAHR“ gilt auch für den erfassten Besuch. Auswertung → Vorjahre: „🔒 Jahr abschließen“ legt die laufenden Kennzahlen als `Vorjahr` mit `quelle: 'app'` ab (neu abschließen möglich); ein Excel-Import überschreibt abgeschlossene Jahre nicht.

- **01.01.2027 – 📌 als Ein/Aus-Knopf (Benutzer):** In jeder Planungszeile sichtbar; farbig = fest im angezeigten Abschnitt (`fest` mit tag/num, bei Teilabschnitt `teil: true`), grau = frei nach den Regeln. Gepinnte Besuche bleiben, wenn sich für andere Besuche des Abschnitts etwas ändert.

- **01.01.2027 – App-Icon (Benutzer):** Icons aus dem Logo „Sternsinger Schattenriß“ (weißer Grund): pwa-192/512, maskable-512 mit Sicherheitszone, apple-touch-icon 180, favicon.png 64 (ersetzt favicon.svg).

- **01.01.2027 – Münzen als Anzahl (Benutzer):** Zählhilfe nimmt auch bei Münzen die Stückzahl (`Zaehlung.muenzStueck`, Cent → Anzahl); Betrag wird berechnet. Frühere Betragseingaben in `muenzen` gelten weiter und werden als Anzahl angezeigt; passt ein alter Betrag nicht zur Stückelung, zeigt die Zeile ⚠ mit dem Betrag, bis eine Anzahl eingetragen wird (die ersetzt den alten Betrag dieser Sorte).

- **02.01.2027 – Praxis-Anpassungen (Benutzer):** Tour ohne feste Höchstbreite (früher 60rem), App-Rahmen bis 1600 px; Spalte „mitgeteilt“ fest 8.6em für „✉ 10:45–11:15“. Sortierleiste der Planung 13 px, 10.5rem breit. ↑/↓ in der Planung: der verschobene Besuch bleibt am Bildschirm stehen (Scroll-Ausgleich nach dem Rendern), mehrfaches Klicken ohne Nachführen der Maus.

- **02.01.2027 – Status erweitert, Besuchte im Verzeichnis (Benutzer):** Status-Reihe: noch nicht angefragt / nicht erreicht / Antwort erwartet (`antwort_erwartet`) / abgesagt / zugesagt / besucht (`besucht`). „✓ besucht“ in der Tour setzt den Status „besucht“, Zurücknehmen setzt ihn auf „zugesagt“ zurück; erfasste Besuche mit einem früheren Status (offen … zugesagt) werden beim Laden auf „besucht“ gestellt. Verzeichnis blendet Besuchte standardmäßig aus (Haken „besuchte“, wie „gestrichene“) und zeigt bei ihnen „✓ TAG Uhrzeit“ des erfolgten Besuchs statt der geplanten Zeit. Tour: „⚠ früh/spät“ in fester Breite hinter der voraussichtlichen Zeit.

- **02.01.2027 – 0 Besuche, neue Familie bei den Spenden (Benutzer):** „Besuche an der Adresse“ und „Besuche nur JAHR“ nehmen 0 an (= kein Besuch); solche Familien sind nicht `planbar`, bleiben aber im Bestand (Verzeichnis „kein Besuch“, Spenden, Bankzuordnung). Auswertung → Spenden: „＋ neue Familie“ legt eine Familie an (Suchtext als Name/Vorname, `besucheFest: 0`, Spende als Überweisung mit Quittungsbitte) und zeigt ihre Kontaktdaten bis „fertig“. Gemeinsame Vorlage `neuerHaushalt` (logic.ts).

- **02.01.2027 – Verzeichnis „ohne Besuch“ (Benutzer):** Familien mit 0 Besuchen sind im Verzeichnis standardmäßig ausgeblendet, Haken „ohne Besuch“ blendet sie ein (wie „gestrichene“, „besuchte“); eine gerade neu angelegte Familie bleibt sichtbar.

- **02.01.2027 – Sortierleiste: Abschnitt bleibt stehen (Benutzer):** ↑/↓ in der Sortierleiste halten den verschobenen Abschnitt am Bildschirm; die Leiste scrollt, wo das nicht reicht, entsteht Leerraum oben bzw. unten. Verlässt die Maus die Leiste, verschwindet der Leerraum wieder.

- **02.01.2027 – Planung „ab heute“ (Benutzer):** Tagesfilter der Planung: „ab heute“ (Standard beim Öffnen; vor der Aktion alle Tage) · einzelne Tage · „alle Tage“ am Ende.

- **02.01.2027 – Planung nach der Aktion (Benutzer):** Nach dem letzten aktiven Aktionstag öffnet die Planung mit „alle Tage“. Übertragung: Aktionstage (aktiv, Beginn) gehen als `aktion` mit; beim Einlesen gewinnt der jüngere Stand als Ganzes (geprüft).

- **02.01.2027 – Spalten Planung/Tour (Benutzer):** Planungszeile: Zeit · Name (max.) · Anschrift (max.) · WhatsApp/E-Mail · Festnetz (8em) · Mobil (7.8em) · mitgeteilt (7.6em, „✉ 10:45–11:15“, anderer Tag in Klammern) · letztes Mal (5.8em, letzter Besuch der Vorjahre, Jahr im Tooltip) · Anker · Abschnitt · WAZ · Knöpfe (`ZeilenInfo`, in `.bp-info` mit display: contents). Tour: Festnetz und Mobil getrennt (8em / 7.8em), weitere Festnetznummern als „+1“-Link; iPad hochkant (761–900 px): Anschrift in zweiter Zeile unter dem Namen.

- **02.01.2027 – Mobilspalte, Tour-Überschriften (Benutzer):** Mobilnummer ohne 📱, Spalte 8.6em (auch „+49 171 23456789“ passt) in Planung und Tour. Tour-Kopfzeile mit der Schriftgröße der Zeilen (nur der Text 11 px), damit die em-Spalten genau übereinanderstehen.
