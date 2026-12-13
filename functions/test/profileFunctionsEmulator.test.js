const test = require('node:test');
const assert = require('node:assert/strict');

test('Profil-Cloud-Functions bereinigen Anlage und Update alter Clients', async (t) => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    t.skip('Firestore-Emulator erforderlich');
    return;
  }
  const { getApps, initializeApp } = require('firebase-admin/app');
  if (!getApps().length) initializeApp({ projectId: 'affairgo-rules-test' });
  const { getFirestore } = require('firebase-admin/firestore');
  const { finalizeRegistrationProfile, applyUserProfilePatch } = require('../index');
  const db = getFirestore();
  assert.equal(db.projectId, 'affairgo-rules-test');
  const uid = 'profile-functions-regression';
  const auth = { uid };
  await finalizeRegistrationProfile.run({
    auth,
    data: { profile: {
      email: 'test@example.invalid', nickname: 'Test',
      preferences: ['alt'], taboos: ['alt'], penisSize: 'alt', braSize: 'alt',
      radius: 25, verifiedMatchesOnly: true, searchGenders: ['weiblich', 'paare', 'divers'],
      musicDescription: 'Musik', height: '180',
    } },
  });
  const ref = db.collection('users').doc(uid);
  let saved = (await ref.get()).data();
  for (const field of ['preferences', 'taboos', 'penisSize', 'braSize', 'radius', 'verifiedMatchesOnly']) {
    assert.equal(Object.hasOwn(saved, field), false);
  }
  assert.deepEqual(saved.searchGenders, ['weiblich', 'divers']);
  assert.equal(saved.height, '180');
  assert.equal(saved.age, null);
  assert.equal(saved.searchAgeMin, null);
  assert.equal(saved.searchAgeMax, null);
  await applyUserProfilePatch.run({
    auth,
    data: { patch: {
      preferences: ['erneut'], braSize: 'erneut', searchGenders: ['männlich', 'couples'],
      festivalPreferences: ' Konzerte ',
    } },
  });
  saved = (await ref.get()).data();
  assert.equal(Object.hasOwn(saved, 'preferences'), false);
  assert.equal(Object.hasOwn(saved, 'braSize'), false);
  assert.deepEqual(saved.searchGenders, ['männlich']);
  assert.equal(saved.festivalPreferences, 'Konzerte');
});
