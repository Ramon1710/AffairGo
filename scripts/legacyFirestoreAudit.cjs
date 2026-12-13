const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const presentations = require('../functions/communityRoomPresentation.json');
const { PROJECT, DATABASE, assertTarget, candidateForSnapshot, loadApprovedPlan, verifyBackup, applyApprovedPlan } = require('./firestoreMigration.cjs');
const legacyFields = [
  'penisSize', 'penis_size', 'penisgroesse', 'braSize', 'bra_size', 'bhSize',
  'bhGroesse', 'cupSize', 'preferences', 'preference', 'taboos', 'tabus',
  'sexualPreferences', 'sexualTaboos', 'intimatePreferences', 'bodyPreferences',
  'lookingFor', 'looking_for', 'relationshipType', 'couples', 'paare', 'pair',
  'appearance', 'physicalAppearance',
];
const travelFields = ['availableFrom', 'availableTo', 'availabilityFrom', 'availabilityTo'];
const plannedDeletionFields = new Set(['preferences', 'taboos', 'penissize', 'brasize']);
const reviewFields = ['height', 'figure', 'hairColor', 'eyeColor', 'skinType', 'verifiedMatchesOnly'];
const recognizedFields = new Map([...legacyFields, ...travelFields, ...reviewFields, 'searchGenders', 'radius'].map((field) => [field.toLowerCase(), field]));
const legacyMatch = /sex(?:ual)?|swinger|fantasi|eroti|intim|partnertausch|penis|körbchen|koerbchen|brustgr/i;
const metadataLegacyMatch = /sex|swinger|fantasi|eroti|sexuelle?\s+(?:vorlieben|tabus)|paare|kennenlernen\s+und\s+flirten/i;
const travelValueMatch = /^(?:vacation|business|urlaub|dienstreise)$/i;
const forbiddenGenderValues = new Set(['couple', 'couples', 'pair', 'pairs', 'paar', 'paare']);
const validGenderValues = new Set(['männlich', 'weiblich', 'divers']);
const oldRoomNames = {
  'kennenlernen-und-flirten': 'Kennenlernen und Flirten',
  'swinger-und-paare': 'Swinger und Paare',
  'sex-und-fantasien': 'Sex und Fantasien',
};
const knownCollections = new Set([
  'users', 'profiles', 'private', 'communityRooms', 'messages', 'reactions',
  'communityRoomReads', 'communityReports', 'communityConfig', 'communityRuleVersions',
  'communityRuleAcceptances', 'communityPresence', 'communityBlocks', 'communityModerationLogs',
  'events', 'dates', 'interests', 'travelGroups', 'travelPlans', 'trips',
  'chats', 'conversations', 'notifications', 'favorites', 'mapLocations',
  'featureIdeas', 'communityRateLimits', 'communitySafetyStates', 'communityReportRateLimits',
]);

const emptyCounts = () => Object.create(null);
const increment = (map, key, amount = 1) => { map[key] = (map[key] || 0) + amount; };
const isPlainMap = (value) => value !== null && typeof value === 'object'
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function assertMigrationReadiness() {
  throw new Error('APPLY ist gesperrt: Schutzmaßnahmen und neuer Auditplan müssen vor der Migration vollständig geprüft und bereitgestellt sein.');
}

function parseArgs(argv) {
  const options = { databaseId: '(default)', dryRun: true, limit: Infinity };
  const seen = new Set();
  for (const arg of argv) {
    const [key, ...parts] = arg.split('=');
    const value = parts.join('=');
    if (seen.has(key)) throw new Error('Doppelte Option.');
    seen.add(key);
    if (key === '--apply' && !parts.length) options.dryRun = false;
    else if (key === '--dry-run' && !parts.length) options.dryRun = true;
    else if (key === '--project-id' && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value)) options.projectId = value;
    else if (key === '--database-id' && (value === '(default)' || /^[a-z][a-z0-9-]{2,62}$/.test(value))) options.databaseId = value;
    else if (key === '--limit' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))) options.limit = Number(value);
    else if (key === '--document' && value) options.document = value;
    else if (key === '--collection' && value) options.collection = value;
    else if (key === '--report' && value) options.report = value;
    else if (key === '--backup-uri' && value) options.backupUri = value;
    else if (key === '--audit-report' && value) options.auditReport = value;
    else if (key === '--audit-sha256' && value) options.auditSha256 = value;
    else throw new Error('Ungültige Option. Siehe Dokumentation.');
  }
  if (!options.projectId) throw new Error('Eine explizite --project-id ist erforderlich.');
  if (seen.has('--apply') && seen.has('--dry-run')) throw new Error('--apply und --dry-run schließen sich aus.');
  if (options.document && options.collection) throw new Error('--document und --collection schließen sich aus.');
  for (const [value, parity] of [[options.document, 0], [options.collection, 1]]) {
    if (value) {
      const parts = value.split('/');
      if (parts.some((part) => !part || part === '.' || part === '..') || parts.length % 2 !== parity) {
        throw new Error('Ungültiger Firestore-Pfad.');
      }
    }
  }
  return options;
}

