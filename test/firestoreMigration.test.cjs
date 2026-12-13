const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BACKUP_URI, PROJECT, DATABASE, assertTarget, candidateForSnapshot, isMatchingExport, loadApprovedPlan, verifyBackup, applyApprovedPlan } = require('../scripts/firestoreMigration.cjs');

const options = { projectId: PROJECT, databaseId: DATABASE, backupUri: BACKUP_URI };
const timestamp = { seconds: 123, nanoseconds: 456 };
const salt = 'ab'.repeat(32);
const exportOperation = () => ({
  name: `projects/${PROJECT}/databases/${DATABASE}/operations/export-1`,
  done: true,
  metadata: {
    '@type': 'type.googleapis.com/google.firestore.admin.v1.ExportDocumentsMetadata',
    operationState: 'SUCCESSFUL',
    outputUriPrefix: BACKUP_URI,
    startTime: '2026-12-13T10:00:00Z',
    endTime: '2026-12-13T10:10:00Z',
  },
});
const objectMetadata = { generation: '123', timeCreated: '2026-12-13T10:05:00Z' };

test('Nur das vorgegebene Projekt, die Datenbank und Backup-URI sind zugelassen', () => {
  assert.doesNotThrow(() => assertTarget(options));
  assert.throws(() => assertTarget({ ...options, projectId: 'other-project' }), /Projekt/);
  assert.throws(() => assertTarget({ ...options, databaseId: 'other-db' }), /Datenbank/);
  assert.throws(() => assertTarget({ ...options, backupUri: '' }), /backup-uri/);
  assert.throws(() => assertTarget({ ...options, backupUri: `${BACKUP_URI}/other` }), /backup-uri/);
});

test('Nur ein vollständiger erfolgreicher Export der vorhandenen Datei wird akzeptiert', () => {
  const valid = exportOperation();
  assert.equal(isMatchingExport(valid, objectMetadata), true);
  assert.equal(isMatchingExport({ ...valid, done: false }, objectMetadata), false);
  assert.equal(isMatchingExport({ ...valid, error: {} }, objectMetadata), false);
  assert.equal(isMatchingExport({ ...valid, name: 'projects/other/databases/(default)/operations/id' }, objectMetadata), false);
  assert.equal(isMatchingExport({ ...valid, metadata: { ...valid.metadata, operationState: 'FAILED' } }, objectMetadata), false);
  assert.equal(isMatchingExport({ ...valid, metadata: { ...valid.metadata, collectionIds: ['users'] } }, objectMetadata), false);
  assert.equal(isMatchingExport(valid, { ...objectMetadata, timeCreated: '2026-12-13T11:00:00Z' }), false);
});

test('Backupprüfung liest die erwartete Datei und verfolgt die Exportoperation', async () => {
  const requests = [];
  const storage = { bucket: (bucket) => ({ file: (file) => ({ getMetadata: async () => {
    requests.push([bucket, file]); return [objectMetadata];
  } }) }) };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ operations: [exportOperation()] }) });
  assert.equal(await verifyBackup({ options, storage, getAccessToken: async () => ({ access_token: 'test' }), fetchImpl }), '123');
  assert.deepEqual(requests, [['affairgo-54ac0-lv-backup-20261213', 'pre-migration/pre-migration.overall_export_metadata']]);
  await assert.rejects(verifyBackup({ options, storage: { bucket: () => ({ file: () => ({ getMetadata: async () => { throw new Error('not found'); } }) }) }, getAccessToken: async () => ({ access_token: 'test' }), fetchImpl }));
  await assert.rejects(verifyBackup({ options, storage, getAccessToken: async () => ({ access_token: 'test' }), fetchImpl: async () => ({ ok: true, json: async () => ({ operations: [] }) }) }), /kein erfolgreich/i);
});

test('Auditplan benötigt unveränderten vollständigen Bericht mit bestätigter Prüfsumme', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-audit-test-'));
  const file = path.join(dir, 'report.json');
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(dir); });
  const entry = candidateForSnapshot({ path: 'users/user-1' }, { data: () => ({ preferences: ['privat'], musicDescription: 'Musik' }), updateTime: timestamp }, salt);
  fs.writeFileSync(file, JSON.stringify({ projectId: PROJECT, databaseId: DATABASE, mode: 'dry-run', target: 'remote', complete: true, errors: 0, planApplicable: true, planSalt: salt, migrationPlan: [entry] }));
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const plan = loadApprovedPlan(file, hash);
  assert.equal(plan.entries.size, 1);
  assert.deepEqual(entry.fields, ['preferences']);
  assert.throws(() => loadApprovedPlan(file, 'f'.repeat(64)), /Prüfsumme/);
  assert.throws(() => loadApprovedPlan(file, ''), /SHA-256/);
});

