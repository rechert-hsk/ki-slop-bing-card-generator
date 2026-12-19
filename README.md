# KI-Bingo

Webanwendung für eine Vorlesung. Die Studierenden sammeln auf dem Handy Floskeln aus KI-Texten und wählen bei je zwei Floskeln, welche mehr nach KI klingt. Der Beamer zeigt die Rangliste und am Ende eine Karte mit den 24 besten Floskeln in drei Spalten.

## Starten

Benötigt Node ab Version 18, keine weiteren Pakete.

    HOST_KEY=geheim node server.js

- Handy: `http://<server>:8080/`
- Beamer mit Spielleitung: `http://<server>:8080/beamer.html#geheim`

| Variable | Vorgabe | Bedeutung |
|---|---|---|
| `HOST_KEY` | zufällig | Schlüssel der Spielleitung; ohne Angabe steht er im Terminal |
| `PORT`, `HOST` | `8080`, `0.0.0.0` | Adresse des Servers |
| `MIN` | `5` | Vergleiche, ab denen eine Floskel einen Prozentwert bekommt; zum Testen mit wenigen Personen `1` |
| `SCHLUSS` | `180` | Sekunden zum Vergleichen, nachdem das Posten geschlossen ist |
| `NODE_ENV` | | `production`: Der Schlüssel erscheint nicht im Terminal |

Der Spielstand liegt im Arbeitsspeicher und ist nach einem Neustart weg. Deshalb darf nur eine Instanz laufen. Ein Reverse Proxy darf `api/events` nicht puffern (Server-Sent Events); ein Unterverzeichnis als Adresse funktioniert.

## Regeln

- Jede Person postet bis zu fünf Floskeln. Vergleichen kann, wer mindestens eine gepostet hat.
- Ein gewonnener Vergleich ist ein Like. Wer eine Floskel mit fünf Likes hat, darf einmalig eine sechste posten.
- Der Prozentwert ist der Anteil gewonnener Vergleiche. Eigene Floskeln bekommt niemand zum Vergleichen, dasselbe Paar kommt pro Person nur einmal.
- „Trending“ zeigt die stärksten unter den zehn neuesten Floskeln mit Prozentwert.
- Für den „Slop-Meister“ werden die Prozentwerte der drei besten Floskeln einer Person addiert.
- Gleiche Floskeln lehnt der Server ab. Groß- und Kleinschreibung, Satzzeichen und ein Artikel am Anfang zählen dabei nicht als Unterschied.
- Bei ähnlichen Floskeln zeigt das Handy den Knopf „Ist dasselbe“. Nach zwei Stimmen führt der Server sie zusammen. Beide Personen behalten die Punkte, und wer später gepostet hat, bekommt den Versuch zurück.

## Spielleitung

Die Knöpfe erscheinen auf der Beamer-Seite, wenn sich die Maus bewegt.

- „Posten schließen“ startet die letzte Vergleichszeit, danach erscheint der Endstand. „Ergebnis zeigen“ beendet das Spiel sofort.
- „Karte zeigen“ wechselt im Endstand zur Karte. Zwei Felder nacheinander anklicken führt sie zusammen.
- „Karte speichern“ lädt die Karte als Markdown-Tabelle herunter.
- Ein Klick auf eine Floskel in der Rangliste blendet sie aus. Ein Klick auf einen Namen ersetzt ihn durch einen zufälligen.
- „Neu beginnen“ löscht nach einem zweiten Klick alle Floskeln.

## Dateien

- `server.js`: Server und Spielstand
- `regeln.js`: Auswahl der Paare, Ranglisten, Ähnlichkeit
- `sprueche.js`: Bemerkungen und Ersatznamen
- `arcade.js`: Floskeln aus dem Spiel „Slop Arcade“. Wer eine davon postet, bekommt eine Bemerkung. `arcade-holen.js` erzeugt die Datei und braucht dafür den Ordner des Spiels, der nicht zu diesem Repository gehört.
- `bots.js`: simulierte Testpersonen

## Testen

    node --test
    node bots.js http://localhost:8080/ 25

## Lizenzen Dritter

- `public/vendor/qrcode.mjs`: qrcode-generator 2.0.4, MIT
- `public/vendor/barlow-semi-condensed-*.woff2`: Barlow, SIL Open Font License 1.1, Text in `public/vendor/barlow-OFL.txt`
