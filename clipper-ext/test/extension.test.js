import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import { mockPage } from '../../leg-ext/test/mockStateNet.js';
const SITE = 'https://beta.nicotine360.org', SN = 'https://sn.lexisnexis.com';
const ID = 'kenbcgbigcnaecpaenlapohbjpokhlbi';
const ROOT = resolve(import.meta.dirname, '../..');
const token = 'nic360_clip_' + 't'.repeat(43);
let context, worker, panel, source, cdp, unpacked, profilePath;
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
  const data = path.endsWith('/catalogs') ? { locations: [{ id: 1, name: 'United States', level: 'country', parent: null, label: 'United States' }, { id: 2, name: 'Wisconsin', level: 'state', parent: 1, label: 'Wisconsin, United States' }, { id: 3, name: 'Missouri', level: 'state', parent: 1, label: 'Missouri, United States' }], subjects: [{ id: 4, label: 'Smokefree air', primaryEligible: true }], products: [{ id: 7, name: 'Cigarettes' }], sectors: [{ id: 8, name: 'Manufacturing' }], journals: [{ id: 5, name: 'Test Journal', homepage: 'https://journal.example' }] }
    : path.endsWith('/recent') ? { items: [{ kind: 'research', id: 8, title: 'Recent research', status: 'draft', updatedAt: new Date().toISOString(), editUrl: '/admin/collections/research/8' }] }
    : path.endsWith('/match') ? { results: body.bills.map(b => ({ stateNetId: b.stateNetId, bill: b.stateNetId === existingBill.stateNetId ? existingBill : null, candidates: [] })) }
    : path.endsWith('/records') ? { records: [] }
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
  await expect(panel.locator('#source')).toContainText(url);
}
before(async () => {
  // Test the shipped ZIP, not a directory with additional development files.
  unpacked = mkdtempSync(join(tmpdir(), 'n360-package-'));
  execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${join(ROOT, 'assets/extensions/n360-clipper.zip').replaceAll("'", "''")}' -DestinationPath '${unpacked.replaceAll("'", "''")}'`]);
  const manifest = JSON.parse(readFileSync(join(unpacked, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.host_permissions, [SITE + '/*', SN + '/*']);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.equal(manifest.version, '1.1.1');
  assert.equal(manifest.action.default_popup, undefined);
  profilePath = mkdtempSync(join(tmpdir(), 'n360-browser-'));
  context = await chromium.launchPersistentContext(profilePath, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`, '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  context.setDefaultTimeout(10000);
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
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('News headline');
  await expect(panel.getByRole('checkbox', { name: 'Wisconsin' })).toBeChecked();
  await panel.screenshot({ path: join(ROOT, '.test-artifacts/clipper-news.png'), fullPage: true });
  assert.ok((await worker.evaluate(() => chrome.sidePanel.getOptions({}))).path === 'panel.html');
});
test('workflow switching and another toolbar capture preserve separate form wording', async () => {
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('My news wording');
  await panel.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(panel.getByRole('form', { name: 'Research draft' })).toBeVisible();
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Manual research override');
  await panel.getByRole('button', { name: 'News', exact: true }).click();
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('My news wording');
  await invoke('https://journal.example/article');
  await expect(panel.getByRole('form', { name: 'Research draft' })).toBeVisible();
  await expect(panel.getByLabel('Authors (in order)')).toHaveValue('First Author; Second Author');
  await expect(panel.getByLabel('Journal', { exact: true })).toHaveValue('5');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  const saved = calls.find(c => c.path.endsWith('/research'));
  assert.equal(saved.body.sourceUrl, 'https://journal.example/article'); assert.equal(saved.body.doiLink, 'https://doi.org/10.1234/test');
  await invoke('https://news.example/story');
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('My news wording');
});
test('expiry and reconnect retain drafts; another staff login cannot inherit them', async () => {
  expire = true;
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Connect to Nicotine360', exact: true })).toBeVisible();
  expire = false;
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('My news wording');
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(13));
  await expect(panel.locator('#connection')).toContainText('Editor 13');
  await invoke('https://news.example/story');
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('News headline');
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('My news wording');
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
test('State Net is included at installation and settings have no separate enable step', async () => {
  assert.equal(await worker.evaluate(origin => chrome.permissions.contains({ origins: [origin] }), SN + '/*'), true);
  const settings = await context.newPage();
  settings.on('pageerror', error => errors.push(error.message));
  await settings.goto(`chrome-extension://${ID}/options.html`);
  await expect(settings.getByText('State Net access is included.', { exact: false })).toBeVisible();
  await expect(settings.getByRole('button', { name: /Enable Bills/ })).toHaveCount(0);
  await expect(settings.getByRole('button', { name: 'Disconnect this browser' })).toBeVisible();
  await settings.close();
});
test('Bills reads State Net and creates a reviewed draft without any toolbar capture or permission prompt', async () => {
  // Changing origin revokes the earlier News activeTab grant. The untouched
  // shipped manifest supplies State Net access for both injection and following.
  await source.goto(SN + '/usa/legislation/MO/2027000/H/214/overview');
  await source.bringToFront();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(panel.getByRole('button', { name: /Enable Bills/ })).toHaveCount(0);
  await expect(panel.locator('#source')).toContainText('State Net');
  await expect(panel.getByRole('button', { name: 'Save as draft', exact: true })).toBeVisible({ timeout: 15000 });
  await expect(panel.getByLabel('Bill number')).toHaveValue('MO27-H.214');
  await panel.locator('#billView').getByLabel('Title', { exact: true }).fill('Reviewed new bill');
  await panel.locator('#billView').getByLabel('Summary', { exact: true }).fill('Reviewed summary.');
  await panel.locator('#billView').getByLabel('Primary subject').selectOption('4');
  await panel.getByLabel('Sponsor').fill('Reviewed sponsor');
  await panel.getByRole('textbox', { name: 'Action wording' }).first().fill('Reviewed introduction wording.');
  await panel.getByRole('button', { name: 'News', exact: true }).click();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(panel.locator('#billView').getByLabel('Title', { exact: true })).toHaveValue('Reviewed new bill');
  await panel.reload();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(panel.locator('#billView').getByLabel('Title', { exact: true })).toHaveValue('Reviewed new bill', { timeout: 15000 });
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
  await source.goto(SN + '/usa/legislation/WI/2025000/A/211/overview');
  await panel.bringToFront();
  await expect(panel.locator('#view .bill-number')).toHaveText('WI25-A.211', { timeout: 15000 });
  const actions = panel.getByRole('textbox', { name: 'Action wording' });
  await expect(actions.first()).toBeVisible({ timeout: 15000 });
  await actions.first().fill('Reviewed timeline wording.');
  await panel.reload();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(actions.first()).toHaveText('Reviewed timeline wording.', { timeout: 15000 });
  await panel.getByRole('button', { name: /^Add \d+ actions/ }).click();
  await expect(panel.getByText(/Timeline updated\./)).toBeVisible();
  const saved = calls.filter(c => c.path.endsWith('/bills/10/actions')).at(-1);
  assert.ok(saved.body.actions.some(action => action.text === 'Reviewed timeline wording.'));
  assert.equal(saved.body.revision, 'r1');
  await panel.getByRole('tab', { name: /^Text/ }).click();
  await expect(panel.locator('.diff').first()).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Summary', exact: true })).toBeVisible();
  await panel.locator('#billView').getByLabel('Summary', { exact: true }).fill('Reviewed amended summary.');
  await panel.getByRole('button', { name: 'Save this text and my summary changes' }).click();
  await expect(panel.getByText(/and your summary changes/)).toBeVisible();
  const version = calls.filter(c => c.path.endsWith('/bills/10/versions')).at(-1);
  assert.equal(version.body.summary, 'Reviewed amended summary.'); assert.equal(version.body.revision, 'r2');
  assert.match(version.body.textVersion.plain, /Persons under the age of 21/);
  assert.ok(calls.every(c => c.headers.origin === `chrome-extension://${ID}` && c.headers.authorization === `Bearer ${token}`));
  assert.deepEqual(errors, []);
});

test('selection replacement previews the actual page selection, supports cancellation and undo', async () => {
  await invoke('https://news.example/selection');
  const excerpt = panel.getByLabel('Excerpt', { exact: true });
  await expect(excerpt).toHaveValue('News description');
  await panel.getByRole('button', { name: 'Select replacement text on page' }).click();
  await source.evaluate(() => {
    const p = document.createElement('p'); p.id = 'selected-passage'; p.textContent = 'This is the precise passage chosen by the editor.'; document.querySelector('article').append(p);
    const range = document.createRange(); range.selectNodeContents(p); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await expect(panel.getByLabel('Selected passage')).toHaveValue('This is the precise passage chosen by the editor.');
  await expect(excerpt).toHaveValue('News description');
  await panel.getByRole('button', { name: 'Replace text', exact: true }).click();
  await expect(excerpt).toHaveValue('This is the precise passage chosen by the editor.');
  await panel.getByRole('button', { name: 'Undo replacement' }).click();
  await expect(excerpt).toHaveValue('News description');
  await panel.getByRole('button', { name: 'Select replacement text on page' }).click();
  await source.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true })));
  await expect(panel.getByText('Selection cancelled. Your text is unchanged.')).toBeVisible();
  await expect(excerpt).toHaveValue('News description');
});

test('right-click capture receipts offer selected text without replacing existing wording', async () => {
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://news.example/selection' }))[0].id);
  await worker.evaluate(async ({ tabId }) => chrome.storage.session.set({ captureRequest: { staffId: 12, tabId, url: 'https://news.example/selection', title: 'Selected source', selectionText: 'A passage supplied by the context menu.', nonce: crypto.randomUUID() } }), { tabId });
  await expect(panel.getByLabel('Selected passage')).toHaveValue('A passage supplied by the context menu.');
  await expect(panel.getByLabel('Excerpt', { exact: true })).toHaveValue('News description');
  await panel.getByRole('button', { name: 'Keep current text' }).click();
  assert.ok(await worker.evaluate(() => chrome.runtime.getManifest().permissions.includes('contextMenus')));
});

test('a changed source cannot supply replacement text for an earlier clip', async () => {
  await source.goto('https://news.example/different-page');
  await panel.getByRole('button', { name: 'Select replacement text on page' }).click();
  await expect(panel.getByText('Capture the source page with the toolbar icon first, then try selecting text again. Your current text is kept.')).toBeVisible();
  await expect(panel.getByLabel('Excerpt', { exact: true })).toHaveValue('News description');
});

test('discarding an Inbox draft also clears its cached form wording', async () => {
  await invoke('https://news.example/discard');
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Discard this exact local draft');
  await expect(panel.getByText('Saved locally · available in Inbox')).toBeVisible();
  await panel.getByRole('button', { name: 'Inbox', exact: true }).click();
  const item = panel.locator('#inboxView article').filter({ hasText: 'Discard this exact local draft' });
  await item.getByRole('button', { name: 'Discard local draft' }).click();
  await item.getByRole('button', { name: 'Confirm discard' }).click();
  await expect(item).toHaveCount(0);
  await invoke('https://news.example/discard');
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('News headline');
});

test('manual indexing saves the selected primary subject, products and sectors', async () => {
  await invoke('https://news.example/indexed');
  await panel.getByRole('radio', { name: 'Smokefree air' }).check();
  await panel.getByRole('checkbox', { name: 'Cigarettes' }).check();
  await panel.getByRole('checkbox', { name: 'Manufacturing' }).check();
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  const saved = calls.filter(c => c.path.endsWith('/articles')).at(-1).body;
  assert.equal(saved.primarySubjectId, 4); assert.deepEqual(saved.productIds, [7]); assert.deepEqual(saved.sectorIds, [8]);
});

test('a duplicate create response retains the editor wording in Inbox', async () => {
  await context.route(SITE + '/api/extension/articles', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ duplicate: true, id: 4, editUrl: '/admin/collections/articles/4' }) }));
  await invoke('https://news.example/duplicate-at-save');
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Keep my duplicate wording');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Your local wording is kept in Inbox. Review an update or discard it when finished.')).toBeVisible();
  await panel.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(panel.locator('#inboxView article').filter({ hasText: 'Keep my duplicate wording' })).toHaveCount(1);
  await context.unroute(SITE + '/api/extension/articles');
});

