// Loads the unpacked extension in Chromium and works through each editor workflow
// against the State Net mock. Set SHOTS=dir to keep screenshots.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { mockPage } from './mockStateNet.js';

const root = resolve(import.meta.dirname, '..');
const SN = 'https://sn.lexisnexis.com';
let context, page, panel, requests = [];

before(async () => {
	context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'n360-')), { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, '--host-resolver-rules=MAP * ~NOTFOUND'] });
	await context.route(`${SN}/**`, route => { requests.push(new URL(route.request().url()).pathname); return route.fulfill({ contentType: 'text/html', body: mockPage }); });
	const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
	page = await context.newPage();
	await worker.evaluate(() => chrome.storage.local.set({ mode: 'demo' }));
	await page.goto(`${SN}/usa/legislation/WI/2025000/A/211/overview`);
	panel = await context.newPage();
	panel.on('pageerror', error => { throw error; });
	await panel.setViewportSize({ width: 400, height: 900 });
	await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
});
after(() => context?.close());
const shot = async name => process.env.SHOTS && panel.screenshot({ path: join(process.env.SHOTS, `${name}.png`), fullPage: true });
const text = () => panel.locator('#view').innerText();
const open = async path => { await page.goto(SN + path); };
const stored = () => panel.evaluate(async () => (await chrome.storage.local.get('demoBills')).demoBills);

test('timeline update: adds what is new, flags what may already be there, fixes nothing silently', async () => {
	await panel.getByText('Not on Nicotine360 yet').waitFor();
	const body = await text();
	assert.match(body, /WI25-A\.211/);
	assert.match(body, /Gustafson \(R-055\) and 36 co-sponsors/);
	assert.match(body, /Vetoed Dec 5, 2025/);
	assert.match(body, /May already be there as "Introduced by Gustafson \(R-055\)"/);
	assert.match(body, /Already there \(1\)/);
	assert.equal(await page.evaluate(() => window.mock.tab), 'Overview', 'returns the editor to their tab');
	await shot('1-timeline');
	const count = await panel.locator('.action input:checked').count();
	await panel.getByRole('button', { name: `Add ${count} actions` }).click();
	await panel.getByText(`Timeline updated. ${count} actions added.`).waitFor();
	const record = (await stored()).find(item => item.id === 'demo-1');
	assert.equal(record.actions.length, 2 + count);
	assert.equal(record.approvedDate, '');
	assert.ok(record.actions.some(action => action.text === 'Vetoed by GOVERNOR.' && action.stateNetKey));
	assert.ok(record.actions.every(action => !action.text.includes('*')));
	// What was left unchecked stays quiet from now on.
	await panel.getByText(/Skipped earlier \(\d+\)/).waitFor();
	assert.match(await text(), /No new State Net actions/);
	assert.equal(record.checkedThrough, '2026-05-12');
});

test('amended text: shows what changed since the stored copy and saves with the summary', async () => {
	await panel.getByRole('tab', { name: 'Text (newer version)' }).click();
	await panel.locator('.diff').waitFor();
	const diff = await panel.locator('.diff').innerText();
	assert.match(diff, /4\. A notice that smoking/);
	assert.match(diff, /5\. Persons under the age of 21/);
	assert.equal(await panel.locator('.diff del').count(), 0);
	assert.doesNotMatch(diff, /AI summary/);
	// Two State Net versions, which makes the reader use State Net's own menu.
	await panel.getByLabel(/^Compare/).selectOption('1');
	await panel.getByText(/Paragraphs: /).waitFor();
	assert.equal(await page.evaluate(() => window.mock.version), 1);
	await panel.getByLabel('Summary').fill('Sample summary, updated for the age limit.');
	await shot('2-amended');
	await panel.getByRole('button', { name: 'Save this text and my summary changes' }).click();
	await panel.getByText('Saved Enrolled - Nov 19, 2025 and your summary changes.').waitFor();
	const record = (await stored()).find(item => item.id === 'demo-1');
	assert.equal(record.textVersion.label, 'Enrolled - Nov 19, 2025');
	assert.match(record.textVersion.plain, /\n\n101\.123 \(3\) \(n\) A tobacco bar/);
	assert.match(record.textVersion.sha256, /^[0-9a-f]{64}$/);
	assert.match(await text(), /The wording is the same|Comparing/);
});

