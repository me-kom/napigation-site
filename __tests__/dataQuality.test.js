const assert = require('node:assert/strict');
const { test } = require('node:test');
const { classifyDevice, classifyDevices } = require('../dashboard/js/data-quality.js');

const profile = (over = {}) => ({
  manufacturers: new Set(['samsung']),
  androidSdks: new Set(['34']),
  countries: new Set(['il']),
  languages: new Set(['he']),
  activeDays: 5,
  hasRing: true,
  ...over,
});

test('typical Israeli user is real', () => {
  assert.equal(classifyDevice(profile()), 'real');
});

test('empty country/language on old rows stays real', () => {
  assert.equal(classifyDevice(profile({ countries: new Set(), languages: new Set() })), 'real');
});

test('Apple device is a non-user while iOS is unreleased', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['apple']), countries: new Set(['us']), languages: new Set(['en']),
  })), 'nonuser');
});

test('non-IL country is a non-user', () => {
  assert.equal(classifyDevice(profile({ countries: new Set(['us']) })), 'nonuser');
});

test('mixed IL + abroad stays real (travel)', () => {
  assert.equal(classifyDevice(profile({ countries: new Set(['il', 'us']) })), 'real');
});

test('owner test-device pattern is suspect', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['oneplus']), androidSdks: new Set(['30']), activeDays: 1, hasRing: false,
  })), 'suspect');
});

test('OnePlus alone is not suspect: multi-day OnePlus user is real', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['oneplus']), androidSdks: new Set(['30']), activeDays: 12,
  })), 'real');
});

test('OnePlus on another SDK, one day, is real', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['oneplus']), androidSdks: new Set(['34']), activeDays: 1,
  })), 'real');
});

test('Google + English + one day + no ring is suspect', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['google']), languages: new Set(['en-us']), activeDays: 1, hasRing: false,
  })), 'suspect');
});

test('Google + English but rang is real', () => {
  assert.equal(classifyDevice(profile({
    manufacturers: new Set(['google']), languages: new Set(['en']), activeDays: 1, hasRing: true,
  })), 'real');
});

test('classifyDevices builds profiles from daily rows', () => {
  const rows = [
    { device_id_anon: 'qa', manufacturer: 'OnePlus', android_version: '30', country_code: 'IL', language_code: 'he', app_version: '1.3.36', event_date: '2026-12-17' },
    { device_id_anon: 'real', manufacturer: 'Samsung', android_version: '34', country_code: 'IL', language_code: 'he', app_version: '1.3.21', event_date: '2026-12-17' },
    { device_id_anon: 'real', manufacturer: 'Samsung', android_version: '34', country_code: 'IL', language_code: 'he', app_version: '1.3.21', event_date: '2026-12-18' },
    { device_id_anon: 'ios', manufacturer: 'Apple', android_version: null, country_code: 'US', language_code: 'en', app_version: '1.3.36', event_date: '2026-12-17' },
  ];
  const map = classifyDevices(rows, new Set(['real']));
  assert.equal(map.get('qa'), 'suspect');
  assert.equal(map.get('real'), 'real');
  assert.equal(map.get('ios'), 'nonuser');
});