test('DOI metadata is reviewed field by field and does not overwrite the editor automatically', async () => {
  await context.route(SITE + '/api/extension/doi', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ metadata: { title: 'Crossref title', authors: 'New Author; Research Group', journal: 'Test Journal', publishedDate: '2026-11-02', doiLink: 'https://doi.org/10.1234/test' } }) }));
  await invoke('https://journal.example/enrich');
  await panel.getByRole('button', { name: 'Find missing metadata from DOI' }).click();
  await expect(panel.getByRole('checkbox', { name: 'Use DOI authors' })).toBeVisible();
  await expect(panel.getByLabel('Authors (in order)')).toHaveValue('First Author; Second Author');
  await panel.getByRole('checkbox', { name: 'Use DOI authors' }).check();
  await panel.getByRole('button', { name: 'Apply selected DOI metadata' }).click();
  await expect(panel.getByLabel('Authors (in order)')).toHaveValue('New Author; Research Group');
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Research title');
  await expect(panel.getByLabel('Published date')).toHaveValue('2026-12-01');
});

test('early duplicate matching and selected-field updates retain drafts on conflict', async () => {
  const updates = []; let conflict = true;
  const record = { id: 55, title: 'Existing N360 headline', status: 'published', updatedAt: '2026-12-01T00:00:00Z', revision: 'fresh-revision', editUrl: '/admin/collections/articles/55', values: { title: 'Existing N360 headline', excerptText: 'Existing formatted excerpt.', sourceDate: '', imageUrl: '', locationIds: [2], primarySubjectId: '', subjectIds: [], productIds: [], sectorIds: [] } };
  await context.route(SITE + '/api/extension/records', async route => {
    const body = route.request().postDataJSON();
    if (body.op === 'update') { updates.push(body); await route.fulfill({ status: conflict ? 409 : 200, contentType: 'application/json', body: JSON.stringify(conflict ? { error: 'Someone else changed this item.' } : { id: 55, editUrl: record.editUrl, record }) }); }
    else await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body.op === 'read' ? { record } : { records: [record] }) });
  });
  await invoke('https://news.example/existing');
  await expect(panel.getByText('Existing N360 headline', { exact: true })).toBeVisible();
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('My reviewed update');
  await panel.getByRole('button', { name: 'Review an update' }).click();
  await panel.getByRole('checkbox', { name: 'Update title', exact: true }).check();
  await panel.getByRole('button', { name: 'Save selected changes as draft' }).click();
  await expect(panel.getByText('Someone else changed this item.')).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('My reviewed update');
  assert.deepEqual(updates[0].fields, ['title']); assert.equal(updates[0].revision, 'fresh-revision');
  conflict = false;
  await panel.getByRole('button', { name: 'Save selected changes as draft' }).click();
  await expect(panel.getByRole('link', { name: 'Open on Nicotine360' })).toHaveAttribute('href', SITE + record.editUrl);
  await context.unroute(SITE + '/api/extension/records');
});

