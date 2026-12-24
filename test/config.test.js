import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, normalizeUrl } from '../src/config.js';

test('the address: port 8000 by default, a scheme keeps it as typed', () => {
  assert.equal(normalizeUrl('192.0.2.20'), 'http://192.0.2.20:8000');
  assert.equal(normalizeUrl(' cnc.local:8080/ '), 'http://cnc.local:8080');
  assert.equal(normalizeUrl('http://192.0.2.20'), 'http://192.0.2.20');
  assert.equal(normalizeUrl('https://shop.example/cncjs/'), 'https://shop.example/cncjs');
  assert.equal(normalizeUrl('[2001:db8::20]'), 'http://[2001:db8::20]:8000');
  for (const bad of ['', '   ', 'ftp://cnc', 'http://user:pw@cnc', 'http://cnc/?a=1', 42, null]) {
    assert.equal(normalizeUrl(bad), null, String(bad));
  }
});

test('the configuration: defaults, booleans, language', () => {
  assert.deepEqual(normalizeConfig(), {
    url: null,
    invalidUrl: false,
    username: '',
    password: '',
    allowControl: false,
    language: 'fr',
  });
  const config = normalizeConfig({
    url: 'cnc',
    username: ' shop ',
    password: ' p ',
    allow_control: 'true',
    language: 'de',
  });
  assert.equal(config.url, 'http://cnc:8000');
  assert.equal(config.username, 'shop');
  assert.equal(config.password, ' p ', 'a password is kept as typed');
  assert.equal(config.allowControl, true);
  assert.equal(config.language, 'de');
  assert.equal(normalizeConfig({ url: 'ftp://x' }).invalidUrl, true);
  assert.equal(normalizeConfig({ language: 'it' }).language, DEFAULT_CONFIG.language);
});
