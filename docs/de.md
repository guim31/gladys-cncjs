# CNCjs

Verfolge in Gladys die CNC-Fräsen, Portalfräsen und Laser, die
[CNCjs](https://cnc.js.org/) steuert: Maschinenstatus, Positionen,
Auftragsfortschritt, Restzeit und Szenenauslöser, wenn ein Auftrag startet,
pausiert, endet oder die Maschine in den Alarm geht. Steuerungen Grbl,
Smoothieware, TinyG, g2core und Marlin, so wie CNCjs sie ansteuert.

Ohne die Hardware entwickelt: Rückmeldungen willkommen. Getestet gegen ein
echtes CNCjs 1.14.2, das ein simuliertes Grbl 1.1 steuert.

> **Sicherheit.** Eine CNC-Maschine oder ein Laser kann verletzen, einen
> Brand auslösen oder sich selbst beschädigen. Gladys startet nie einen
> Auftrag. Die Fernsteuerung (Pause, Fortsetzen, Stopp) ist standardmäßig
> aus: erlaube sie nur, wenn niemand verletzt werden kann, wenn Spindel oder
> Laser wieder anlaufen, und verlass dich nie auf Gladys als Not-Aus: nutze
> den der Maschine.

## Voraussetzungen

- Ein aktuelles CNCjs (getestet mit 1.14.2; die genutzte API gibt es seit 2019), von Gladys aus in deinem Netzwerk erreichbar
  (standardmäßig Port 8000).
- Der serielle Port deiner Maschine **in CNCjs geöffnet** (Widget
  Verbindung, dann Öffnen). Er bleibt offen, wenn du den Browser schließt. Die
  Integration liest nur die Ports, die CNCjs geöffnet hat, und öffnet oder
  schließt nie einen.
- Wenn CNCjs Benutzerkonten hat (Einstellungen, Benutzerkonten), ein
  Benutzername und sein Passwort. Ohne Konto ist nichts nötig.

## Konfiguration

| Feld                                 | Aufgabe                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CNCjs-Adresse                        | Die Adresse, mit der du CNCjs öffnest: `192.168.1.20` (Port 8000 wird ergänzt), `192.168.1.20:8080` oder eine vollständige `http://…`-Adresse hinter einem Reverse Proxy. |
| Benutzername, Passwort               | Nur wenn CNCjs Benutzerkonten hat.                                                                                                                                        |
| Pause, Fortsetzen und Stopp erlauben | Standardmäßig aus (nur lesen). An: Pause-Taste des Geräts, Widget-Tasten und Szenenaktion.                                                                                |
| Sprache                              | Sprache der Funktionsnamen (beim Hinzufügen des Geräts festgelegt) und der Texte der Integration.                                                                         |

**Verbindung testen** listet die in CNCjs verbundenen Maschinen, ihren Status
und ihren Auftrag.

Die Integration liest CNCjs alle 2 Sekunden (einige Kilobyte in deinem
Netzwerk), solange es antwortet, sonst alle 10 Sekunden. CNCjs hat kein
Kontingent.

## Das Maschinengerät

Jeder in CNCjs geöffnete serielle Port wird ein Gerät im Tab Erkennung,
benannt nach dem Port (`CNCjs ttyUSB0`). Eine ausgeschaltete Maschine (Port
geschlossen) behält ihr Gerät: Es zeigt Getrennt. Nutze in CNCjs den Pfad
`/dev/serial/by-id/…` des Ports, wenn deine Maschine manchmal von `ttyUSB0`
zu `ttyUSB1` wechselt: Das Gerät folgt dem Pfad des Ports.

| Funktion                            | Inhalt                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Status                              | Bereit, Läuft, Angehalten, Manuelles Verfahren, Alarm, Tür offen, Referenzfahrt, Prüfmodus, Ruhezustand, Getrennt |
| G-Code-Datei                        | Name der geladenen Datei                                                                                          |
| Mit CNCjs verbunden                 | 1, solange CNCjs den Port geöffnet hat                                                                            |
| Auftragsfortschritt                 | Anteil der von der Steuerung bestätigten Zeilen; 100 % nach Abschluss                                             |
| Gesendete Zeilen, Zeilen im Auftrag | Von CNCjs gesendete Zeilen und Größe des Auftrags                                                                 |
| Verstrichene Zeit, Restzeit         | In Minuten; Restzeit wie von CNCjs geschätzt                                                                      |
| Maschinenposition X, Y, Z           | In Millimetern (umgerechnet, wenn Grbl in Zoll meldet)                                                            |
| Werkstückposition X, Y, Z           | In Millimetern                                                                                                    |
| Pause                               | Nur mit erlaubter Fernsteuerung: pausiert den laufenden Auftrag                                                   |

Während sich die Maschine bewegt, werden die Positionen und der Zeilenzähler
höchstens alle 15 Sekunden gesendet (Gladys nimmt 300 Zustände pro Minute
an); sobald sie anhält, sofort.

## Dashboard-Widget

**CNCjs-Maschine** zeigt Auftragsfortschritt, Restzeit und Werkstückposition
als Live-Kacheln, dazu Status, Datei, den Grund der Pause (Programmpause M0,
Werkzeugwechsel M6, Fehler, Tür), die Zeilen, die verstrichene Zeit und das
voraussichtliche Ende. Mit erlaubter Fernsteuerung bietet es die passenden
Tasten: Pause und Stoppen während des Laufs, Fortsetzen und Stoppen in der
Pause. Fortsetzen und Stoppen fragen nach einer Bestätigung. Die
Positionskacheln und die Tasten lassen sich in den Widget-Einstellungen
ausblenden.

## Szenenauslöser

| Auslöser          | Wann                                                        | Filter                                                             | Variablen                                                 |
| ----------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------- |
| Auftrag gestartet | Ein Auftrag startet                                         | Maschine                                                           | machine, file                                             |
| Auftrag beendet   | Ein Auftrag endet                                           | Maschine, Ergebnis (abgeschlossen, gestoppt, unterbrochen)         | machine, file, outcome, duration, duration_minutes        |
| Auftrag pausiert  | Ein Auftrag wird pausiert oder von der Steuerung angehalten | Maschine, Grund (von Hand, Programm, Werkzeugwechsel, Fehler, Tür) | machine, file, reason, message (G-Code-Zeile oder Fehler) |
| Maschine im Alarm | Die Steuerung geht in den Alarm                             | Maschine                                                           | machine, file                                             |

„Unterbrochen“ heißt, dass sich der serielle Port während des Auftrags
geschlossen hat (Maschine ausgeschaltet, Kabel gezogen). Ein kurzer
Netzwerkausfall zwischen Gladys und CNCjs ist kein Ereignis: Der Auftrag wird
erneut verglichen, sobald CNCjs antwortet.

## Szenenaktionen

**CNC-Auftrag pausieren, fortsetzen oder stoppen** (nur mit erlaubter
Fernsteuerung): Pause ist die Pause-Taste von CNCjs (ein Feed Hold),
Fortsetzen seine Fortsetzen-Taste (ein Cycle Start), Stoppen seine
Stopp-Taste (Feed Hold, dann Soft-Reset). Die Aktion schlägt mit einer
Meldung fehl, wenn nichts zu pausieren, fortzusetzen oder zu stoppen ist, wenn
die Maschine im Alarm oder ihre Tür offen ist, oder wenn CNCjs das Ergebnis
nicht innerhalb von 5 Sekunden zeigt.

## Szenenbeispiele

- Auftrag gestartet: Absaugung und Werkstattlicht einschalten. Auftrag
  beendet: sie zwei Minuten später ausschalten.
- Auftrag pausiert mit dem Grund „Werkzeugwechsel“: eine Nachricht „Wechsle
  das Werkzeug von {{machine}}“ senden.
- Maschine im Alarm: eine Nachricht senden und die Steckdose der
  Luftunterstützung des Lasers ausschalten.

## Fehlerbehebung

- **CNCjs antwortet nicht**: Prüfe die Adresse in einem Browser vom
  Gladys-Rechner aus. CNCjs lauscht auf allen Adressen, wenn es mit
  `--host 0.0.0.0` gestartet wird.
- **CNCjs hat die Adresse von Gladys abgelehnt**: CNCjs nimmt nur private
  Netzwerkadressen an, außer der Fernzugriff ist in seinen Einstellungen erlaubt.
- **CNCjs hat den Benutzernamen oder das Passwort abgelehnt**: Das Konto muss
  in CNCjs aktiviert sein (Einstellungen, Benutzerkonten).
- **Kein Gerät**: Öffne den seriellen Port der Maschine in CNCjs und starte
  dann eine Suche im Tab Erkennung.
- **Ein Befehl schlägt mit „CNCjs hat den Befehl nicht bestätigt“ fehl**: Sieh
  dir die Maschine und die Konsole von CNCjs an, bevor du es erneut versuchst.
- Protokolle: in Gladys unter Integrationen, CNCjs, Protokolle.
  `LOG_LEVEL=debug` zeigt jedes Lesen.

## Grenzen

- Kein Auftragsstart, kein manuelles Verfahren, keine Referenzfahrt, kein
  G-Code aus Gladys, mit Absicht.
- Nur X, Y und Z (keine Drehachsen A, B, C).
- Pause und Stopp wirken wie die Tasten von CNCjs, die von der Steuerung
  abhängen: Grbl und TinyG halten die Bewegung sofort an (Stopp setzt danach
  die Steuerung zurück); Smoothieware hält bei Pause an, lässt beim Stopp aber
  die schon gesendeten Bewegungen zu Ende laufen; Marlin hört nur auf, Zeilen
  zu senden, die schon gesendeten Bewegungen laufen weiter, Spindel oder
  Laser an.
- Ein Stopp während der allerletzten Bewegungen eines Auftrags kann als
  abgeschlossen gemeldet werden: CNCjs hält einen Auftrag für fertig, sobald
  die Steuerung seine letzte Zeile bestätigt hat.
- Marlin meldet weder Maschinenstatus noch Maschinenposition: Sein Status
  kommt vom Auftrag.
- Die Integration fragt CNCjs ab: Ein Ereignis unter 2 Sekunden (eine sofort
  fortgesetzte Pause) kann übersehen werden.
- Mit einem simulierten Grbl getestet, nicht mit einer echten Maschine:
  Rückmeldungen willkommen.

Nicht mit dem Projekt CNCjs verbunden.
