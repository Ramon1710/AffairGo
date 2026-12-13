const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const presentations = require('../functions/communityRoomPresentation.json');
const { getCommunityRoomPresentation, normalizeCommunityRoom } = require('../untils/communityChat');

test('Starträume verwenden die vereinbarten sichtbaren Namen und Beschreibungen', () => {
  assert.deepEqual(Object.values(presentations), [
    { title: 'Kennenlernen', description: 'Lerne andere Musikfans kennen, tausche dich aus und finde Menschen für gemeinsame Konzerte und Festivals.' },
    { title: 'Festival', description: 'Tausche dich über Festivals aus, finde Mitreisende, verabrede Treffpunkte und teile deine Festivalerlebnisse.' },
    { title: 'Konzert', description: 'Finde andere Konzertbesucher, tausche dich über kommende Shows aus und verabrede dich vor Ort.' },
  ]);
});

test('Bekannte Raum-IDs übersteuern alte Firestore-Daten und erneut geladene Cachewerte', () => {
  for (const [id, expected] of Object.entries(presentations)) {
    const stored = { id: 'abweichende-gespeicherte-id', slug: id, name: 'Alter Titel', description: 'Alter Text', eventTitle: 'Alter Eventtitel', type: 'EVENT', active: true };
    const fresh = normalizeCommunityRoom(stored, id);
    const cached = normalizeCommunityRoom({ ...fresh, name: 'Alter Titel', description: 'Alter Text' }, id);
    for (const room of [fresh, cached]) {
      assert.equal(room.id, id);
      assert.equal(room.displayName, expected.title);
      assert.equal(room.name, expected.title);
      assert.equal(room.description, expected.description);
      assert.notEqual(room.displayName, id);
    }
    assert.equal(getCommunityRoomPresentation({}, id).title, expected.title);
  }
});

test('Die geänderten systemeigenen Raum- und Eventtexte enthalten keine alten Kategorien', () => {
  const forbidden = /sex[\s-]*treffen|swinger|sex\s+und\s+fantasien|kennenlernen\s+und\s+flirten/iu;
  for (const presentation of Object.values(presentations)) {
    assert.doesNotMatch(`${presentation.title} ${presentation.description}`, forbidden);
  }
  for (const file of ['screens/EventScreen.js', 'screens/ExploreScreen.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), forbidden);
  }
});

test('Unbekannte Raum-IDs und Slugs werden nicht als Ersatznamen gerendert', () => {
  assert.equal(normalizeCommunityRoom({ id: 'raum-id', name: 'raum-id' }).displayName, 'Community-Raum');
  assert.equal(normalizeCommunityRoom({ id: 'raum-id', name: 'alter-slug', slug: 'alter-slug' }).displayName, 'Community-Raum');
  assert.equal(normalizeCommunityRoom({ id: 'raum-id', name: 'Musikfreunde' }).displayName, 'Musikfreunde');
});

test('Raumübersicht, Chat und Moderation zeigen nur die normalisierte Präsentation', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const overview = read('screens/CommunityScreen.js');
  const chat = read('screens/CommunityRoomScreen.js');
  const moderation = read('screens/CommunityModerationScreen.js');
  assert.match(overview, /room\.displayName/);
  assert.match(overview, /lastVisitedRoom\.displayName/);
  assert.match(chat, /room\?\.displayName/);
  assert.match(moderation, /getCommunityRoomPresentation\(reportRoom \|\| \{\}, report\.roomId\)/);
  assert.doesNotMatch(moderation, /\{room\.slug\}/);
});