test('State Net review queue advances in a separate tab and keeps the Tracking Console open', async () => {
  existingBill.actions = []; existingBill.checkedThrough = '';
  await source.goto(SN + '/track');
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Review these bills in order' })).toBeVisible({ timeout: 15000 });
  const nextPage = context.waitForEvent('page');
  await panel.getByRole('button', { name: 'Review these bills in order' }).click();
  const review = await nextPage;
  await review.waitForLoadState('domcontentloaded');
  // Chrome's extension-created first navigation bypasses Playwright routing.
  // Replay that URL through the fixture; DNS remains blocked throughout.
  await review.goto(SN + '/usa/legislation/WI/2025000/A/211'); await panel.bringToFront();
  await expect(panel.locator('#view .bill-number')).toHaveText('WI25-A.211', { timeout: 15000 });
  await panel.getByRole('button', { name: 'Next bill', exact: true }).click();
  await expect(review).toHaveURL(/\/SC\/2025000\/H\/4303(?:\/overview)?$/);
  assert.equal(source.url(), SN + '/track');
  await panel.bringToFront();
  await expect(panel.locator('#view .bill-number')).toHaveText('SC25-H.4303', { timeout: 15000 });
  await panel.getByRole('button', { name: 'Close review queue' }).click();
});

async function expectReadable(page, selectors) {
  const results = await page.evaluate(selectors => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const luminance = color => {
      context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
      const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0,3).map(n => { const value = n / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; });
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    return [...document.querySelectorAll(selectors)].filter(node => node.checkVisibility()).map(node => {
      let parent = node, background;
      while (parent) { background = getComputedStyle(parent).backgroundColor; if (background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent') break; parent = parent.parentElement; }
      const foreground = getComputedStyle(node).color, a = luminance(foreground), b = luminance(background || 'white');
      const placeholder = node.placeholder ? luminance(getComputedStyle(node, '::placeholder').color) : null;
      return { element: node.tagName + '.' + node.className, foreground, background, contrast: (Math.max(a,b) + .05) / (Math.min(a,b) + .05), ...(placeholder == null ? {} : { placeholderContrast: (Math.max(placeholder,b) + .05) / (Math.min(placeholder,b) + .05) }) };
    });
  }, selectors);
  assert.ok(results.length > 0);
  for (const result of results) { assert.ok(result.contrast >= 4.5, JSON.stringify(result)); if (result.placeholderContrast != null) assert.ok(result.placeholderContrast >= 4.5, JSON.stringify(result)); }
}

test('dark OS preference keeps the panel, controls and settings readable', async () => {
  await panel.emulateMedia({ colorScheme: 'dark' });
  await invoke('https://news.example/dark-mode');
  await expect(panel.getByRole('form', { name: 'News draft' })).toBeVisible();
  await expectReadable(panel, 'body, .quiet, .field, .input, .textarea, .text-button, .shell-status, .shell-source, .shell-nav button');
  await panel.screenshot({ path: join(ROOT, '.test-artifacts/clipper-dark-preference.png'), fullPage: true });
  const options = await context.newPage();
  await options.emulateMedia({ colorScheme: 'dark' });
  await options.goto(`chrome-extension://${ID}/options.html`);
  await expectReadable(options, 'body, .quiet, #status');
  await expect(options.locator('#packageVersion')).toHaveText('1.1.1');
  await options.close(); await panel.emulateMedia({ colorScheme: 'light' });
});

test('State Net maintenance cannot replace Research wording or prevent other workflows from saving', async () => {
  await invoke('https://journal.example/maintenance-test');
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Research wording kept during maintenance');
  await expect(panel.getByText('Saved locally · available in Inbox')).toBeVisible();
  const billRequests = calls.filter(c => c.path.includes('/bills')).length;
  await context.route(SN + '/**', route => route.fulfill({ contentType: 'text/html', body: '<html><head><title>LexisNexis State Net: scheduled maintenance</title></head><body><h1>Scheduled maintenance</h1><p>Please try again later.</p></body></html>' }));
  await source.goto(SN + '/usa/legislation/WI/2025000/A/211/overview'); await source.bringToFront();
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id);
  await worker.evaluate(async ({tabId}) => chrome.storage.session.set({ captureRequest: { staffId: 12, tabId, url: 'https://sn.lexisnexis.com/usa/legislation/WI/2025000/A/211/overview', title: 'LexisNexis State Net: scheduled maintenance', nonce: crypto.randomUUID() } }), { tabId });
  await panel.bringToFront();
  await expect(panel.getByRole('heading', { name: 'State Net is temporarily unavailable' })).toBeVisible();
  assert.equal(calls.filter(c => c.path.includes('/bills')).length, billRequests);
  await panel.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Research wording kept during maintenance');
  await expect(panel.locator('#source')).toContainText('https://journal.example/maintenance-test');
  // Simulate an older package that persisted the maintenance page as the
  // Research source. Restore from this staff account's unfinished article.
  await worker.evaluate(async () => { const key = 'workspace:12', previous = (await chrome.storage.local.get(key))[key]; await chrome.storage.local.set({ [key]: { ...previous, source: { tabId: 999, url: 'https://sn.lexisnexis.com/search', title: 'Scheduled maintenance' } } }); });
  await panel.reload();
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Research wording kept during maintenance');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  await panel.getByRole('button', { name: 'Recent', exact: true }).click();
  await expect(panel.getByRole('link', { name: 'Recent research' })).toBeVisible();
  await invoke('https://news.example/maintenance-test');
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  assert.equal(calls.filter(c => c.path.includes('/bills')).length, billRequests);
  await context.unroute(SN + '/**');
  await context.route(SN + '/**', route => route.fulfill({ contentType: 'text/html', body: mockPage }));
});

