// ─── Data quality: "נתוני אמת" filter ─────────────────────────────────────
// Findings (live data, 2026-12-18): a large share of "devices" are not users.
//  1. 174 devices matching OnePlus + SDK 30 + IL + Hebrew, one active day each,
//     4–8 new ones per 1.3.x test build — הילל confirmed (2026-12-18) this is
//     almost certainly his own test device / emulator reinstalled per build,
//     minting a fresh device_id_anon every time.
//  2. 82 Apple devices (English, US/CN) on unreleased iOS builds = App Store
//     review / TestFlight testers. There is no public iOS release yet.
//  3. Google devices in English from the US, one day, ~no rings = Google Play
//     pre-launch report / Test Lab.
// Effect: of 197 "active" devices in 30 days only ~113 look real; D7 retention
// was 9% overall vs 30% for real devices only. The dashboard therefore shows
// real devices by default; the toggle in the scope bar can include suspects
// or everything. Patterns live ONLY here — adjust in one place.
//
// Classification is per device, from its full device_daily_active profile
// (manufacturer, android_version/SDK, country, language, active days,
// versions) plus whether it ever rang. Note: "OnePlus" alone is NOT a bot
// signal — real OnePlus users exist. Only the full pattern is suspect.
const DATA_QUALITY_PATTERNS = {
  // Owner's test device / emulator (confirmed by הילל, 2026-12-18).
  ownerTestDevice: { manufacturer: 'oneplus', androidSdk: '30', country: 'IL', maxActiveDays: 1 },
  // Google Play pre-launch / Test Lab style devices.
  storeTestDevice: { manufacturer: 'google', languagePrefix: 'en', maxActiveDays: 1 },
  homeCountry: 'IL',
  // No public iOS release yet — every Apple device is a tester. Flip this
  // (and revisit the country rule) when iOS launches publicly.
  iosPubliclyReleased: false,
};

let DATA_QUALITY_MODE = 'real'; // 'real' | 'real+suspect' | 'all'
let DEVICE_CLASSIFICATION = null; // Map device_id_anon -> 'real'|'suspect'|'nonuser'
let DATA_QUALITY_STATS = null; // counts for the selected period, for the UI note

function dqNorm(v) { return String(v ?? '').trim().toLowerCase(); }
function dqSdk(v) {
  const m = String(v ?? '').match(/\d+/);
  return m ? m[0] : '';
}

// profile: { manufacturers:Set, androidSdks:Set, countries:Set, languages:Set,
//            activeDays:number, hasRing:boolean|null }
function classifyDevice(profile) {
  const p = DATA_QUALITY_PATTERNS;
  const manufacturers = profile.manufacturers || new Set();
  const countries = profile.countries || new Set();
  const languages = profile.languages || new Set();
  const sdks = profile.androidSdks || new Set();

  // ── Certain non-user ──
  if (!p.iosPubliclyReleased && manufacturers.has('apple')) return 'nonuser';
  const knownCountries = [...countries].filter(Boolean);
  if (knownCountries.length && !knownCountries.includes(p.homeCountry.toLowerCase())) return 'nonuser';

  // ── Suspect test/QA ──
  const t = p.ownerTestDevice;
  if (manufacturers.has(t.manufacturer)
      && sdks.has(t.androidSdk)
      && countries.has(t.country.toLowerCase())
      && profile.activeDays <= t.maxActiveDays) return 'suspect';

  const g = p.storeTestDevice;
  const english = [...languages].some(l => l.startsWith(g.languagePrefix));
  if (manufacturers.has(g.manufacturer)
      && english
      && profile.activeDays <= g.maxActiveDays
      && profile.hasRing !== true) return 'suspect';

  // ── Real (incl. empty country/language on old rows, typical IL OEMs) ──
  return 'real';
}

function buildDeviceProfiles(dailyRows, ringDeviceIds) {
  const profiles = new Map();
  (dailyRows || []).forEach(r => {
    if (!r.device_id_anon) return;
    let prof = profiles.get(r.device_id_anon);
    if (!prof) {
      prof = {
        manufacturers: new Set(), androidSdks: new Set(), countries: new Set(),
        languages: new Set(), versions: new Set(), dates: new Set(),
        hasRing: ringDeviceIds ? ringDeviceIds.has(r.device_id_anon) : null,
      };
      profiles.set(r.device_id_anon, prof);
    }
    if (r.manufacturer) prof.manufacturers.add(dqNorm(r.manufacturer));
    const sdk = dqSdk(r.android_version);
    if (sdk) prof.androidSdks.add(sdk);
    if (r.country_code) prof.countries.add(dqNorm(r.country_code));
    if (r.language_code) prof.languages.add(dqNorm(r.language_code));
    if (r.app_version) prof.versions.add(String(r.app_version));
    if (r.event_date) prof.dates.add(r.event_date);
  });
  profiles.forEach(prof => { prof.activeDays = prof.dates.size; });
  return profiles;
}

