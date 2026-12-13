import assert from 'node:assert/strict';
import test from 'node:test';

import { formatRadiusKm, getAllowedRadiusOptions, getDefaultRadiusKm, normalizeRadiusKm } from '../untils/radius.js';

test('gespeicherte Radiuswerte bleiben erhalten und werden nicht auf 25 km zurueckgesetzt', () => {
  assert.equal(normalizeRadiusKm(50), 50);
  assert.equal(normalizeRadiusKm(100), 100);
  assert.equal(normalizeRadiusKm(25), 25);
});

test('Standardwert wird nur bei wirklich fehlendem oder ungueltigem Radius verwendet', () => {
  const defaultRadius = getDefaultRadiusKm();

  assert.equal(normalizeRadiusKm(undefined), defaultRadius);
  assert.equal(normalizeRadiusKm(null), defaultRadius);
  assert.equal(normalizeRadiusKm('ungueltig'), defaultRadius);
});

test('ungueltige Radiuswerte werden sicher auf erlaubte Optionen normalisiert', () => {
  assert.equal(normalizeRadiusKm(21), 25);
  assert.equal(normalizeRadiusKm(151), 150);
  assert.equal(normalizeRadiusKm(5), 5);
  assert.equal(normalizeRadiusKm(150), 150);
});

test('Entfernungsfilter für Veranstaltungen wird einheitlich formatiert', () => {
  assert.equal(formatRadiusKm(50), '50 km');
  assert.equal(formatRadiusKm(25), '25 km');
  assert.deepEqual(getAllowedRadiusOptions(), [5, 10, 20, 25, 50, 100, 150]);
});