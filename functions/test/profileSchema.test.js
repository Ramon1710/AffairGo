const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeProfileForPersistence } = require('../profileSchema');

test('Bereinigt ein altes Profil ohne Übernahme alter Inhalte', () => {
  const original = {
    preferences: ['alt'],
    taboos: ['alt'],
    penisSize: 'alt',
    braSize: 'alt',
    verifiedMatchesOnly: true,
    radius: 25,
    musicDescription: '  Musik  ',
    festivalPreferences: null,
    festivalNoGos: '  Menschenmengen  ',
    height: '180',
    hairColor: 'Braun',
    searchGenders: ['weiblich', 'Paare', 'paar', 'pair', 'pairs', 'couple', 'couples', 'divers'],
  };
  assert.deepEqual(sanitizeProfileForPersistence(original), {
    musicDescription: 'Musik',
    festivalPreferences: '',
    festivalNoGos: 'Menschenmengen',
    height: '180',
    hairColor: 'Braun',
    searchGenders: ['weiblich', 'divers'],
  });
  assert.equal(original.preferences[0], 'alt');
  assert.equal(original.searchGenders.length, 8);
});

test('Leere Suchlisten und partielle Updates bleiben erhalten', () => {
  assert.deepEqual(sanitizeProfileForPersistence({ searchGenders: ['paare'] }), { searchGenders: [] });
  assert.deepEqual(sanitizeProfileForPersistence({ city: 'Köln' }), { city: 'Köln' });
});

test('Unbekannte oder ungültige Werte werden nicht stillschweigend umgedeutet', () => {
  assert.throws(() => sanitizeProfileForPersistence({ searchGenders: ['unbekannt'] }), /Unbekannter/);
  assert.throws(() => sanitizeProfileForPersistence({ searchGenders: 'weiblich' }), /Liste/);
  assert.throws(() => sanitizeProfileForPersistence({ musicDescription: [] }), /Text/);
});