function classifyDevices(dailyRows, ringDeviceIds) {
  const profiles = buildDeviceProfiles(dailyRows, ringDeviceIds);
  const map = new Map();
  profiles.forEach((prof, id) => map.set(id, classifyDevice(prof)));
  return map;
}

function isDeviceAllowedByDataQuality(deviceId) {
  if (DATA_QUALITY_MODE === 'all' || !DEVICE_CLASSIFICATION) return true;
  const cls = DEVICE_CLASSIFICATION.get(deviceId);
  if (!cls) return true; // unknown device (no daily-active row): keep, don't guess
  if (cls === 'real') return true;
  if (cls === 'suspect') return DATA_QUALITY_MODE === 'real+suspect';
  return false; // nonuser
}

// Filter rows carrying device_id_anon. Rows without a device id pass through
// (aggregates are handled by rebuilding from per-device events — see helpers).
function applyDataQualityFilter(rows) {
  if (!Array.isArray(rows) || DATA_QUALITY_MODE === 'all' || !DEVICE_CLASSIFICATION) return rows;
  return rows.filter(r => !r || !r.device_id_anon || isDeviceAllowedByDataQuality(r.device_id_anon));
}

function dataQualityStatsForPeriod(dailyRows, sinceDate, endDate) {
  const seen = { real: new Set(), suspect: new Set(), nonuser: new Set() };
  (dailyRows || []).forEach(r => {
    if (!r.device_id_anon || !r.event_date) return;
    if (sinceDate && r.event_date < sinceDate) return;
    if (endDate && r.event_date > endDate) return;
    const cls = DEVICE_CLASSIFICATION?.get(r.device_id_anon) || 'real';
    seen[cls].add(r.device_id_anon);
  });
  return { real: seen.real.size, suspect: seen.suspect.size, nonuser: seen.nonuser.size };
}

// Load full-history profiles and classify. Ring evidence comes from the
// cached global session history (outcome 'triggered').
async function refreshDataQuality(baseClient, sinceDate, endDate) {
  const { data, error } = await fetchAllRows(() => baseClient
    .from('device_daily_active')
    .select('device_id_anon, manufacturer, android_version, country_code, language_code, app_version, event_date')
    .gte('event_date', DATA_START_DATE));
  if (error || !data) {
    console.error('data-quality profile load error:', error);
    DEVICE_CLASSIFICATION = null;
    DATA_QUALITY_STATS = null;
    renderDataQualityTabs();
    return;
  }
  let ringDeviceIds = null;
  try {
    const history = await loadGlobalAlarmSessionHistory(baseClient);
    ringDeviceIds = new Set(
      history.sessions.filter(s => s.outcome === 'triggered').map(s => s.device_id_anon));
  } catch (e) {
    console.warn('data-quality: ring evidence unavailable, classifying without it', e);
  }
  DEVICE_CLASSIFICATION = classifyDevices(data, ringDeviceIds);
  DATA_QUALITY_STATS = dataQualityStatsForPeriod(data, sinceDate, endDate);
  renderDataQualityTabs();
}

function getDataQualityScopeLabel() {
  if (DATA_QUALITY_MODE === 'all') return 'כל המכשירים (כולל בדיקות)';
  if (DATA_QUALITY_MODE === 'real+suspect') return 'אמיתיים + חשודים';
  return 'נתוני אמת בלבד';
}

function renderDataQualityTabs() {
  const container = document.getElementById('data-quality-tabs');
  if (container) {
    const items = [
      ['real', 'נתוני אמת'],
      ['real+suspect', 'כולל חשודים'],
      ['all', 'הכול'],
    ];
    container.innerHTML = items.map(([mode, label]) =>
      `<button class="version-tab ${mode === DATA_QUALITY_MODE ? 'active' : ''}" data-dq="${mode}" onclick="setDataQualityMode('${mode}')">${label}</button>`
    ).join('');
  }
  const note = document.getElementById('data-quality-note');
  if (note) {
    if (!DATA_QUALITY_STATS) {
      note.textContent = '⚠️ סינון נתוני־אמת לא נטען — מוצגים כל המכשירים';
    } else {
      const s = DATA_QUALITY_STATS;
      const removed = DATA_QUALITY_MODE === 'real' ? s.suspect + s.nonuser
        : DATA_QUALITY_MODE === 'real+suspect' ? s.nonuser : 0;
      note.textContent = `בתקופה: ${s.real} מכשירים אמיתיים · ${s.suspect} חשודי בדיקה · ${s.nonuser} לא־משתמשים (בודקי חנויות/חו״ל)`
        + (removed ? ` · סוננו ${removed}` : ' · לא סונן כלום')
        + ' · הכנסות, נתוני חנות ומפות חום אינם ניתנים לסינון לפי מכשיר ומוצגים כמות שהם';
    }
  }
}

async function setDataQualityMode(mode) {
  if (mode === DATA_QUALITY_MODE) return;
  DATA_QUALITY_MODE = mode;
  renderDataQualityTabs();
  updateFeatureEventScopeWarnings();
  await loadAll();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DATA_QUALITY_PATTERNS, classifyDevice, buildDeviceProfiles, classifyDevices };
}
