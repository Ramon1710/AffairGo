const { main } = require('./legacyFirestoreAudit.cjs');

if (require.main === module) {
  main(process.argv.slice(2), true).catch((error) => {
    console.error('Audit fehlgeschlagen:', error.code || (error.message.includes('explizite') || error.message.includes('Option') || error.message.includes('ausschließlich') ? error.message : 'Zugriff oder Konfiguration fehlgeschlagen.'));
    process.exitCode = 1;
  });
}
