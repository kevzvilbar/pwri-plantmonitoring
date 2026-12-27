import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';

const outDir = 'node_modules/.pwri-pilot';
Object.assign(process.env, {
  PWRI_LOCAL_PILOT: '1',
  E2E_ROOT_BASE: '1',
  VITE_SUPABASE_URL: 'https://pilot.invalid',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'fixture-only',
});
const options = { build: { outDir }, logLevel: 'error' };
if (!process.argv.includes('--reuse')) await build(options);
const assets = outDir + '/assets/';
const bytes = readdirSync(assets)
  .filter((f) => f.endsWith('.js'))
  .reduce((n, f) => n + statSync(assets + f).size, 0);
console.log('JS assets (bytes)', bytes);
const server = await preview({ ...options, preview: { host: '127.0.0.1', port: 0, open: false } });
const origin = new URL(server.resolvedUrls.local[0]).origin;
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'operator@example.invalid',
  aud: 'authenticated',
  app_metadata: {},
  user_metadata: {},
};
const plant = { id: '22222222-2222-4222-8222-222222222222', name: 'Pilot station', status: 'Active' };
const train = {
  id: '33333333-3333-4333-8333-333333333333',
  plant_id: plant.id,
  train_number: 1,
  name: 'Pilot RO',
  status: 'Running',
};
const profile = {
  ...user,
  first_name: 'Test',
  last_name: 'Operator',
  username: 'operator',
  confirmed: true,
  status: 'Active',
  profile_complete: true,
  plant_assignments: [plant.id],
};
const tables = {
  ro_train_readings: [6, 14, 22].map((hour) => ({
    train_id: train.id,
    plant_id: plant.id,
    reading_datetime: '2026-10-06T' + String(hour).padStart(2, '0') + ':10:00+08:00',
    feed_flow: 10,
    permeate_flow: 8,
  })),
  user_profiles: [profile],
  user_roles: [{ user_id: user.id, role: 'Operator' }],
  plants: [plant],
  ro_trains: [train],
};
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({
    serviceWorkers: 'block',
    timezoneId: 'UTC',
    viewport: { width: 390, height: 844 },
  });
  const errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(
    (u) =>
      localStorage.setItem(
        'sb-pilot-auth-token',
        JSON.stringify({
          user: u,
          access_token:
            'eyJhbGciOiJIUzI1NiJ9.' +
            btoa(JSON.stringify({ exp: 2100000000, sub: u.id })).replace(/=/g, '') +
            '.YWJj',
          token_type: 'bearer',
          refresh_token: 'fixture',
          expires_at: 2100000000,
        }),
      ),
    user,
  );
  let requests = 0;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    requests++;
    if (url.origin === origin) {
      if (!route.request().isNavigationRequest()) return route.continue();
      const response = await route.fetch({ maxRedirects: 0 });
      return route.fulfill({
        response,
        body: (await response.text()).replace(
          "connect-src 'self'",
          "connect-src 'self' https://pilot.invalid",
        ),
      });
    }
    if (url.origin !== 'https://pilot.invalid') return route.abort();
    const key = url.pathname.split('/').pop();
    const rows = (tables[key] ?? []).filter((row) =>
      url.searchParams.getAll('reading_datetime').every((filter) => {
        const timestamp = Date.parse(row.reading_datetime);
        const bound = Date.parse(filter.slice(filter.indexOf('.') + 1));
        return filter.startsWith('gte.')
          ? timestamp >= bound
          : filter.startsWith('lt.')
            ? timestamp < bound
            : true;
      }),
    );
    if (url.searchParams.get('order')?.startsWith('reading_datetime.desc')) rows.reverse();
    if (url.searchParams.get('limit') === '1') rows.splice(1);
    const single = route.request().headers().accept?.includes('vnd.pgrst.object');
    return route.fulfill({
      json: key === 'user' ? user : single ? (rows[0] ?? null) : rows,
      headers: { 'access-control-allow-origin': '*', 'content-range': rows.length ? '0-0/1' : '*/0' },
    });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 120,
    downloadThroughput: 500000,
    uploadThroughput: 128000,
  });
  await page.clock.install({ time: new Date('2026-10-06T06:59:00+08:00') });
  const start = Date.now();
  await page.goto(origin + '/shift');
  const shift = page.getByTestId('my-shift-page');
  await shift
    .locator('summary')
    .filter({ hasText: 'Hourly RO' })
    .getByText('1 / 1', { exact: true })
    .first()
    .waitFor({ timeout: 20000 });
  console.log('Cold shift', Date.now() - start, 'ms', requests, 'requests');
  for (const [hour, before, after] of [
    [7, 'c', 'a'],
    [15, 'a', 'b'],
    [23, 'b', 'c'],
  ]) {
    if (hour !== 7) await page.clock.fastForward(479 * 60000);
    await shift.getByText(new RegExp('shift ' + before + ',')).waitFor({ timeout: 5000 });
    await shift
      .locator('summary')
      .filter({ hasText: 'Hourly RO' })
      .getByText('1 / 1', { exact: true })
      .first()
      .waitFor({ timeout: 5000 });
    await page.clock.fastForward(60000);
    await shift.getByText(new RegExp('shift ' + after + ',')).waitFor({ timeout: 5000 });
    await shift.getByText('Pilot RO · Hourly').waitFor({ timeout: 5000 });
    const link = new URL(await shift.getByTestId('my-shift-log-now').getAttribute('href'), origin);
    assert.equal(link.searchParams.get('train'), train.id);
    assert.equal(link.searchParams.get('plant'), plant.id);
    assert.equal(link.searchParams.get('task'), 'ro');
    console.log('Passed handover', hour);
  }
  const opened = Date.now();
  await shift.getByTestId('my-shift-log-now').click();
  await page.getByText('2026-10-06 23:00 PHT', { exact: true }).waitFor();
  await page.getByText('Latest RO entry · 2026-10-06 22:10 PHT').waitFor();
  console.log('RO form', Date.now() - opened, 'ms');
  await page.getByText('Close form', { exact: true }).first().click();
  await shift.waitFor();
  await page.goto(origin + '/activities?task=meters');
  await page.getByRole('heading', { name: 'Meter reading' }).waitFor();
  await page.getByText('Wells', { exact: true }).first().waitFor();
  assert.equal(await page.getByText('Close form', { exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Meter picker passed;', requests, 'total requests, no uncaught page errors.');
} finally {
  await browser?.close();
  server.httpServer.close();
}
