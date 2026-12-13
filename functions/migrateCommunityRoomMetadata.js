const presentations = require('./communityRoomPresentation.json');

const getMetadataPatch = (roomId, room) => {
  if (!Object.prototype.hasOwnProperty.call(presentations, roomId)) {
    throw new Error('Unbekannter Standardraum.');
  }
  const expected = presentations[roomId];
  const patch = {};
  if (room.name !== expected.title) patch.name = expected.title;
  if (room.description !== expected.description) patch.description = expected.description;
  return patch;
};

const run = async () => {
  const args = process.argv.slice(2);
  const projectIndex = args.indexOf('--project');
  const projectId = projectIndex >= 0 ? args[projectIndex + 1] : '';
  if (!projectId || projectId.startsWith('--') || args.some((arg, index) => arg !== '--project' && arg !== '--apply' && index !== projectIndex + 1)) {
    throw new Error('Aufruf: node migrateCommunityRoomMetadata.js --project PROJEKT-ID [--apply]');
  }
  const apply = args.includes('--apply');
  if (apply) {
    throw new Error('APPLY ist gesperrt, bis Backup-Prüfung und ausdrückliche Freigabe vorliegen.');
  }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore();

  console.log(`Projekt: ${projectId}; Modus: ${apply ? 'SCHREIBEN' : 'DRY-RUN'}`);
  for (const roomId of Object.keys(presentations)) {
    const ref = db.collection('communityRooms').doc(roomId);
    if (apply) {
      const result = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) return 'nicht vorhanden';
        const patch = getMetadataPatch(roomId, snapshot.data());
        if (!Object.keys(patch).length) return 'unverändert';
        transaction.update(ref, patch);
        return `aktualisiert: ${Object.keys(patch).join(', ')}`;
      });
      console.log(`${roomId}: ${result}`);
    } else {
      const snapshot = await ref.get();
      if (!snapshot.exists) {
        console.log(`${roomId}: nicht vorhanden`);
        continue;
      }
      const patch = getMetadataPatch(roomId, snapshot.data());
      console.log(`${roomId}: ${Object.keys(patch).length ? `würde aktualisieren: ${Object.keys(patch).join(', ')}` : 'unverändert'}`);
    }
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error('Migration fehlgeschlagen:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { getMetadataPatch };