test('reversed timeline order is normalized', async () => {
	await page.evaluate(() => [...document.querySelectorAll('.cr_tabs-bar-tab')].find(tab => tab.textContent === 'Timeline').click());
	await page.locator('#sort').click();
	await panel.getByRole('button', { name: 'Read again' }).click();
	await panel.getByRole('tab', { name: 'Actions' }).click();
	await panel.getByText(/Already there/).click();
	const dates = await panel.locator('details[open] time').allInnerTexts();
	assert.ok(dates.length > 5);
	const times = dates.map(Date.parse);
	assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test('a differently written number is offered, not assumed, then linked', async () => {
	await open('/usa/legislation/SC/2025000/H/4303/overview');
	await panel.getByText('Is this bill already on Nicotine360?').waitFor();
	await shot('3-possible');
	assert.equal((await stored()).find(item => item.id === 'demo-2').stateNetId, null);
	await panel.getByRole('button', { name: 'Yes, link them' }).click();
	await panel.getByText('Set Approved to 2026-05-19').waitFor();
	assert.match(await text(), /Set Effective to 2025-10-01, 2026-07-01/);
	assert.match(await text(), /effective date of Oct 1, 2025, before approval on May 19, 2026/);
	assert.equal((await stored()).find(item => item.id === 'demo-2').stateNetId, 'SC/2025000/H/4303');
	// Struck words and table cells
	await panel.getByRole('tab', { name: 'Text (none stored)' }).click();
	await panel.getByRole('button', { name: 'Save this text, keep the summary' }).click();
	await panel.getByText(/The summary is unchanged/).waitFor();
	const { textVersion } = (await stored()).find(item => item.id === 'demo-2');
	assert.equal(textVersion.plain, 'SECTION 1. A retailer shall collect the tax.\n\nCigars | 5%');
	assert.match(textVersion.html, /<del>may<\/del> <ins>shall<\/ins>/);
});

test('new bill: prefile, reminder rows excluded, draft survives navigation', async () => {
	await open('/usa/legislation/MO/2027000/H/214/overview');
	await panel.getByRole('button', { name: 'Save as draft' }).waitFor();
	assert.equal(await panel.getByLabel('Bill number').inputValue(), 'MO27-H.214');
	assert.equal(await panel.getByLabel('Introduced').inputValue(), '2026-12-01');
	assert.doesNotMatch(await text(), /Session Convenes/);
	assert.equal(await panel.getByLabel('Title').inputValue(), '', 'State Net wording is not pre-filled');
	await panel.getByLabel('Title').fill('Statewide smoking rules');
	await panel.getByLabel('Summary').fill('My own summary.');
	await panel.getByLabel('Primary subject').selectOption({ label: 'Smokefree air' });
	await open('/usa/legislation/NV/2027000/BDR/514/overview');
	await panel.getByText(/This is a bill draft request/).waitFor();
	await panel.getByText(/State Net has no text for this yet/).waitFor();
	assert.equal(await panel.getByLabel('Sponsor').inputValue(), 'Joint Interim Standing Committee on Revenue');
	await open('/usa/legislation/MO/2027000/H/214/overview');
	await panel.getByText('MO27-H.214').first().waitFor();
	await panel.waitForFunction(() => [...document.querySelectorAll('input')].some(input => input.value === 'Statewide smoking rules'));
	await shot('4-new');
	await panel.getByRole('button', { name: 'Save as draft' }).click();
	await panel.getByText('Saved as a draft.').waitFor();
	const record = (await stored()).find(item => item.billNumber === 'MO27-H.214');
	assert.deepEqual([record.title, record.primarySubjectId, record.actions.length, record.status], ['Statewide smoking rules', 4, 1, 'draft']);
	await shot('5-saved');
});

test('tracking console: statuses, skipped regulations, and paging', async () => {
	await open('/track');
	await panel.getByText('WI25-A.211').waitFor();
	const body = await text();
	assert.match(body, /2 bills shown, 1 regulation skipped/);
	assert.match(body, /Current to May 12, 2026/, 'reviewed bills go quiet');
	assert.match(body, /1 bill to look at/);
	await shot('6-list');
	await page.locator('#next').click();
	await panel.getByText('NV27-BDR.514').waitFor();
	assert.match(await text(), /its number will change when it is filed/);
});

test('a stale save is refused with an explanation', async () => {
	await open('/usa/legislation/WI/2025000/A/211/overview');
	await panel.getByRole('tab', { name: /^Text/ }).click();
	await panel.evaluate(async () => { const { demoBills } = await chrome.storage.local.get('demoBills'); demoBills[0].revision += 5; await chrome.storage.local.set({ demoBills }); });
	await panel.getByRole('button', { name: /Save this text/ }).click();
	await panel.getByText(/Nothing was saved/).waitFor();
});

test('reads only pages the editor opened', () => {
	assert.ok(requests.every(path => /^\/(track|usa\/legislation\/[A-Z]{2}\/\d{7}\/\w+\/\d+\/overview|favicon\.ico)$/.test(path)), requests.join('\n'));
});

test('live adapter reaches the site with scoped credentials and chunks tracking requests', async () => {
	const calls = [];
	await context.route('https://beta.nicotine360.org/api/extension/**', async route => {
		const request = route.request(), path = new URL(request.url()).pathname;
		const body = request.method() === 'POST' ? request.postDataJSON() : null;
		const headers = await request.allHeaders();
		calls.push({ path, body, authorization: headers.authorization, origin: headers.origin, method: request.method() });
		const data = path.endsWith('/match') ? { results: body.bills.map(b => ({ stateNetId: b.stateNetId, bill: null, candidates: [] })) }
			: path.endsWith('/locations') ? { locations: [] } : path.endsWith('/subjects') ? { subjects: [] }
			: { bill: { id: 9 }, added: 1, editUrl: 'https://beta.nicotine360.org/admin/collections/bills/9' };
		await route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
	});
	const result = await panel.evaluate(async () => {
		await chrome.storage.local.set({ mode: 'live', token: 'nic360_clip_' + 't'.repeat(43), tokenExp: Math.floor(Date.now() / 1000) + 3600 });
		const { getBackend } = await import(chrome.runtime.getURL('backend.js'));
		const backend = await getBackend();
		await backend.locations(); await backend.subjects();
		const matches = await backend.match(Array.from({ length: 101 }, (_, i) => ({ stateNetId: `WI/2025000/A/${1000 + i}` })));
		await backend.get(9);
		await backend.create({ title: 'Reviewed draft' });
		await backend.link(9, { revision: 'loaded' });
		await backend.updateTimeline(9, { revision: 'loaded', actions: [] });
		await backend.saveVersion(9, { revision: 'loaded', summaryChanged: false });
		return matches.length;
	});
	assert.equal(result, 101);
	const batches = calls.filter(call => call.path.endsWith('/match') && Number(call.body.bills[0]?.stateNetId.split('/').at(-1)) >= 1000);
	assert.deepEqual(batches.map(call => call.body.bills.length), [100, 1]);
	assert.ok(calls.every(call => call.authorization === 'Bearer nic360_clip_' + 't'.repeat(43)));
	assert.ok(calls.every(call => call.method === 'POST'));
	assert.ok(calls.every(call => call.origin === `chrome-extension://${new URL(panel.url()).host}`), JSON.stringify(calls.map(({ path, method, origin }) => ({ path, method, origin }))));
	for (const suffix of ['/locations', '/subjects', '/bills', '/bills/9', '/bills/9/link', '/bills/9/actions', '/bills/9/versions'])
		assert.ok(calls.some(call => call.path === '/api/extension' + suffix), suffix);
});
