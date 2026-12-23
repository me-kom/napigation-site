const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('no Basic Auth middleware gates the dashboard', () => {
  assert.equal(fs.existsSync(path.join(root, 'middleware.js')), false);
});

test('dashboard login page and runtime config are noindex', () => {
  const authHtml = fs.readFileSync(path.join(root, 'dashboard', 'auth.html'), 'utf8');
  assert.match(authHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
  const configApi = fs.readFileSync(path.join(root, 'api', 'dashboard-config.js'), 'utf8');
  assert.match(configApi, /X-Robots-Tag', 'noindex, nofollow'/);
});

test('sole gate is Supabase Auth approved-user check', () => {
  const authJs = fs.readFileSync(path.join(root, 'dashboard', 'js', 'auth.js'), 'utf8');
  assert.match(authJs, /signInWithPassword/);
  assert.match(authJs, /dashboard_access_allowed/);
  assert.doesNotMatch(authJs, /localStorage/);
});
