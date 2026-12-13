# Firestore-Inventur und Migrationssperre

## Konfiguration und Grenzen

Die lokale Firebase-Konfiguration verweist auf das Projekt `affairgo-54ac0`
und die Firestore-Datenbank `(default)`. `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
kann das Client-Projekt überschreiben. Die Anwendung verbindet den Firestore-
Emulator nicht automatisch; `FIRESTORE_EMULATOR_HOST` muss für das Admin-SDK
ausdrücklich gesetzt werden. Ob das konfigurierte Projekt tatsächlich
Produktionsdaten enthält, lässt sich aus dem Repository allein nicht beweisen.

Der Code verwendet insbesondere `users` für Profile und deren verschachtelte
`travelPlans`, `communityRooms` für Räume, `communityRooms/{id}/messages`
und `users/{uid}.chats` für Direktnachrichten, sowie `communityRoomReads` für
Lesestände.
`events`, `dates`, `mapLocations` und weitere Sammlungen enthalten zusätzliche
Anwendungsdaten. Die Existenz und tatsächlichen Inhalte dieser Sammlungen in
einer bestimmten Datenbank lassen sich nur durch eine erfolgreiche Inventur
bestätigen.

## Lesender Lauf

Das Firebase Admin SDK aus dem Functions-Projekt benötigt gültige Application
Default Credentials mit Leserechten. Der Aufruf erfordert immer eine explizite
Projekt-ID; die Datenbank wird vor dem Zugriff ausgegeben.

```sh
node scripts/auditLegacyFirestoreData.js --project-id=affairgo-54ac0 '--database-id=(default)'
node scripts/migrateLautVerbundenFirestore.js --dry-run --project-id=affairgo-54ac0 '--database-id=(default)'
```

Optional: `--limit=100`, `--collection=users`, `--document=users/DOKUMENT-ID`
oder `--report=BERICHT.json`. `--document` beschränkt sich auf dieses Dokument;
`--collection` umfasst auch dessen Unterkollektionen. Eine bestehende
Berichtsdatei wird nicht überschrieben; eine neue Datei wird mit Modus 0600
angelegt. Limitierte oder fehlerhafte Läufe sind unvollständig. Die Inventur
liest je Dokument und Unterkollektion und kann bei großen Datenbanken
erhebliche Lese- und Listungskosten verursachen.

Die Ausgabe enthält pro Lauf pseudonymisierte Pfade, erkannte Feldnamen,
aggregierte Typen und vorgeschlagene Aktionen, aber keine Profilwerte,
Nachrichtentexte, E-Mail-Adressen oder privaten Freitexte. Pseudonyme sind nur
innerhalb eines Laufs vergleichbar. Die Prüfung von Metadatenwerten ist auf
Raumnamen/-beschreibungen, Eventkategorien und bekannte Reise-Modusfelder
beschränkt; Nachrichtendokumente werden gezählt, ihre Inhalte und verschachtelte
Chat-Arrays in Profilen aber nicht untersucht. Unbekannte oder verschachtelte
Daten benötigen manuelle Prüfung.
Die vorgeschlagene Schreibzahl ist eine Schätzung, kein autorisierter
Änderungsplan.

## Sicherungen und spätere Migration

Für `affairgo-54ac0`, Datenbank `(default)`, wurde die vom Nutzer benannte
Exportdatei und ein passender erfolgreich abgeschlossener vollständiger Export
über die Google-APIs lesend bestätigt. Eine Wiederherstellung wurde nicht
getestet. Es wurde keine produktive Migration durchgeführt.

**APPLY ist derzeit ausdrücklich gesperrt**, auch mit gültigem Backup und
einem zuvor erstellten Bericht. Die Änderungen an Anwendung, Cloud Functions
und Regeln liegen zunächst nur lokal vor; insbesondere schützen nicht
bereitgestellte Regeln die Produktionsdatenbank noch nicht vor alten Clients.
Ein neuer freigabefähiger Dry-Run darf erst nach vollständiger Prüfung des
Schutzes erstellt werden. Ein älterer Bericht darf nicht verwendet werden.

Der vorgesehene Migrationspfad setzt eine explizite Backup-URI und einen vollständigen,
unveränderten und ausdrücklich freigegebenen Auditbericht voraus. Für jeden
Batch mit höchstens 400 Dokumenten wird die Backup-Datei und die dazugehörige
erfolgreiche Exportoperation erneut geprüft. Geänderte Dokumentstände führen
vor dem Schreiben zum Abbruch; Firestore-Preconditions schützen zusätzlich
gegen gleichzeitige Änderungen. Ein unterbrochener Lauf kann bereits erledigte
Änderungen überspringen, aber ein Fehler nach einem erfolgreichen Batch kann
zu einem teilweisen Ergebnis führen.

Den Auditbericht mit `--report` erzeugen, vor einer Freigabe prüfen und seinen
SHA-256-Wert bestimmen. Erst nach ausdrücklicher Freigabe kann dieser Befehl
ausgeführt werden; die Platzhalter müssen durch den geprüften Bericht und
dessen SHA-256 ersetzt werden:

```sh
node scripts/migrateLautVerbundenFirestore.js --apply \
  --project-id=affairgo-54ac0 '--database-id=(default)' \
  --backup-uri=gs://affairgo-54ac0-lv-backup-20261213/pre-migration \
  --audit-report=BERICHT.json --audit-sha256=SHA256
