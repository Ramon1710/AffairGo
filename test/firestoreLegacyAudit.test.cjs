const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { anonymizePath, inspectDocument, parseArgs, runAudit } = require('../scripts/legacyFirestoreAudit.cjs');

const root = path.join(__dirname, '..');

test('Projekt muss explizit sein, Dry-Run ist Standard und widersprüchliche Optionen werden abgelehnt', () => {
  assert.throws(() => parseArgs([]), /project-id/);
  assert.equal(parseArgs(['--project-id=test-project']).dryRun, true);
  assert.throws(() => parseArgs(['--project-id=test-project', '--apply', '--dry-run']));
  assert.throws(() => parseArgs(['--project-id=test-project', '--document=users']));
  assert.throws(() => parseArgs(['--project-id=test-project', '--collection=users/a']));
});

test('Verschachtelte Altfelder werden gezählt, alte Werte nicht in neue Felder kopiert', () => {
  const findings = inspectDocument('users/person@example.invalid', {
    preferences: ['privater Inhalt'],
    profile: { tabus: ['privater Inhalt'], travelPlans: { vacation: [{ city: 'Privat' }] } },
    lookingFor: ['weiblich', 'couples', 'unbekannt'],
    musicDescription: 'private Angabe',
  });
  assert.ok(findings.some((entry) => entry.field === 'preferences' && entry.action.includes('Feldlöschung')));
  assert.ok(findings.some((entry) => entry.field === 'tabus' && entry.nested && entry.action.includes('Manuell')));
  assert.ok(findings.some((entry) => entry.type === 'Historischer Reiseplan'));
  assert.equal(findings.filter((entry) => entry.type === 'Abgeschaffter Suchwert').length, 1);
  assert.equal(findings.find((entry) => entry.type === 'Abgeschaffter Suchwert').value, 'couples');
  assert.equal(findings.filter((entry) => entry.type === 'Unbekannter Suchwert').length, 1);
  assert.doesNotMatch(JSON.stringify(findings), /privater Inhalt|private Angabe|person@example/);
});

test('Nachrichteninhalte und identifizierende Pfadbestandteile gelangen nicht in Ausgaben', () => {
  assert.deepEqual(inspectDocument('communityRooms/x/messages/person@example.invalid', { text: 'private Nachricht', preferences: ['privat'] }), []);
  assert.deepEqual(inspectDocument('users/person', { chats: [{ messages: [{ preferences: ['privat'] }] }] }), []);
  const masked = anonymizePath('users/person@example.invalid/private/klarnamen', Buffer.alloc(32, 1));
  assert.match(masked, /^users\/<id:[a-f0-9]{10}>\/private\/<id:[a-f0-9]{10}>$/);
  assert.doesNotMatch(masked, /person|klarnamen/);
});

test('Dry-Run zählt betroffene Dokumente ohne Schreibmethoden', async () => {
  const snapshot = (data) => ({ exists: true, data: () => data });
  const ref = (docPath, data, subcollections = []) => ({
    path: docPath,
    get: async () => snapshot(data),
    listCollections: async () => subcollections,
  });
  const collection = (docs) => ({ listDocuments: async () => docs });
  const db = { listCollections: async () => [collection([
    ref('users/personal-id', { preferences: ['persönlich'], searchGenders: ['weiblich', 'paare'] }),
    ref('communityRooms/swinger-und-paare', { name: 'Swinger und Paare', description: 'alt' }),
  ])] };
  const report = await runAudit(db, parseArgs(['--project-id=test-project']));
  assert.equal(report.checkedDocuments, 2);
  assert.equal(report.affectedDocuments, 2);
  assert.equal(report.plannedWrites, 2);
  assert.equal(report.estimatedBatches, 1);
  assert.equal(report.legacyFields.searchGenders, 1);
  assert.equal(report.legacyFieldOccurrences.searchGenders, 1);
  assert.equal(report.findings['Alter Standardraum: Festival'], 1);
  assert.doesNotMatch(JSON.stringify(report), /personal-id|persönlich/);
});

test('Lesefehler kennzeichnen einen unvollständigen Lauf ohne persönliche Fehlermeldungen', async () => {
  const db = { listCollections: async () => [{ listDocuments: async () => [{
    path: 'users/person@example.invalid',
    get: async () => { throw new Error('private Fehlermeldung'); },
  }] }] };
  const report = await runAudit(db, parseArgs(['--project-id=test-project']));
  assert.equal(report.complete, false);
  assert.equal(report.errors, 1);
  assert.doesNotMatch(JSON.stringify(report), /person@example|private Fehlermeldung/);
});

test('Schreibpfade verweigern apply ohne gültiges Ziel oder alte Schutzsperre', () => {
  for (const [script, args] of [
    ['scripts/migrateLautVerbundenFirestore.js', ['--project-id=affairgo-54ac0', '--apply']],
    ['functions/migrateCommunityRoomMetadata.js', ['--project', 'test-project', '--apply']],
  ]) {
    const result = spawnSync(process.execPath, [path.join(root, script), ...args], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /backup-uri|APPLY ist gesperrt/i);
  }
});

test('APPLY bleibt trotz gültigem Ziel und Backup-URI gesperrt', () => {
  const result = spawnSync(process.execPath, [
    path.join(root, 'scripts/migrateLautVerbundenFirestore.js'),
    '--project-id=affairgo-54ac0', '--database-id=(default)', '--apply',
    '--backup-uri=gs://affairgo-54ac0-lv-backup-20261213/pre-migration',
  ], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APPLY ist gesperrt/);
});