test('restoring Bills with a stalled State Net read does not block a new Research capture', async () => {
  const stalledPage = source;
  await stalledPage.goto(SN + '/usa/legislation/WI/2025000/A/211/overview');
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://sn.lexisnexis.com/usa/legislation/WI/2025000/A/211/overview' }))[0].id);
  await worker.evaluate(async tabId => {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['features/bills/statenet/reader.js'] });
    await chrome.scripting.executeScript({ target: { tabId }, func: () => { const reader = window.__n360StateNet; window.__n360StateNet = (method, ...args) => method === 'readBill' ? new Promise(() => {}) : reader(method, ...args); } });
  }, tabId);
  await stalledPage.bringToFront();
  await panel.getByRole('button', { name: 'Bills', exact: true }).click();
  await panel.bringToFront();
  await expect(panel.getByText('Reading the bill, its timeline and newest text.', { exact: false })).toBeVisible();
  await panel.reload();
  await expect(panel.locator('[data-workflow="bills"]')).toHaveAttribute('aria-pressed', 'true');
  source = await context.newPage();
  await invoke('https://journal.example/while-statenet-stalls');
  await expect(panel.getByRole('form', { name: 'Research draft' })).toBeVisible();
  await panel.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(panel.getByText('Saved as a draft.', { exact: false })).toBeVisible();
  await stalledPage.close();
});