```

Der vorbereitete Plan umfasst explizit erkannte Legacy-Profilfelder, die
Titel und Beschreibungen der drei bekannten Räume sowie eindeutig abgeschaffte
namentlich den Wert `paare` im obersten `searchGenders`-Array. Andere Werte im
Array bleiben unverändert; ein danach leeres Array bleibt leer und wird im
Plan gekennzeichnet. Andere Paarvarianten, skalare Werte, Werte in `lookingFor`,
verschachtelte Funde und Reisepläne sind
nicht Teil dieses Schreibpfads. Unbekannte Suchwerte müssen vor einer
Freigabe geprüft werden. Der bisherige separate
Room-Metadaten-Schreibpfad bleibt gesperrt.

Vor einer späteren Freigabe müssen Projekt, Datenbank, Abschlusszeitpunkt,
Speicherort und erfolgreicher Abschluss eines vollständigen Managed Exports
nachweisbar dokumentiert und ein Wiederherstellungstest geplant werden. Ein
Managed Export benötigt passende Berechtigungen und einen geeigneten
Cloud-Storage-Bucket; die Voraussetzungen und gegebenenfalls anfallende Kosten
sind vorher zu prüfen. Beispiel für einen späteren, separat freizugebenden
Export:

```sh
gcloud firestore export gs://BACKUP-BUCKET/EXPORT-PRAEFIX \
  --project=affairgo-54ac0 '--database=(default)'
```

Den Abschluss der ausgegebenen Operation mit `gcloud firestore operations
describe` prüfen und den Export zunächst in einer getrennten Testdatenbank
mittels `gcloud firestore import` wiederherstellen und kontrollieren. Ein
Import kann bestehende Dokumente überschreiben und darf nicht ungeprüft gegen
Produktion erfolgen.

Vor einer Migration müssen die lokal geänderte Anwendung, die Functions und
Regeln sicher bereitgestellt und ihre Wirksamkeit geprüft werden. Historische
Reisen und unbekannte Suchwerte dürfen nicht
automatisch umgedeutet oder gelöscht werden. Nachrichten, Konten, Bilder,
Raum-IDs, Mitglieder und Verknüpfungen bleiben ausdrücklich unangetastet.

Die Code-Suche nach `radius` findet weiterhin den lokalen Entfernungsfilter
für Veranstaltungen und die Kartendarstellung sowie geometrische Abrundungen
im Theme. Diese Werte sind keine Profil-Matchingkriterien und werden nicht als
Profilfeld persistiert. Alte Community-Raum-IDs bleiben aus Gründen der
Nachrichtenkompatibilität erhalten. Weitere Vorkommen der entfernten Felder
befinden sich in Denylisten, Audit, Migration und Regressionstests.