test('Batches prüfen das Backup vor jedem Commit und ändern nur bestätigte Felder', async () => {
  const snapshots = Array.from({ length: 401 }, (_, index) => {
    const ref = { path: `users/user-${index}` };
    return { ref, id: `user-${index}`, updateTime: timestamp, data: () => ({ preferences: ['privat'], chats: ['unberührt'] }) };
  });
  const entries = new Map(snapshots.map((snapshot) => {
    const entry = candidateForSnapshot(snapshot.ref, snapshot, salt);
    return [entry.token, entry];
  }));
  const events = [];
  const db = {
    collection: (name) => {
      let start = 0;
      return {
        orderBy() { return this; },
        limit() { return this; },
        startAfter(cursor) { start = snapshots.indexOf(cursor) + 1; return this; },
        async get() { return { docs: name === 'users' ? snapshots.slice(start, start + 400) : [] }; },
      };
    },
    batch: () => ({
      update(ref, data, precondition) {
        assert.deepEqual(data, { preferences: 'DELETE' });
        assert.equal(precondition.lastUpdateTime, timestamp);
        events.push('update');
      },
      async commit() { events.push('commit'); },
    }),
  };
  const written = await applyApprovedPlan({ db, fieldValue: { delete: () => 'DELETE' }, options, plan: { salt, entries }, verify: async () => { events.push('verify'); return '123'; } });
  assert.equal(written, 401);
  assert.equal(events.filter((event) => event === 'verify').length, 2);
  assert.equal(events.filter((event) => event === 'commit').length, 2);
  for (let index = 0; index < events.length; index += 1) if (events[index] === 'commit') assert.equal(events[index - 1], 'verify');
});

test('Ungültiges Backup verhindert den Commit und bereits erledigte Änderungen bleiben unverändert', async () => {
  const ref = { path: 'users/user-1' };
  const original = { ref, id: 'user-1', updateTime: timestamp, data: () => ({ preferences: ['privat'], chats: ['unberührt'] }) };
  const entry = candidateForSnapshot(ref, original, salt);
  let current = original;
  let commits = 0;
  const db = {
    collection: (name) => ({
      orderBy() { return this; },
      limit() { return this; },
      async get() { return { docs: name === 'users' ? [current] : [] }; },
    }),
    batch: () => ({ update() {}, async commit() { commits += 1; } }),
  };
  const plan = { salt, entries: new Map([[entry.token, entry]]) };
  await assert.rejects(applyApprovedPlan({ db, fieldValue: { delete: () => 'DELETE' }, options, plan, verify: async () => { throw new Error('Backup fehlt'); } }), /Backup fehlt/);
  assert.equal(commits, 0);
  current = { ...original, data: () => ({ chats: ['unberührt'] }) };
  assert.equal(await applyApprovedPlan({ db, fieldValue: { delete: () => 'DELETE' }, options, plan, verify: async () => '123' }), 0);
  assert.equal(commits, 0);
});

test('Entfernt nur abgeschaffte Suchwerte und lässt andere Arrayeinträge unangetastet', async () => {
  const ref = { path: 'users/user-1' };
  const snapshot = {
    ref, id: 'user-1', updateTime: timestamp,
    data: () => ({ searchGenders: ['weiblich', 'paare', 'divers', 'unbekannt'], chats: ['unberührt'] }),
  };
  const entry = candidateForSnapshot(ref, snapshot, salt);
  assert.deepEqual(entry.genderRemovals, ['paare']);
  assert.equal(entry.emptyAfterGenderRemoval, false);
  let writtenUpdate;
  const db = {
    collection: (name) => ({
      orderBy() { return this; },
      limit() { return this; },
      async get() { return { docs: name === 'users' ? [snapshot] : [] }; },
    }),
    batch: () => ({
      update(_ref, data) { writtenUpdate = data; },
      async commit() {},
    }),
  };
  await applyApprovedPlan({
    db, fieldValue: { delete: () => 'DELETE' }, options,
    plan: { salt, entries: new Map([[entry.token, entry]]) }, verify: async () => '123',
  });
  assert.deepEqual(writtenUpdate, { searchGenders: ['weiblich', 'divers', 'unbekannt'] });
});

test('Ein leeres Sucharray wird dokumentiert, andere Paarformen und skalare Werte bleiben unangetastet', () => {
  const ref = { path: 'users/user-1' };
  const snapshot = (searchGenders) => ({ updateTime: timestamp, data: () => ({ searchGenders }) });
  assert.equal(candidateForSnapshot(ref, snapshot(['paare']), salt).emptyAfterGenderRemoval, true);
  assert.equal(candidateForSnapshot(ref, snapshot(['couples']), salt), null);
  assert.equal(candidateForSnapshot(ref, snapshot('paare'), salt), null);
});

test('Nicht freigegebene Profildaten und gültige Suchwerte werden nicht zur Löschung vorgeschlagen', () => {
  const ref = { path: 'users/user-1' };
  const snapshot = {
    updateTime: timestamp,
    data: () => ({ height: '180', figure: 'Sportlich', appearance: 'Text', searchGenders: ['weiblich', 'divers'] }),
  };
  assert.equal(candidateForSnapshot(ref, snapshot, salt), null);
});
