const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// helpers.js touches document only behind a typeof guard for tab navigation.
const ctx = vm.createContext({ document: undefined, console });
vm.runInContext(read('dashboard/js/helpers.js'), ctx);
const H = ctx.module?.exports || vm.runInContext(
  '({ isDefiniteSilentFailure, isZombieOrUnverifiedSilent, formatKm, toggleOffEventsPerCreation })', ctx);

const sess = (outcome, hours, props = {}) => ({
  outcome,
  started_at: '2026-12-01T00:00:00Z',
  ended_at: new Date(Date.parse('2026-12-01T00:00:00Z') + hours * 3600000).toISOString(),
  props,
});

test('app_killed 12h+ is zombie/unverified everywhere, never definite silent', () => {
  const zombie = sess('app_killed', 13, { distance_km: 5 });
  assert.equal(H.isDefiniteSilentFailure(zombie), false);
  assert.equal(H.isZombieOrUnverifiedSilent(zombie), true);
});

test('app_killed with movement under 12h is a definite silent failure', () => {
  const kill = sess('app_killed', 1, { distance_km: 5 });
  assert.equal(H.isDefiniteSilentFailure(kill), true);
  assert.equal(H.isZombieOrUnverifiedSilent(kill), false);
});

test('app_killed without movement evidence is unverified, not definite', () => {
  const abandoned = sess('app_killed', 0.05, {});
  assert.equal(H.isDefiniteSilentFailure(abandoned), false);
  assert.equal(H.isZombieOrUnverifiedSilent(abandoned), true);
});

test('stale_tracking splits at 12h; open_stale is unverified', () => {
  assert.equal(H.isDefiniteSilentFailure(sess('stale_tracking', 2)), true);
  assert.equal(H.isDefiniteSilentFailure(sess('stale_tracking', 24)), false);
  assert.equal(H.isZombieOrUnverifiedSilent(sess('stale_tracking', 24)), true);
  assert.equal(H.isDefiniteSilentFailure(sess('open_stale', 24)), false);
  assert.equal(H.isZombieOrUnverifiedSilent(sess('open_stale', 24)), true);
});

test('formatKm never produces NaN', () => {
  assert.equal(H.formatKm(1.234), '1.23 ק"מ');
  assert.equal(H.formatKm(-0.5, true), '-0.50 ק"מ');
  assert.equal(H.formatKm(0.5, true), '+0.50 ק"מ');
  assert.equal(H.formatKm(null), '—');
  assert.equal(H.formatKm(undefined), '—');
  assert.ok(!H.formatKm(NaN).includes('NaN'));
});

test('toggle-off ratio is events per creation, not a capped percent', () => {
  assert.equal(H.toggleOffEventsPerCreation(90, 10), 9); // was rendered as 900%
  assert.equal(H.toggleOffEventsPerCreation(5, 0), null);
});

test('no loader/chart hardcodes a 30-day title for the selected period', () => {
  for (const f of ['dashboard/js/alarms.js', 'dashboard/js/behavior.js', 'dashboard/js/engagement.js']) {
    assert.ok(!read(f).includes('(30 יום)'), f);
    assert.ok(!read(f).includes('ב-30 יום'), f);
  }
  const html = read('dashboard/index.html');
  // Only the truly-trailing-30 revenue labels may say 30 יום (4 of them).
  assert.equal((html.match(/30 יום/g) || []).length, 11); // all on truly-trailing-30 revenue KPIs
  assert.ok(html.includes('period-label'));
});

test('revenue last-30 is a real trailing window with an honest empty state', () => {
  const rev = read('dashboard/js/revenue.js');
  assert.ok(rev.includes('const since30 = dateNDaysAgo(30);'));
  assert.ok(!rev.includes('const since30 = DATA_START_DATE;'));
  assert.ok(rev.includes('showRevenueEmpty'));
});

test('store metrics label freshness/staleness per metric', () => {
  const b = read('dashboard/js/behavior.js');
  assert.ok(b.includes('freshnessSub'));
  assert.ok(b.includes('נתוני חנות מיושנים'));
  assert.ok(b.includes('rpcStoreMetrics(sb, DATA_START_DATE'));
});

test('delete-account pages exist in English and Hebrew with contact + subscription note', () => {
  for (const f of ['delete-account.html', 'he/delete-account.html']) {
    const html = read(f);
    assert.ok(html.includes('me.kum.support@gmail.com'), f);
    assert.ok(html.includes('Google Play'), f);
    assert.ok(/Android|אנדרואיד/.test(html) && html.includes('iOS'), f);
  }
  assert.ok(read('privacy.html').includes('delete-account.html'));
  assert.ok(read('he/privacy.html').includes('delete-account.html'));
  assert.ok(read('sitemap.xml').includes('delete-account'));
});
