# Community-Raummetadaten

Die drei historischen Dokument-IDs bleiben bestehen. Die Präsentation im Client
überschreibt alte `name`- und `description`-Felder bereits beim Lesen, auch bei
Firestore-Cache-Snapshots. Der Übersichtscache existiert nur im Speicher und
wird beim erneuten Verwenden normalisiert. Nachrichten und Benutzerdaten werden
nicht migriert.

Für eine spätere Aktualisierung der gespeicherten Metadaten benötigt das Skript
Firebase Application Default Credentials mit Zugriff auf das ausdrücklich
angegebene Projekt. Standardmäßig führt es nur lesende Prüfungen durch:

```sh
cd functions
node migrateCommunityRoomMetadata.js --project PROJEKT-ID
```

Der Schreibmodus ist bis zur Implementierung und Prüfung einer Backup-Sperre
sowie einer ausdrücklichen Freigabe deaktiviert. Er darf nicht als produktiver
Migrationsbefehl verwendet werden.
