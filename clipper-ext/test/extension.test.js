import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import { mockPage } from '../../leg-ext/test/mockStateNet.js';
const SITE = 'https://beta.nicotine360.org', SN = 'https://sn.lexisnexis.com';
const ID = 'kenbcgbigcnaecpaenlapohbjpokhlbi';
const ROOT = resolve(import.meta.dirname, '../..');
const token = 'nic360_clip_' + 't'.repeat(43);
let context, worker, panel, source, cdp, unpacked;
const calls = [], errors = [];
let expire = false;
let savedBill;
const existingBill = { id: 10, revision: 'r1', status: 'published', stateNetId: 'WI/2025000/A/211', billNumber: 'WI25-A.211', title: 'Existing bill', summary: 'Original summary.', primarySubjectId: 4, secondarySubjectIds: [], introducedDate: '2025-04-23', approvedDate: '', effectiveDates: [], actions: [], dismissedActionKeys: [], textVersion: { label: 'Introduced', date: '2025-04-23', plain: 'Original wording.' } };
const api = async route => {
  const request = route.request(), path = new URL(request.url()).pathname;
  const headers = await request.allHeaders(), body = request.postDataJSON();
  calls.push({ path, headers, body, method: request.method() });
  if (path === '/api/extension/bills') savedBill = { ...body, id: 9, revision: 'revision-1', status: 'draft', actions: [], textVersion: body.textVersion };
  if (path === '/api/extension/bills/10/actions') { existingBill.actions.push(...body.actions); existingBill.revision = 'r2'; existingBill.checkedThrough = body.checkedThrough; existingBill.dismissedActionKeys = body.dismissedActionKeys; }
  if (path === '/api/extension/bills/10/versions') { existingBill.textVersion = body.textVersion; existingBill.summary = body.summary; existingBill.title = body.title; existingBill.revision = 'r3'; }
  const data = path.endsWith('/catalogs') ? { locations: [{ id: 1, name: 'United States', level: 'country', parent: null, label: 'United States' }, { id: 2, name: 'Wisconsin', level: 'state', parent: 1, label: 'Wisconsin, United States' }, { id: 3, name: 'Missouri', level: 'state', parent: 1, label: 'Missouri, United States' }], subjects: [{ id: 4, label: 'Smokefree air' }], journals: [{ id: 5, name: 'Test Journal', homepage: 'https://journal.example' }] }
    : path.endsWith('/recent') ? { items: [{ kind: 'research', id: 8, title: 'Recent research', status: 'draft', updatedAt: new Date().toISOString(), editUrl: '/admin/collections/research/8' }] }
    : path.endsWith('/match') ? { results: body.bills.map(b => ({ stateNetId: b.stateNetId, bill: b.stateNetId === existingBill.stateNetId ? existingBill : null, candidates: [] })) }
    : path.includes('/bills/10') ? { bill: existingBill, added: body.actions?.length, editUrl: SITE + '/admin/collections/bills/10' }
    : path.endsWith('/bills') || path.endsWith('/bills/9') ? { bill: savedBill, editUrl: SITE + '/admin/collections/bills/9' }
    : { id: 8, editUrl: '/admin/collections/' + (path.endsWith('/research') ? 'research' : 'articles') + '/8' };
  await route.fulfill({ status: expire ? 401 : 200, contentType: 'application/json', body: JSON.stringify(expire ? { error: 'Connection expired.' } : data) });
};
const credentials = staffId => ({ token, tokenExp: Math.floor(Date.now() / 1000) + 3600, staffId, staffName: `Editor ${staffId}`, staffRole: 'editor', capabilities: ['news', 'research', 'bills', 'catalogs', 'recent', 'unified'] });
async function invoke(url) {
  await source.goto(url); await source.bringToFront();
  const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab', exclude: false }] });
  const target = targetInfos.find(info => info.url === url);
  assert.ok(target, JSON.stringify(targetInfos));
  await cdp.send('Extensions.triggerAction', { id: ID, targetId: target.targetId });
  // The inspectable tab below hosts the same panel code. Close the native
  // duplicate before State Net reads so two panels do not switch its tabs.
  await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); await chrome.sidePanel.close({ windowId: tab.windowId }); });
}
before(async () => {
  // Test the shipped ZIP, not a directory with additional development files.
  unpacked = mkdtempSync(join(tmpdir(), 'n360-package-'));
  execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${join(ROOT, 'assets/extensions/n360-clipper.zip').replaceAll("'", "''")}' -DestinationPath '${unpacked.replaceAll("'", "''")}'`]);
  const manifest = JSON.parse(readFileSync(join(unpacked, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.host_permissions, [SITE + '/*']);
  assert.deepEqual(manifest.optional_host_permissions, [SN + '/*']);
  assert.equal(manifest.action.default_popup, undefined);
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'n360-browser-')), { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`, '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  context.setDefaultTimeout(5000);
  await context.route(SITE + '/api/extension/**', api);
  await context.route('https://news.example/**', route => route.fulfill({ contentType: 'text/html', body: '<html><head><title>News fixture</title><meta property="og:title" content="News headline"><meta name="description" content="News description"><meta name="geo.placename" content="Wisconsin"></head><body><article>A news article mentioning a <a href="https://doi.org/10.1234/example">research study</a>.</article></body></html>' }));
  await context.route('https://journal.example/**', route => route.fulfill({ contentType: 'text/html', body: '<html><head><title>Research fixture</title><meta name="citation_title" content="Research title"><meta name="citation_journal_title" content="Test Journal"><meta name="citation_author" content="First Author"><meta name="citation_author" content="Second Author"><meta name="citation_doi" content="10.1234/test"><meta name="citation_publication_date" content="2026/12/01"></head><body><div class="abstract">A research abstract.</div></body></html>' }));
  await context.route(SN + '/**', route => route.fulfill({ contentType: 'text/html', body: mockPage }));
  worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  assert.equal(new URL(worker.url()).host, ID);
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  source = await context.newPage();
  panel = await context.newPage(); panel.on('pageerror', error => errors.push(error.message));
  await panel.setViewportSize({ width: 410, height: 900 });
  await panel.goto(`chrome-extension://${ID}/panel.html`);
  cdp = await context.browser().newBrowserCDPSession();
});
after(async () => { if (errors.length) console.error(errors); await context?.close(); });

test('real toolbar grants activeTab, opens the side panel and captures News without treating a DOI link as Research', async () => {
  await invoke('https://news.example/story');
  await expect(panel.getByRole('form', { name: 'News draft' })).toBeVisible();
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('News headline');
  await expect(panel.getByRole('checkbox', { name: 'Wisconsin' })).toBeChecked();
  await panel.screenshot({ path: join(ROOT, '.test-artifacts/clipper-news.png'), fullPage: true });
  assert.ok((await worker.evaluate(() => chrome.sidePanel.getOptions({}))).path === 'panel.html');
});
test('workflow switching and another toolbar capture preserve separate form wording', async () => {
  await panel.getByLabel('Title', { exact: true }).fill('My news wording');
  await panel.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(panel.getByRole('form', { name: 'Research draft' })).toBeVisible();
  await panel.getByLabel('Title', { exact: true }).fill('Manual research override');
  await panel.getByRole('button', { name: 'News', exact: true }).click();
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('My news wording');
  await invoke('https://journal.example/article');
  await expect(panel.getByRole('form', { name: 'Research draft' })).toBeVisible();
  await expect(panel.getByLabel('Authors (in order)')).toHaveValue('First Author; Second Author');
  await expect(panel.getByLabel('Journal', { exact: true })).toHaveValue('5');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  const saved = calls.find(c => c.path.endsWith('/research'));
  assert.equal(saved.body.sourceUrl, 'https://journal.example/article'); assert.equal(saved.body.doiLink, 'https://doi.org/10.1234/test');
  await invoke('https://news.example/story');
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('My news wording');
});
test('expiry and reconnect retain drafts; another staff login cannot inherit them', async () => {
  expire = true;
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Connect to Nicotine360', exact: true })).toBeVisible();
  expire = false;
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('My news wording');
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(13));
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('News headline');
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('My news wording');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  assert.equal(calls.filter(c => c.path.endsWith('/articles')).at(-1).body.title, 'My news wording');
});
test('recent items shares the same connection, with POST origins and no credentials leaked into the page', async () => {
  await panel.getByRole('button', { name: 'Recent', exact: true }).click();
  await expect(panel.getByRole('link', { name: 'Recent research' })).toHaveAttribute('href', SITE + '/admin/collections/research/8');
  assert.ok(calls.every(c => c.method === 'POST' && c.headers.origin === `chrome-extension://${ID}` && c.headers.authorization === `Bearer ${token}`));
  assert.equal(await source.evaluate(() => typeof chrome.storage), 'undefined');
  assert.deepEqual(errors, []);
});
test('Bills requests optional access and denial leaves other workflows usable', async () => {
  await invoke(SN + '/usa/legislation/MO/2027000/H/214/overview');
  await expect(panel.getByRole('button', { name: 'Enable Bills on State Net' })).toBeVisible();
  // Native permission dialog approval is part of the editor pilot. Emulate its
  // denial here without hanging an unattended run on a native dialog.
  await panel.evaluate(() => { chrome.permissions.request = async () => false; });
  await panel.getByRole('button', { name: 'Enable Bills on State Net' }).click();
  await expect(panel.getByText(/State Net access was declined/)).toBeVisible();
  await panel.getByRole('button', { name: 'News', exact: true }).click();
  await expect(panel.getByText('Open an article and click the N360 toolbar icon to capture it.')).toBeVisible();
});
test('granted State Net access activates the ported reader and creates a reviewed Bill draft', async () => {
  // Fixture the approved permission state in a second isolated installation.
  // Actual capture/diff/storage/API code is unmodified. The preceding tests
  // assert the shipped manifest has State Net as optional, not required.
  await context.close();
  const manifestPath = join(unpacked, 'manifest.json'), manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.host_permissions.push(SN + '/*');
  writeFileSync(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'n360-bills-')), { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`, '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  context.setDefaultTimeout(5000);
  await context.route(SITE + '/api/extension/**', api);
  await context.route(SN + '/**', route => route.fulfill({ contentType: 'text/html', body: mockPage }));
  worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  source = await context.newPage(); panel = await context.newPage(); panel.on('pageerror', error => errors.push(error.message));
  await panel.goto(`chrome-extension://${ID}/panel.html`);
  cdp = await context.browser().newBrowserCDPSession();
  assert.equal(await worker.evaluate(origin => chrome.permissions.contains({ origins: [origin] }), SN + '/*'), true);
  await invoke(SN + '/usa/legislation/MO/2027000/H/214/overview');
  await expect(panel.getByRole('button', { name: 'Save as draft', exact: true })).toBeVisible({ timeout: 15000 });
  await expect(panel.getByLabel('Bill number')).toHaveValue('MO27-H.214');
  await panel.getByLabel('Title', { exact: true }).fill('Reviewed new bill');
  await panel.getByLabel('Summary', { exact: true }).fill('Reviewed summary.');
  await panel.getByLabel('Primary subject').selectOption('4');
  await panel.getByLabel('Sponsor').fill('Reviewed sponsor');
  await panel.getByRole('textbox', { name: 'Action wording' }).first().fill('Reviewed introduction wording.');
  await panel.getByRole('button', { name: 'News', exact: true }).click();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('Reviewed new bill');
  await panel.reload();
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('Reviewed new bill', { timeout: 15000 });
  await expect(panel.getByLabel('Sponsor')).toHaveValue('Reviewed sponsor');
  await expect(panel.getByRole('textbox', { name: 'Action wording' }).first()).toHaveText('Reviewed introduction wording.');
  await panel.getByRole('button', { name: 'Save as draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: true })).toBeVisible();
  const saved = calls.filter(c => c.path.endsWith('/bills')).at(-1);
  assert.equal(saved.body.stateNetId, 'MO/2027000/H/214');
  assert.equal(saved.body.title, 'Reviewed new bill');
  assert.match(saved.body.textVersion.plain, /\S/);
  assert.equal(await source.evaluate(() => window.mock.tab), 'Overview');
  assert.deepEqual(errors, []);
});
test('matched Bill timeline edits and amended text use the shared live connection', async () => {
  await invoke(SN + '/usa/legislation/WI/2025000/A/211/overview');
  const actions = panel.getByRole('textbox', { name: 'Action wording' });
  await expect(actions.first()).toBeVisible({ timeout: 15000 });
  await actions.first().fill('Reviewed timeline wording.');
  await panel.reload();
  await expect(actions.first()).toHaveText('Reviewed timeline wording.', { timeout: 15000 });
  await panel.getByRole('button', { name: /^Add \d+ actions/ }).click();
  await expect(panel.getByText(/Timeline updated\./)).toBeVisible();
  const saved = calls.filter(c => c.path.endsWith('/bills/10/actions')).at(-1);
  assert.ok(saved.body.actions.some(action => action.text === 'Reviewed timeline wording.'));
  assert.equal(saved.body.revision, 'r1');
  await panel.getByRole('tab', { name: /^Text/ }).click();
  await expect(panel.locator('.diff').first()).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Summary', exact: true })).toBeVisible();
  await panel.getByLabel('Summary', { exact: true }).fill('Reviewed amended summary.');
  await panel.getByRole('button', { name: 'Save this text and my summary changes' }).click();
  await expect(panel.getByText(/and your summary changes/)).toBeVisible();
  const version = calls.filter(c => c.path.endsWith('/bills/10/versions')).at(-1);
  assert.equal(version.body.summary, 'Reviewed amended summary.'); assert.equal(version.body.revision, 'r2');
  assert.match(version.body.textVersion.plain, /Persons under the age of 21/);
  assert.ok(calls.every(c => c.headers.origin === `chrome-extension://${ID}` && c.headers.authorization === `Bearer ${token}`));
  assert.deepEqual(errors, []);
});