test('Inbox and the selected workflow survive a complete browser restart with staff isolation', async () => {
  await invoke('https://news.example/persistent');
  await expect(panel.getByRole('form', { name: 'News draft' })).toBeVisible();
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Recover this after restarting');
  await panel.getByLabel('Excerpt', { exact: true }).fill('My unsaved editorial wording.');
  await expect(panel.getByText('Saved locally · available in Inbox')).toBeVisible();
  await context.close();
  context = await chromium.launchPersistentContext(profilePath, { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`, '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  context.setDefaultTimeout(5000);
  await context.route(SITE + '/api/extension/**', api);
  worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  panel = await context.newPage(); panel.on('pageerror', error => errors.push(error.message));
  await panel.goto(`chrome-extension://${ID}/panel.html`);
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Recover this after restarting');
  await expect(panel.getByLabel('Excerpt', { exact: true })).toHaveValue('My unsaved editorial wording.');
  await panel.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(panel.getByText('Recover this after restarting', { exact: true })).toBeVisible();
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(14));
  await expect(panel.locator('#connection')).toContainText('Editor 14');
  await panel.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(panel.getByText('No unfinished clips.')).toBeVisible();
  await worker.evaluate(data => chrome.storage.local.set(data), credentials(12));
  await expect(panel.getByText('Recover this after restarting', { exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
});