function anonymizePath(documentPath, salt) {
  return documentPath.split('/').map((part, index) => {
    if (index % 2 === 0 && knownCollections.has(part)) return part;
    const digest = crypto.createHmac('sha256', salt).update(`${index}:${part}`).digest('hex').slice(0, 10);
    return index % 2 === 0 ? `<collection:${digest}>` : `<id:${digest}>`;
  }).join('/');
}

function inspectDocument(documentPath, data) {
  const parts = documentPath.split('/');
  const root = parts[0];
  const isProfile = (root === 'users' || root === 'profiles') && parts.length === 2;
  const isRoom = root === 'communityRooms' && parts.length === 2;
  const isMessage = parts.some((part, index) => index % 2 === 0 && ['messages', 'conversations', 'chats'].includes(part));
  const findings = [];
  const roomPresentation = isRoom && Object.prototype.hasOwnProperty.call(presentations, parts[1]) ? presentations[parts[1]] : null;
  const add = (field, type, action, occurrence = 1, nested = false, value) => findings.push({
    field, type, action, occurrence, nested, ...(value === undefined ? {} : { value }),
  });

  if (roomPresentation) {
    if (data.name !== roomPresentation.title) add('name', 'Raummetadaten', 'Raumtitel aktualisieren');
    if (data.description !== roomPresentation.description) add('description', 'Raummetadaten', 'Raumbeschreibung aktualisieren');
    if (typeof data.name === 'string' && data.name.trim().toLowerCase() === oldRoomNames[parts[1]].toLowerCase()) {
      add('name', `Alter Standardraum: ${roomPresentation.title}`, 'Raumtitel aktualisieren');
    }
  }

  const walk = (value, depth = 0) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    if (!isPlainMap(value)) return;
    for (const [key, nested] of Object.entries(value)) {
      const normalized = key.toLowerCase();
      if (['chats', 'messages', 'conversations'].includes(normalized)) continue;
      const known = recognizedFields.get(normalized);
      if (known) {
        const isTravel = travelFields.some((field) => field.toLowerCase() === normalized);
        const isLookingFor = ['lookingfor', 'looking_for', 'searchgenders'].includes(normalized);
        const isReviewOnly = normalized === 'radius' || reviewFields.some((field) => field.toLowerCase() === normalized);
        let action = 'Manuell prüfen; keine automatische Änderung';
        if (isProfile && depth === 0 && plannedDeletionFields.has(normalized)) action = 'Mögliche Feldlöschung nach Freigabe und Backup';
        if (isProfile && depth === 0 && isLookingFor) action = 'Nur eindeutig abgeschaffte Werte nach Freigabe entfernen';
        add(known, isTravel ? 'Reiseplanung' : isReviewOnly || isLookingFor ? 'Matchingfeld' : 'Legacy-Feld', action, 1, depth > 0);
        if (isLookingFor && (typeof nested === 'string' || Array.isArray(nested))) {
          for (const entry of Array.isArray(nested) ? nested : [nested]) {
            if (typeof entry !== 'string') {
              add(known, 'Unbekannter Suchwert', 'Manuell prüfen');
            } else if (forbiddenGenderValues.has(entry.trim().toLowerCase())) {
              add(known, 'Abgeschaffter Suchwert',
                isProfile && depth === 0 && key === 'searchGenders' && Array.isArray(nested) && entry.trim().toLowerCase() === 'paare'
                  ? 'Nach Freigabe ausschließlich diesen Suchwert entfernen'
                  : 'Manuell prüfen; nicht im Migrationsplan',
                1, depth > 0, entry.trim().toLowerCase());
            } else if (!validGenderValues.has(entry.trim().toLowerCase())) {
              add(known, 'Unbekannter Suchwert', 'Unverändert lassen und prüfen');
            }
          }
        }
      } else if (legacyMatch.test(key)) {
        add('<weiteres sensibles Feld>', 'Unbekanntes Legacy-Feld', 'Manuell prüfen; keine automatische Änderung');
      }
      if (normalized === 'vacation' || normalized === 'business') {
        const count = Array.isArray(nested) ? nested.length : (nested && typeof nested === 'object' ? 1 : 0);
        if (count) add(normalized, 'Historischer Reiseplan', 'Unverändert lassen; muss überprüft werden', count);
      }
      if (!isMessage && typeof nested === 'string' && ['travelmode', 'mode', 'eventtype'].includes(normalized) && travelValueMatch.test(nested.trim())) {
        add('Reisetyp', 'Historischer Reiseplanwert', 'Unverändert lassen; muss überprüft werden');
      }
      if (isRoom && typeof nested === 'string' && ['name', 'title', 'description'].includes(normalized) && metadataLegacyMatch.test(nested)) {
        add(normalized, 'Alte Raummetadaten', roomPresentation ? 'Präsentation aktualisieren' : 'Manuell prüfen');
      }
      if (root === 'events' && parts.length === 2 && normalized === 'category' && typeof nested === 'string' && metadataLegacyMatch.test(nested)) {
        add('category', 'Alte Eventkategorie', 'Manuell prüfen; keine automatische Änderung');
      }
      if (Array.isArray(nested) || isPlainMap(nested)) walk(nested, depth + 1);
    }
  };
  if (!isMessage) walk(data);
  return findings;
}

