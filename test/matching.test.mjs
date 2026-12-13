import assert from 'node:assert/strict';
import test from 'node:test';
import { getMatchEligibility, isAllowedMatchedProfile } from '../untils/matching.js';

const source = { id: 'a', age: 30, searchAgeMin: 25, searchAgeMax: 40, gender: 'männlich', searchGenders: ['weiblich'] };
const target = { id: 'b', age: 40, searchAgeMin: 30, searchAgeMax: 40, gender: 'weiblich', searchGenders: ['männlich'] };

test('Gegenseitige Altersgrenzen einschließlich Randwerten und Geschlechter passen', () => {
  const result = getMatchEligibility(source, target);
  assert.equal(result.isEligible, true);
  assert.equal(result.ageCompatible, true);
  assert.equal(result.genderCompatible, true);
});

test('Abweichendes oder fehlendes Alter und unpassende Suchgeschlechter schließen ein Match aus', () => {
  assert.equal(getMatchEligibility(source, { ...target, age: 41 }).isEligible, false);
  assert.equal(getMatchEligibility(source, { ...target, searchAgeMin: '' }).isEligible, false);
  assert.equal(getMatchEligibility(source, { ...target, searchGenders: ['divers'] }).isEligible, false);
  assert.equal(getMatchEligibility(source, { ...target, gender: 'paare' }).isEligible, false);
  assert.equal(getMatchEligibility({ ...source, searchGenders: ['paare'] }, target).isEligible, false);
});

test('Verifizierung, Standort, Körperdaten und alte Inhalte beeinflussen Matching nicht', () => {
  const changed = {
    ...target, verified: false, radius: 1, distanceKm: 10000, height: '1 cm',
    figure: 'anders', hairColor: 'anders', eyeColor: 'anders', skinType: 'anders',
    preferences: ['alt'], taboos: ['alt'], braSize: 'alt', penisSize: 'alt', online: false,
  };
  assert.deepEqual(getMatchEligibility(source, changed), getMatchEligibility(source, target));
});

test('Blockierungen bleiben unabhängig vom Matching wirksam', () => {
  assert.equal(isAllowedMatchedProfile({ ...source, dismissedProfileIds: ['b'] }, target), false);
  assert.equal(isAllowedMatchedProfile(source, { ...target, dismissedProfileIds: ['a'] }), false);
  assert.equal(isAllowedMatchedProfile(source, target), true);
});
