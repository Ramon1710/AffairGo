const crypto = require('node:crypto');
const fs = require('node:fs');
const presentations = require('../functions/communityRoomPresentation.json');

const PROJECT = 'affairgo-54ac0';
const DATABASE = '(default)';
const BACKUP_URI = 'gs://affairgo-54ac0-lv-backup-20261213/pre-migration';
const BUCKET = 'affairgo-54ac0-lv-backup-20261213';
const OBJECT = 'pre-migration/pre-migration.overall_export_metadata';
const EXPORT_TYPE = 'type.googleapis.com/google.firestore.admin.v1.ExportDocumentsMetadata';
const BATCH_SIZE = 400;
const FORBIDDEN_GENDERS = new Set(['paare']);
const DELETE_FIELDS = new Set([
  'penissize', 'brasize', 'preferences', 'taboos',
]);

function assertTarget(options) {
  if (options.projectId !== PROJECT || options.databaseId !== DATABASE) throw new Error('Projekt oder Datenbank nicht zulässig.');
  if (options.backupUri !== BACKUP_URI) throw new Error('Eine gültige --backup-uri ist erforderlich.');
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST) throw new Error('Emulator bei APPLY nicht zulässig.');
}

function documentToken(salt, documentPath) {
  return crypto.createHmac('sha256', Buffer.from(salt, 'hex')).update(documentPath).digest('hex');
}

function timestampParts(timestamp) {
  if (!timestamp || !Number.isInteger(timestamp.seconds) || !Number.isInteger(timestamp.nanoseconds)) return null;
  return { seconds: timestamp.seconds, nanoseconds: timestamp.nanoseconds };
}

function removedSearchGenders(value) {
  const entries = Array.isArray(value) ? value : [value];
  return [...new Set(entries.filter((entry) => typeof entry === 'string'
    && FORBIDDEN_GENDERS.has(entry.trim().toLowerCase())).map((entry) => entry.trim().toLowerCase()))].sort();
}

function candidateForSnapshot(ref, snapshot, salt) {
  const parts = ref.path.split('/');
  if (parts.length !== 2) return null;
  const data = snapshot.data();
  let fields;
  let kind;
  let genderRemovals = [];
  if (['users', 'profiles'].includes(parts[0])) {
    kind = 'profile';
    fields = Object.keys(data).filter((key) => DELETE_FIELDS.has(key.toLowerCase()));
    genderRemovals = Array.isArray(data.searchGenders) ? removedSearchGenders(data.searchGenders) : [];
  } else if (parts[0] === 'communityRooms' && Object.prototype.hasOwnProperty.call(presentations, parts[1])) {
    kind = 'room';
    fields = ['name', 'description'].filter((key) => data[key] !== (key === 'name' ? presentations[parts[1]].title : presentations[parts[1]].description));
  } else {
    return null;
  }
  if (!fields.length && !genderRemovals.length) return null;
  const version = timestampParts(snapshot.updateTime);
  if (!version) throw new Error('Dokumentversion für Migrationsplan fehlt.');
  const emptyAfterGenderRemoval = genderRemovals.length > 0
    ? data.searchGenders.every((value) => removedSearchGenders(value).length > 0)
    : null;
  return { token: documentToken(salt, ref.path), version, kind, fields: fields.sort(), genderRemovals, emptyAfterGenderRemoval };
}

function loadApprovedPlan(file, expectedHash) {
  if (!file || !/^[a-f0-9]{64}$/.test(expectedHash || '')) throw new Error('Freigegebener Audit-Bericht und SHA-256 sind erforderlich.');
  const bytes = fs.readFileSync(file);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== expectedHash) throw new Error('Prüfsumme des Audit-Berichts stimmt nicht.');
  const report = JSON.parse(bytes.toString('utf8'));
  if (report.projectId !== PROJECT || report.databaseId !== DATABASE || report.mode !== 'dry-run'
    || report.target !== 'remote' || report.complete !== true || report.errors !== 0 || report.planApplicable !== true
    || !/^[a-f0-9]{64}$/.test(report.planSalt || '') || !Array.isArray(report.migrationPlan)) {
    throw new Error('Audit-Bericht ist unvollständig oder für ein anderes Ziel.');
  }
  const entries = new Map();
  for (const entry of report.migrationPlan) {
    if (!/^[a-f0-9]{64}$/.test(entry.token || '') || entries.has(entry.token)
      || !['profile', 'room'].includes(entry.kind) || !Array.isArray(entry.fields)
      || !Array.isArray(entry.genderRemovals) || (!entry.fields.length && !entry.genderRemovals.length)
      || (entry.kind !== 'profile' && entry.genderRemovals.length)
      || entry.genderRemovals.some((value) => !FORBIDDEN_GENDERS.has(value))
      || (entry.genderRemovals.length ? typeof entry.emptyAfterGenderRemoval !== 'boolean' : entry.emptyAfterGenderRemoval !== null)
      || !entry.version || !Number.isInteger(entry.version.seconds) || !Number.isInteger(entry.version.nanoseconds)
      || entry.fields.some((field) => typeof field !== 'string'
        || (entry.kind === 'profile' ? !DELETE_FIELDS.has(field.toLowerCase()) : !['name', 'description'].includes(field)))) {
      throw new Error('Audit-Migrationsplan ist ungültig.');
    }
    entries.set(entry.token, entry);
  }
  return { salt: report.planSalt, entries };
}

