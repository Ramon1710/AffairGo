const { main } = require('./legacyFirestoreAudit.cjs');

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error('Migration fehlgeschlagen:', error.code || (['Projekt oder Datenbank nicht zulässig.', 'Eine gültige --backup-uri ist erforderlich.', 'Freigegebener Audit-Bericht und SHA-256 sind erforderlich.', 'Prüfsumme des Audit-Berichts stimmt nicht.', 'Audit-Bericht ist unvollständig oder für ein anderes Ziel.', 'Kein erfolgreich abgeschlossener vollständiger Export für die Backup-Datei gefunden.', 'APPLY ist gesperrt: Schutzmaßnahmen und neuer Auditplan müssen vor der Migration vollständig geprüft und bereitgestellt sein.'].includes(error.message) || error.message.includes('explizite') || error.message.includes('Option') ? error.message : 'Zugriff, Prüfung oder Konfiguration fehlgeschlagen.'));
    process.exitCode = 1;
  });
}
