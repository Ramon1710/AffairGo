import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSwipeDeckProfiles } from '../untils/matchingMap.js';

test('Bereits abgelehnte Profile erscheinen nicht erneut im Swipe-Stapel', () => {
  const profiles = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(buildSwipeDeckProfiles(profiles, ['b']), [{ id: 'a' }]);
});