function createReport(options) {
  return {
    projectId: options.projectId,
    databaseId: options.databaseId,
    mode: 'dry-run',
    target: process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'remote',
    complete: true,
    checkedDocuments: 0,
    affectedDocuments: 0,
    checkedCollections: emptyCounts(),
    affectedCollections: emptyCounts(),
    legacyFields: emptyCounts(),
    legacyFieldOccurrences: emptyCounts(),
    findings: emptyCounts(),
    nestedFindings: 0,
    examples: [],
    plannedWrites: 0,
    estimatedBatches: 0,
    errors: 0,
    messageContentsInspected: false,
    warnings: ['Nachrichtentexte und private Freitexte werden nicht nach Werten durchsucht.', 'Alle möglichen Änderungen sind nur Vorschläge und noch nicht freigegeben.'],
  };
}

async function runAudit(db, options) {
  const report = createReport(options);
  const salt = crypto.randomBytes(32);
  const planSalt = options.report ? crypto.randomBytes(32).toString('hex') : null;
  if (planSalt) {
    report.planSalt = planSalt;
    report.migrationPlan = [];
    report.planApplicable = false;
  }
  let stopped = false;
  const processDocument = async (ref, descend = true) => {
    if (stopped) return;
    const snapshot = await ref.get();
    if (snapshot.exists) {
      if (report.checkedDocuments >= options.limit) { stopped = true; report.complete = false; return; }
      report.checkedDocuments += 1;
      const pathParts = ref.path.split('/');
      const rawCollection = pathParts[pathParts.length - 2];
      const collection = knownCollections.has(rawCollection) ? rawCollection : '<andere Collection>';
      increment(report.checkedCollections, collection);
      const findings = inspectDocument(ref.path, snapshot.data());
      if (planSalt) {
        const candidate = candidateForSnapshot(ref, snapshot, planSalt);
        if (candidate) report.migrationPlan.push(candidate);
      }
      if (findings.length) {
        report.affectedDocuments += 1;
        increment(report.affectedCollections, collection);
        let proposedWrite = false;
        const documentFields = new Set();
        for (const finding of findings) {
          if (['Legacy-Feld', 'Reiseplanung', 'Matchingfeld'].includes(finding.type) && recognizedFields.has(finding.field.toLowerCase())) {
            documentFields.add(finding.field);
            increment(report.legacyFieldOccurrences, finding.field);
          }
          increment(report.findings, finding.type, finding.occurrence);
          if (finding.nested) report.nestedFindings += finding.occurrence;
          proposedWrite ||= finding.action.startsWith('Mögliche Feldlöschung') || finding.action.startsWith('Raumtitel aktualisieren') || finding.action.startsWith('Raumbeschreibung aktualisieren') || finding.action.startsWith('Nach Freigabe ausschließlich diesen Suchwert entfernen');
          if (report.examples.length < 50) report.examples.push({
            path: anonymizePath(ref.path, salt), field: finding.field, type: finding.type, action: finding.action,
            ...(finding.value === undefined ? {} : { value: finding.value }),
          });
        }
        for (const field of documentFields) increment(report.legacyFields, field);
        if (proposedWrite) report.plannedWrites += 1;
      }
    }
    if (!descend) return;
    const subcollections = await ref.listCollections();
    for (const collection of subcollections) await processCollection(collection);
  };
  const processCollection = async (collection) => {
    if (stopped) return;
    for (const ref of await collection.listDocuments()) {
      try {
        await processDocument(ref);
      } catch {
        report.errors += 1;
        report.complete = false;
        if (report.examples.length < 50) report.examples.push({ path: anonymizePath(ref.path, salt), field: '', type: 'Lesefehler', action: 'Erneut prüfen' });
      }
      if (stopped) break;
    }
  };
  if (options.document) await processDocument(db.doc(options.document), false);
  else if (options.collection) await processCollection(db.collection(options.collection));
  else for (const collection of await db.listCollections()) await processCollection(collection);
  report.estimatedBatches = Math.ceil(report.plannedWrites / 400);
  if (!report.complete) report.warnings.push('Dokumentlimit erreicht: Ergebnisse sind unvollständig.');
  if (planSalt) {
    report.planApplicable = false;
    report.warnings.push('Migration gesperrt: Schutzmaßnahmen und Auditplan sind noch nicht vollständig geprüft und bereitgestellt.');
    report.migrationPlanEntries = report.migrationPlan.length;
    report.plannedWrites = report.migrationPlan.length;
    report.estimatedBatches = Math.ceil(report.plannedWrites / 400);
    report.plannedFieldDeletions = report.migrationPlan
      .filter((entry) => entry.kind === 'profile')
      .reduce((count, entry) => count + entry.fields.length, 0);
    report.plannedRoomMetadataChanges = report.migrationPlan
      .filter((entry) => entry.kind === 'room')
      .reduce((count, entry) => count + entry.fields.length, 0);
    report.plannedSearchGenderUpdates = report.migrationPlan.filter((entry) => entry.genderRemovals.length > 0).length;
  }
  return report;
}

