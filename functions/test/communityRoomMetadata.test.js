const test = require('node:test');
const assert = require('node:assert/strict');
const presentations = require('../communityRoomPresentation.json');
const { getMetadataPatch } = require('../migrateCommunityRoomMetadata');

test('Migration ändert ausschließlich Raumname und Beschreibung und ist idempotent', () => {
  for (const [id, presentation] of Object.entries(presentations)) {
    const oldRoom = { name: 'Alter Raumname', description: 'Alter Beschreibungstext', ownerId: 'owner', updatedAt: 'original' };
    const patch = getMetadataPatch(id, oldRoom);
    assert.deepEqual(patch, { name: presentation.title, description: presentation.description });
    assert.deepEqual(getMetadataPatch(id, { ...oldRoom, ...patch }), {});
  }
  assert.throws(() => getMetadataPatch('unbekannt', {}), /Unbekannter/);
});
