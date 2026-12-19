const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// middleware.js is an ES module for Vercel Edge; load it via data URL.
async function loadMiddleware() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'middleware.js'), 'utf8');
  const url = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  return import(url);
}

function basic(user, pass) {
  return 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
}

test('fails closed when DASHBOARD_PASSWORD is not set', async () => {
  delete process.env.DASHBOARD_PASSWORD;
  const { default: middleware } = await loadMiddleware();
  const res = middleware(new Request('https://www.napigation.com/dashboard/'));
  assert.equal(res.status, 503);
});

test('rejects missing and wrong credentials', async () => {
  process.env.DASHBOARD_PASSWORD = 'correct horse';
  const { default: middleware } = await loadMiddleware();
  const anon = middleware(new Request('https://www.napigation.com/dashboard/'));
  assert.equal(anon.status, 401);
  assert.match(anon.headers.get('www-authenticate') || '', /Basic/);
  const wrong = middleware(new Request('https://www.napigation.com/dashboard/', {
    headers: { authorization: basic('dashboard', 'wrong') },
  }));
  assert.equal(wrong.status, 401);
});

test('allows correct credentials and matches dashboard routes only', async () => {
  process.env.DASHBOARD_PASSWORD = 'correct horse';
  const { default: middleware, config } = await loadMiddleware();
  const ok = middleware(new Request('https://www.napigation.com/dashboard/', {
    headers: { authorization: basic('dashboard', 'correct horse') },
  }));
  assert.equal(ok, undefined);
  assert.ok(config.matcher.some((m) => m.includes('/dashboard')));
  assert.ok(config.matcher.some((m) => m.includes('/api/dashboard-config')));
});