async function main(argv, auditOnly = false) {
  const options = parseArgs(argv);
  console.log(`Projekt: ${options.projectId}\nDatenbank: ${options.databaseId}\nZiel: ${process.env.FIRESTORE_EMULATOR_HOST ? 'Emulator' : 'Remote'}\nModus: ${options.dryRun ? 'DRY-RUN' : 'APPLY'}`);
  if (!auditOnly && (options.projectId !== PROJECT || options.databaseId !== DATABASE)) throw new Error('Projekt oder Datenbank nicht zulässig.');
  let approvedPlan;
  if (!options.dryRun) {
    if (auditOnly) throw new Error('Das Audit ist ausschließlich lesend.');
    assertTarget(options);
    assertMigrationReadiness();
    if (options.document || options.collection || Number.isFinite(options.limit) || options.report) throw new Error('Ein eingeschränkter APPLY-Lauf ist nicht zulässig.');
    approvedPlan = loadApprovedPlan(options.auditReport, options.auditSha256);
  }
  const requireFunctions = createRequire(path.join(__dirname, '../functions/package.json'));
  const { applicationDefault, initializeApp, deleteApp } = requireFunctions('firebase-admin/app');
  const { getFirestore, FieldValue } = requireFunctions('firebase-admin/firestore');
  const app = initializeApp({ projectId: options.projectId, credential: applicationDefault() }, 'legacy-audit');
  try {
    if (!process.env.FIRESTORE_EMULATOR_HOST) await applicationDefault().getAccessToken();
    const db = options.databaseId === '(default)' ? getFirestore(app) : getFirestore(app, options.databaseId);
    if (!options.dryRun) {
      const { getStorage } = requireFunctions('firebase-admin/storage');
      const verify = () => verifyBackup({ options, storage: getStorage(app), getAccessToken: () => applicationDefault().getAccessToken() });
      await verify();
      const written = await applyApprovedPlan({ db, fieldValue: FieldValue, options, plan: approvedPlan, verify });
      console.log(`Aktualisierte Dokumente: ${written}`);
      return;
    }
    const report = await runAudit(db, options);
    const output = JSON.stringify(report, null, 2);
    if (options.report) fs.writeFileSync(options.report, `${output}\n`, { flag: 'wx', mode: 0o600 });
    const { planSalt: unusedSalt, migrationPlan: unusedPlan, ...summary } = report;
    console.log(JSON.stringify(summary, null, 2));
    if (report.errors) process.exitCode = 1;
  } finally {
    await deleteApp(app);
  }
}

module.exports = { anonymizePath, inspectDocument, main, parseArgs, runAudit };