function isMatchingExport(operation, objectMetadata) {
  const metadata = operation?.metadata;
  const start = Date.parse(metadata?.startTime);
  const end = Date.parse(metadata?.endTime);
  const created = Date.parse(objectMetadata?.timeCreated);
  return operation?.done === true && !operation.error
    && typeof operation.name === 'string' && operation.name.startsWith(`projects/${PROJECT}/databases/${DATABASE}/operations/`)
    && metadata?.['@type'] === EXPORT_TYPE && metadata.operationState === 'SUCCESSFUL'
    && metadata.outputUriPrefix === BACKUP_URI
    && (!metadata.collectionIds || (Array.isArray(metadata.collectionIds) && metadata.collectionIds.length === 0))
    && (!metadata.namespaceIds || (Array.isArray(metadata.namespaceIds) && metadata.namespaceIds.length === 0))
    && Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(created)
    && start <= created && created <= end;
}

async function verifyBackup({ options, storage, getAccessToken, fetchImpl = fetch }) {
  assertTarget(options);
  const [objectMetadata] = await storage.bucket(BUCKET).file(OBJECT).getMetadata();
  if (!objectMetadata?.generation) throw new Error('Backup-Metadatei hat keine gültige Generation.');
  const tokenResult = await getAccessToken();
  if (!tokenResult?.access_token) throw new Error('Zugriffstoken für Exportprüfung fehlt.');
  let pageToken = '';
  const seen = new Set();
  do {
    const url = new URL(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/${encodeURIComponent(DATABASE)}/operations`);
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${tokenResult.access_token}` } });
    if (!response.ok) throw new Error('Firestore-Exportstatus konnte nicht geprüft werden.');
    const result = await response.json();
    if (!Array.isArray(result.operations) && result.operations !== undefined) throw new Error('Ungültige Antwort zur Exportprüfung.');
    if ((result.operations || []).some((operation) => isMatchingExport(operation, objectMetadata))) {
      return String(objectMetadata.generation);
    }
    pageToken = result.nextPageToken || '';
    if (pageToken && seen.has(pageToken)) throw new Error('Ungültige Seitennavigation bei Exportprüfung.');
    seen.add(pageToken);
  } while (pageToken);
  throw new Error('Kein erfolgreich abgeschlossener vollständiger Export für die Backup-Datei gefunden.');
}

async function applyApprovedPlan({ db, fieldValue, options, plan, verify }) {
  assertTarget(options);
  const pending = new Map(plan.entries);
  const updatesToApply = [];
  let written = 0;
  let backupGeneration;
  for (const collectionName of ['users', 'profiles', 'communityRooms']) {
    let cursor = null;
    while (true) {
      let query = db.collection(collectionName).orderBy('__name__').limit(BATCH_SIZE);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      for (const snapshot of page.docs) {
        const token = documentToken(plan.salt, snapshot.ref.path);
        const approved = pending.get(token);
        if (!approved) continue;
        const data = snapshot.data();
        const alreadyApplied = approved.kind === 'profile'
          ? approved.fields.every((field) => !Object.prototype.hasOwnProperty.call(data, field))
            && removedSearchGenders(data.searchGenders).length === 0
          : approved.fields.every((field) => data[field] === (field === 'name' ? presentations[snapshot.id]?.title : presentations[snapshot.id]?.description));
        if (alreadyApplied) {
          pending.delete(token);
          continue;
        }
        const current = candidateForSnapshot(snapshot.ref, snapshot, plan.salt);
        if (!current || current.kind !== approved.kind
          || current.version.seconds !== approved.version.seconds || current.version.nanoseconds !== approved.version.nanoseconds
          || JSON.stringify(current.fields) !== JSON.stringify([...approved.fields].sort())
          || JSON.stringify(current.genderRemovals) !== JSON.stringify([...approved.genderRemovals].sort())
          || current.emptyAfterGenderRemoval !== approved.emptyAfterGenderRemoval) {
          throw new Error('Ein freigegebenes Dokument hat sich seit dem Audit geändert.');
        }
        const updates = {};
        if (approved.kind === 'profile') {
          for (const field of approved.fields) updates[field] = fieldValue.delete();
          if (approved.genderRemovals.length) {
            updates.searchGenders = data.searchGenders.filter((value) => !removedSearchGenders(value).length);
          }
        } else {
          const presentation = presentations[snapshot.id];
          for (const field of approved.fields) updates[field] = field === 'name' ? presentation.title : presentation.description;
        }
        updatesToApply.push({ ref: snapshot.ref, updates, updateTime: snapshot.updateTime });
        pending.delete(token);
      }
      if (page.docs.length < BATCH_SIZE) break;
      cursor = page.docs[page.docs.length - 1];
    }
  }
  if (pending.size) throw new Error('Freigegebene Dokumente fehlen oder sind nicht mehr lesbar.');
  for (let offset = 0; offset < updatesToApply.length; offset += BATCH_SIZE) {
    const batch = db.batch();
    const group = updatesToApply.slice(offset, offset + BATCH_SIZE);
    for (const update of group) batch.update(update.ref, update.updates, { lastUpdateTime: update.updateTime });
    const currentGeneration = await verify();
    if (backupGeneration && backupGeneration !== currentGeneration) throw new Error('Backup-Datei wurde während der Migration geändert.');
    backupGeneration = currentGeneration;
    console.log(`Schreibvorgang: Projekt ${PROJECT}, Datenbank ${DATABASE}, Dokumente ${group.length}`);
    await batch.commit();
    written += group.length;
  }
  return written;
}

module.exports = {
  BACKUP_URI, BATCH_SIZE, DATABASE, PROJECT, applyApprovedPlan, assertTarget,
  candidateForSnapshot, isMatchingExport, loadApprovedPlan, verifyBackup,
};
