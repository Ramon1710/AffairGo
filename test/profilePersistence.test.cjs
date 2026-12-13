const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { sanitizeProfileForPersistence } = require('../functions/profileSchema');

const source = (file) => readFileSync(path.join(__dirname, '..', file), 'utf8');

test('Registrierung, Onboarding und Profilbearbeitung verwenden den bereinigten Profilpfad', () => {
  const registration = source('screens/RegisterScreen.js');
  const onboarding = source('screens/OnboardingScreen.js');
  const profile = source('screens/ProfilScreen.js');
  const context = source('context/AffairGoContext.js');
  const provider = source('constants/profilePersistenceProvider.js');

  assert.match(registration, /const submitPayload = sanitizeProfileForPersistence\(/);
  assert.match(onboarding, /completeOnboarding\(\{ musicDescription, festivalPreferences, festivalNoGos, searchGenders \}\)/);
  assert.match(profile, /updateCurrentUser\(draft\)/);
  assert.match(context, /const nextPatch = sanitizeProfileForPersistence\(patch\)/);
  assert.match(context, /const persistCurrentUserPatch = async \(patch\) => \{\s*patch = sanitizeProfileForPersistence\(patch\)/);
  assert.match(context, /return sanitizeProfileForPersistence\(\{\s*\.\.\.sanitized/);
  assert.match(provider, /profile: sanitizeProfileForPersistence\(profile\)/);
  assert.match(provider, /patch: sanitizeProfileForPersistence\(patch\)/);
  for (const screen of [registration, onboarding, profile]) {
    assert.doesNotMatch(screen, /(?:profile|form|currentUser)\.(?:preferences|taboos|penisSize|braSize)/);
  }
});

test('Wiederhergestellte Altdaten erzeugen keine Legacy-Felder oder neuen Inhalte', () => {
  const context = source('context/AffairGoContext.js');
  assert.match(context, /profile: sanitizeProfileForPersistence\(parsedValue\.profile\)/);
  assert.match(context, /return sanitizeProfileForPersistence\(parsedValue\.payload\)/);
  const restored = sanitizeProfileForPersistence({
    preferences: ['alt'], taboos: ['alt'], penisSize: 'alt', braSize: 'alt',
    searchGenders: ['weiblich', 'paare'], musicDescription: '',
  });
  assert.deepEqual(restored, { searchGenders: ['weiblich'], musicDescription: '' });
});
