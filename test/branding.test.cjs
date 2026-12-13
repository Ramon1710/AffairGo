const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'assets/branding/lautverbunden');
const readPng = (name) => PNG.sync.read(fs.readFileSync(path.join(assets, name)));
const pixel = (image, x, y) => Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));

test('Originalkopie ist unverändert und die dunkle Wortmarke ist hell', () => {
  assert.deepEqual(fs.readFileSync(path.join(assets, 'source/Log_LV.png')), fs.readFileSync(path.join(root, 'Log_LV.png')));
  const light = readPng('logo-horizontal-light.png');
  const dark = readPng('logo-horizontal-dark.png');
  assert.ok(pixel(light, 630, 200).slice(0, 3).every((channel) => channel < 20));
  assert.ok(pixel(light, 630, 200)[3] > 240);
  assert.deepEqual(pixel(dark, 630, 200).slice(0, 3), [245, 247, 250]);
  assert.deepEqual(pixel(dark, 100, 100), pixel(light, 100, 100));
});

test('App- und Adaptive-Icon sind quadratisch und haben einen sicheren Rand', () => {
  for (const name of ['app-icon.png', 'adaptive-icon.png']) {
    const image = readPng(name);
    assert.equal(image.width, 1024);
    assert.equal(image.height, 1024);
    const center = pixel(image, 512, 512);
    assert.notDeepEqual(pixel(image, 0, 0), center);
  }
  assert.equal(pixel(readPng('adaptive-icon.png'), 0, 0)[3], 0);
});
