import { getSettings, isSignedIn } from './shared.js';
import { getBackend, getMode } from './backend.js';
import { JURISDICTIONS, preFilingLabel, siteBillNumber, siteSponsor } from './lib/billId.js';
import { compareActions, isKeyAction, milestones, prepareActions } from './lib/timeline.js';
import { blockText, diffParagraphs, htmlText, markedText, paragraphs, plainText } from './lib/textDiff.js';
import { h, plural, showDate } from './lib/dom.js';
import { readDraft, writeDraft, removeDraft } from '../../shared/drafts.js';
import { editLink } from '../../shared/connection.js';
import { catalogs } from '../../shared/catalogs.js';
import { searchableTerms } from '../../shared/indexing.js';
import { selectionControls } from '../../shared/selection.js';

const STATE_NET = 'https://sn.lexisnexis.com/';
const view = document.getElementById('view');
const resultAlert = document.getElementById('resultAlert');
const awayNote = document.getElementById('awayNote');

let backend, mode;
let taxonomy = null;       // { locations, subjects }
let current = null;        // { key, tabId, kind, ... } what the panel is showing
let loadId = 0;            // a newer load makes older ones stop
let reading = false;       // the reader is clicking through State Net's tabs
let active = false, owner = null, ready = false;
let reviewQueue = null;

/* ---------- State Net page ---------- */

async function stateNetTab() {
	const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
	if (active?.url?.startsWith(STATE_NET)) return active;
	// Opened as a full tab (handy for development): follow the latest State Net tab.
	if (active?.url?.startsWith(chrome.runtime.getURL(''))) {
		if (reviewQueue?.tabId) { try { const review = await chrome.tabs.get(reviewQueue.tabId); if (review.url?.startsWith(STATE_NET)) return review; } catch { /* closed review tab */ } }
		return (await chrome.tabs.query({ url: `${STATE_NET}*` })).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
	}
	return null;
}

async function ask(tabId, method, ...args) {
	const call = async () => (await chrome.scripting.executeScript({
		target: { tabId }, args: [method, args],
		func: (name, values) => window.__n360StateNet ? window.__n360StateNet(name, ...values) : { missing: true },
	}))[0].result;
	let answer = await call();
	if (answer?.missing) {
		await chrome.scripting.executeScript({ target: { tabId }, files: ['features/bills/statenet/reader.js'] });
		answer = await call();
	}
	if (!answer?.ok) throw new Error(answer?.error || 'State Net did not respond.');
	return answer.value;
}

async function exclusively(work) {
	reading = true;
	try { return await work(); } finally { reading = false; }
}

/* ---------- messages ---------- */

function showResult(message, kind = 'alert-info', link) {
	resultAlert.className = `alert ${kind} text-sm`;
	resultAlert.replaceChildren(h('div', {}, message), ...(link ? [h('a', { class: 'link font-semibold', href: editLink(link), target: '_blank', rel: 'noopener' }, 'Open on Nicotine360')] : []));
	window.scrollTo({ top: 0 });
	if (kind === 'alert-success' && reviewQueue && current?.capture) {
		const item = reviewQueue.items.find(item => item.id === current.capture.identity.id);
		if (item) { item.done = true; void storeQueue(); drawQueue(); }
	}
}
const clearResult = () => resultAlert.classList.add('hidden');
const render = (...nodes) => view.replaceChildren(...nodes.flat(Infinity).filter(Boolean));

/** Runs a save with the button disabled, and explains a conflict. */
async function submit(button, work) {
	button.disabled = true;
	clearResult();
	try { await work(); } catch (error) {
		showResult(error.status === 409 ? `${error.message} Nothing was saved. Choose "Read again" to refresh. Your title and summary are kept.` : error.message, 'alert-error');
	} finally { button.disabled = false; }
}

/* ---------- editor drafts survive navigation ---------- */

const loadDraft = async id => await readDraft(owner, 'bills', id) || {};
const saveDraft = (id, draft) => writeDraft(owner, 'bills', id, { ...draft, source: { url: `${STATE_NET}usa/legislation/${id}/overview`, title: draft.title || draft.siteTitle || id } }).catch(error => showResult(`Your draft could not be saved locally: ${error.message}. Keep the panel open.`, 'alert-error'));
const clearDraft = id => removeDraft(owner, 'bills', id);
const queueKey = () => `bill-review:${owner}`;
const storeQueue = () => chrome.storage.local.set({ [queueKey()]: reviewQueue });
async function openQueued(index) {
	const item = reviewQueue?.items[index];
	if (!item || !item.url.startsWith(`${STATE_NET}usa/legislation/`)) return;
	let tab;
	if (reviewQueue.tabId) { try { const existing = await chrome.tabs.get(reviewQueue.tabId); if (existing.url?.startsWith(STATE_NET)) tab = await chrome.tabs.update(existing.id, { url: item.url, active: true }); } catch { /* closed review tab */ } }
	if (!tab) tab = await chrome.tabs.create({ url: item.url, active: true });
	reviewQueue.tabId = tab.id; reviewQueue.index = index; await storeQueue(); drawQueue();
}
function drawQueue() {
	const bar = document.getElementById('billQueueBar');
	if (!bar) return;
	bar.replaceChildren();
	if (!reviewQueue?.items.length) return;
	const index = current?.capture ? reviewQueue.items.findIndex(item => item.id === current.capture.identity.id) : reviewQueue.index;
	bar.append(h('p', { class: 'quiet' }, `Review queue · ${reviewQueue.items.filter(item => item.done).length} of ${reviewQueue.items.length} saved or marked reviewed. Unfinished wording stays in Inbox.`),
		h('div', { class: 'row' }, h('button', { type: 'button', class: 'text-button', disabled: index <= 0, onClick: () => openQueued(index - 1) }, 'Previous bill'),
		h('button', { type: 'button', class: 'text-button', disabled: index >= reviewQueue.items.length - 1, onClick: () => openQueued(index + 1) }, 'Next bill'),
		h('button', { type: 'button', class: 'text-button', onClick: () => { reviewQueue = null; void storeQueue(); drawQueue(); } }, 'Close review queue')));
}

/* ---------- loading ---------- */

async function getTaxonomy() {
	if (!taxonomy) taxonomy = await catalogs();
	return taxonomy;
}

/** Georgia the state, not the country; New York the state, not the city. */
function locationFor(state, locations) {
	const name = JURISDICTIONS[state];
	const named = locations.filter(location => location.name === name);
	const usa = locations.find(location => location.name === 'United States' || location.name === 'United States of America');
	const direct = named.filter(location => usa && location.parent === usa.id);
	return direct.length === 1 ? direct[0].id : named.length === 1 ? named[0].id : '';
}

const matchQuery = identity => ({ stateNetId: identity.id, billNumber: siteBillNumber(identity), identity });

async function loadBill(tabId, key) {
	const mine = ++loadId;
	current = { key, tabId, kind: 'bill' };
	clearResult();
	render(h('p', { class: 'quiet' }, 'Reading the bill, its timeline and newest text. State Net will switch tabs for a moment…'));
	try {
		const capture = await exclusively(() => ask(tabId, 'readBill'));
		if (mine !== loadId) return;
		capture.actions = capture.actions && prepareActions(capture.actions);
		const texts = new Map(capture.text ? [[0, capture.text.blocks]] : []);
		const [{ bill, candidates }] = await backend.match([matchQuery(capture.identity)]);
		const [site, lists, draft] = await Promise.all([bill ? backend.get(bill.id) : null, getTaxonomy(), loadDraft(capture.identity.id)]);
		if (mine !== loadId) return;
		current = { key, tabId, kind: 'bill', capture, texts, site, candidates: candidates || [], lists, draft, pageUrl: (await chrome.tabs.get(tabId)).url };
		renderBill();
		drawQueue();
	} catch (error) {
		if (mine === loadId) renderFailure(error);
	}
}

async function loadList(tabId, key) {
	const mine = ++loadId;
	const onlyAttention = current?.kind === 'list' && current.onlyAttention;
	current = { key, tabId, kind: 'list', onlyAttention };
	clearResult();
	render(h('p', { class: 'quiet' }, 'Checking these bills against Nicotine360…'));
	try {
		const list = await ask(tabId, 'readList');
		const results = list.bills.length ? await backend.match(list.bills.map(bill => matchQuery(bill.identity))) : [];
		if (mine !== loadId) return;
		const byId = new Map(results.map(result => [result.stateNetId, result]));
		Object.assign(current, list, { rows: list.bills.map(bill => ({ bill, ...listStatus(bill, byId.get(bill.identity.id)) })) });
		renderList();
	} catch (error) {
		if (mine === loadId) renderFailure(error);
	}
}

function renderFailure(error) {
	render(h('div', { class: 'stack' }, h('p', {}, error.message), h('button', { class: 'btn btn-primary btn-sm w-fit', type: 'button', onClick: reread }, 'Try again')));
}

/* ---------- tracking console ---------- */

function listStatus(bill, match) {
	if (match?.bill) {
		const latest = bill.latestAction?.date || '', known = match.bill.checkedThrough || match.bill.lastActionDate || '';
		return latest > known ? { site: match.bill, chip: 'attention', label: known ? `New since ${showDate(known)}` : 'New activity', attention: true }
			: { site: match.bill, chip: 'done', label: `Current to ${showDate(known)}` };
	}
	if (match?.candidates?.length) return { chip: 'attention', label: `Possible match: ${match.candidates[0].billNumber}`, attention: true };
	return { chip: 'new', label: 'Not on Nicotine360', attention: true };
}

function renderList() {
	const { rows, regulations, onlyAttention } = current;
	const waiting = rows.filter(row => row.attention).length;
	const shown = onlyAttention ? rows.filter(row => row.attention) : rows;
	render(
		h('div', { class: 'stack' },
			h('h2', {}, rows.length ? `${plural(waiting, 'bill')} to look at on this page` : 'No bills on this page'),
			h('p', { class: 'quiet' }, [`${plural(rows.length, 'bill')} shown`, regulations && `${plural(regulations, 'regulation')} skipped`].filter(Boolean).join(', ') + '. Change pages or filters in State Net and this list follows.'),
			rows.length > 0 && h('label', { class: 'row quiet' }, h('input', { type: 'checkbox', checked: !!onlyAttention, onChange: event => { current.onlyAttention = event.target.checked; renderList(); } }), 'Hide bills that are current')),
		shown.some(row => row.attention) && h('button', { type: 'button', class: 'btn btn-primary btn-sm', onClick: async () => {
			reviewQueue = { items: shown.filter(row => row.attention).map(row => ({ id: row.bill.identity.id, url: row.bill.url, done: false })), index: 0, tabId: null };
			await storeQueue(); await openQueued(0);
		} }, 'Review these bills in order'),
		h('div', {}, shown.map(({ bill, chip, label, site }) => h('div', { class: 'bill-row' },
			h('div', { class: 'row spread' },
				// A new tab, so the console keeps its page and filters.
				h('a', { href: bill.url, target: '_blank', rel: 'noopener' }, siteBillNumber(bill.identity)),
				h('span', { class: `chip ${chip}` }, label)),
			h('div', {}, site?.title || bill.title),
			bill.latestAction && h('div', { class: 'quiet' }, `${showDate(bill.latestAction.date)}: ${bill.latestAction.text.replace(/\*{2,}\s*/g, '')}`),
			preFilingLabel(bill.identity) && h('div', { class: 'quiet' }, `This is a ${preFilingLabel(bill.identity)}; its number will change when it is filed.`)))));
}

/* ---------- bill: shared pieces ---------- */

const sponsorOf = capture => siteSponsor(capture.sponsor, capture.sponsorLastName);

function billHead({ capture, site }) {
	const outcome = capture.actions && milestones(capture.actions);
	return h('div', { class: 'bill-head' },
		h('div', { class: 'row spread' },
			h('span', { class: 'bill-number' }, site?.billNumber || siteBillNumber(capture.identity)),
			site ? h('span', { class: 'chip done' }, site.status === 'draft' ? 'On Nicotine360 (draft)' : 'On Nicotine360') : h('span', { class: 'chip new' }, 'Not on Nicotine360')),
		h('div', {}, site?.title || capture.title),
		h('div', { class: 'quiet' }, [JURISDICTIONS[capture.identity.state] || capture.identity.state, sponsorOf(capture) + (capture.coSponsorCount ? ` and ${plural(capture.coSponsorCount, 'co-sponsor')}` : ''),
			outcome?.vetoedDate ? `Vetoed ${showDate(outcome.vetoedDate)}` : [capture.status, capture.statusDetail].filter((value, index, all) => value && all.indexOf(value) === index).join(', ')].filter(Boolean).join(' · ')),
		site?.editUrl && h('a', { class: 'link text-sm', href: site.editUrl, target: '_blank', rel: 'noopener' }, 'Open on Nicotine360'));
}

function cautions({ capture }) {
	const notes = [];
	const draft = preFilingLabel(capture.identity);
	if (draft) notes.push(`This is a ${draft}. It will get a different number when it is filed, and State Net will list that as a separate entry.`);
	if (capture.identity.special) notes.push('This looks like a special session. Check the bill number before saving.');
	const { approvedDate, effectiveDates } = milestones(capture.actions || [], capture.effectiveDates);
	const early = approvedDate && effectiveDates.find(date => date < approvedDate);
	if (early) notes.push(`State Net lists an effective date of ${showDate(early)}, before approval on ${showDate(approvedDate)}. Check the bill text.`);
	notes.push(...capture.warnings.map(warning => `Not read. ${warning}`));
	return notes.map(note => h('p', { class: 'warn' }, note));
}

function field(label, control) { control.setAttribute('aria-label', label); return h('label', { class: 'field' }, label, control); }
const input = props => h('input', { type: 'text', class: 'input input-bordered input-sm', ...props });

/** Checkable, editable action rows. Returns the element and a reader for the selection. */
function actionPicker(entries, saved = {}) {
	const rows = entries.map(({ action, checked, note }) => {
		const box = h('input', { type: 'checkbox', checked: saved[action.key]?.checked ?? checked, 'aria-label': `Include ${action.text}` });
		const text = h('div', { contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': 'Action wording', spellcheck: 'true' }, saved[action.key]?.text ?? action.text);
		return { action, box, text, element: h('div', { class: 'action' }, box, h('time', { datetime: action.date }, showDate(action.date)), text, note && h('div', { class: 'note' }, note)) };
	});
	const set = test => { rows.forEach(row => { row.box.checked = test(row.action); }); element.dispatchEvent(new Event('change')); };
	const element = h('div', { class: 'stack' },
		rows.length > 1 && h('div', { class: 'row' }, h('span', { class: 'quiet' }, 'Select'),
			h('button', { class: 'text-button', type: 'button', onClick: () => set(action => isKeyAction(action.kind)) }, 'key actions'),
			h('button', { class: 'text-button', type: 'button', onClick: () => set(() => true) }, 'all'),
			h('button', { class: 'text-button', type: 'button', onClick: () => set(() => false) }, 'none')),
		h('div', { class: 'actions-list' }, rows.map(row => row.element)));
	return {
		element,
		snapshot: () => Object.fromEntries(rows.map(row => [row.action.key, { checked: row.box.checked, text: row.text.textContent }])),
		unselectedKeys: () => rows.filter(row => !row.box.checked).map(row => row.action.key),
		selected: () => rows.filter(row => row.box.checked).map(({ action, text }) => ({
			date: action.date, text: text.textContent.replace(/\s+/g, ' ').trim() || action.text, kind: action.kind, stage: action.stage,
			stateNetKey: action.key, stateNetText: action.text,
		})),
	};
}

async function textPayload(version, blocks) {
	const plain = plainText(blocks);
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
	return {
		label: version.label, type: version.type, date: version.date, plain, marked: markedText(blocks), html: htmlText(blocks),
		sha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join(''),
	};
}

/** Newest date the editor has now seen; keeps the tracking list quiet until something newer. */
const checkedThrough = capture => (capture.actions || []).map(action => action.date).sort().at(-1) || '';

const parseDates = value => {
	const dates = value.split(/[,;\s]+/).filter(Boolean);
	const bad = dates.find(date => !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)));
	if (bad) throw new Error(`"${bad}" is not a date. Use YYYY-MM-DD, separated by commas.`);
	return dates;
};

/* ---------- bill: entry point ---------- */

function renderBill() {
	if (current.site) renderMatched();
	else if (current.candidates.length && !current.declined) renderPossible();
	else renderNew();
}

function renderPossible() {
	const context = current;
	const { capture, candidates } = current;
	render(billHead(current), h('div', { class: 'section' }, h('h2', {}, 'Is this bill already on Nicotine360?'),
		candidates.map(candidate => h('div', { class: 'reference' },
			h('strong', {}, candidate.billNumber), h('p', {}, candidate.title),
			candidate.matchReason && h('p', { class: 'quiet' }, candidate.matchReason),
			candidate.editUrl && h('a', { class: 'link text-sm', href: candidate.editUrl, target: '_blank', rel: 'noopener' }, 'Open on Nicotine360'),
			h('button', { class: 'btn btn-primary btn-sm w-fit', type: 'button', onClick: event => submit(event.currentTarget, async () => {
				const record = await backend.get(candidate.id);
				await backend.link(candidate.id, { revision: record.revision, stateNetId: capture.identity.id, stateNetUrl: capture.url });
				const saved = await backend.get(candidate.id);
				if (current !== context) return;
				current.site = saved;
				renderBill();
			}) }, 'Yes, link them'))),
		h('button', { class: 'btn btn-outline btn-sm w-fit', type: 'button', onClick: () => { current.declined = true; renderBill(); } }, 'No, this is a new bill')));
}

/* ---------- workflow 1: new bill ---------- */

function renderNew() {
	const context = current;
	const { capture, lists, draft } = current;
	const id = capture.identity.id;
	const dates = milestones(capture.actions || [], capture.effectiveDates);
	const keep = () => {
		context.draft = { ...context.draft, title: title.value, summary: summary.value, primary: primary.value, secondary: secondary(),
			details: { number: number.value, sponsor: sponsor.value, location: location.value, introduced: introduced.value, approved: approved.value, effective: effective.value }, newActions: picker.snapshot(), products: products.get(), sectors: sectors.get() };
		saveDraft(id, context.draft);
	};

	const number = input({ value: draft.details?.number ?? siteBillNumber(capture.identity), required: true });
	const sponsor = input({ value: draft.details?.sponsor ?? sponsorOf(capture) });
	const location = h('select', { class: 'select select-bordered select-sm', required: true }, h('option', { value: '' }, 'Choose a location'), lists.locations.map(item => h('option', { value: String(item.id) }, item.label || item.name)));
	location.value = draft.details?.location ?? String(locationFor(capture.identity.state, lists.locations));

	const title = input({ value: draft.title || '', required: true, onInput: keep });
	const summary = h('textarea', { class: 'textarea textarea-bordered', rows: '6', onInput: keep }, draft.summary || '');
	const primary = h('select', { class: 'select select-bordered select-sm', onChange: keep }, h('option', { value: '' }, 'Choose a subject'), lists.subjects.filter(item => item.primaryEligible !== false).map(item => h('option', { value: String(item.id) }, item.label)));
	primary.value = draft.primary || '';
	const boxes = lists.subjects.map(item => ({ item, box: h('input', { type: 'checkbox', checked: !!draft.secondary?.includes(item.id), onChange: keep }) }));
	const secondary = () => boxes.filter(({ item, box }) => box.checked && String(item.id) !== primary.value).map(({ item }) => item.id);
	const products = searchableTerms('Products', lists.products || [], draft.products || []);
	const sectors = searchableTerms('Sectors', lists.sectors || [], draft.sectors || []);
	for (const control of [products.element, sectors.element]) control.addEventListener('change', keep);

	const introduced = input({ type: 'date', value: draft.details?.introduced ?? dates.introducedDate });
	const approved = input({ type: 'date', value: draft.details?.approved ?? dates.approvedDate });
	const effective = input({ value: draft.details?.effective ?? dates.effectiveDates.join(', '), placeholder: 'YYYY-MM-DD' });
	const picker = actionPicker((capture.actions || []).map(action => ({ action, checked: isKeyAction(action.kind) })), draft.newActions);
	for (const control of [number, sponsor, location, introduced, approved, effective, picker.element]) {
		control.addEventListener('input', keep); control.addEventListener('change', keep);
	}

	const form = h('form', { class: 'stack', onSubmit: event => {
		event.preventDefault();
		submit(save, async () => {
			const payload = {
				stateNetId: id, stateNetUrl: capture.url, billNumber: number.value.trim(), locationId: Number(location.value) || location.value, sponsor: sponsor.value.trim(),
				title: title.value.trim(), summary: summary.value.trim(), primarySubjectId: Number(primary.value) || primary.value || null, secondarySubjectIds: secondary(), productIds: products.get(), sectorIds: sectors.get(),
				introducedDate: introduced.value, approvedDate: approved.value, effectiveDates: parseDates(effective.value),
				actions: picker.selected(), dismissedActionKeys: picker.unselectedKeys(), checkedThrough: checkedThrough(capture), textVersion: capture.text ? await textPayload(capture.text.version, capture.text.blocks) : null,
				stateNet: { citation: capture.citation, status: capture.status, sessionCode: capture.identity.sessionCode, sponsor: capture.sponsor, topics: capture.topics, related: capture.related, lawNumber: dates.lawNumber },
			};
			const result = await backend.create(payload);
			await clearDraft(id);
			const saved = await backend.get(result.bill.id);
			if (current !== context) return;
			current.site = saved;
			renderBill();
			showResult(result.duplicate ? 'This bill was already on Nicotine360, so no second copy was made.' : 'Saved as a draft.', result.duplicate ? 'alert-info' : 'alert-success', result.editUrl);
		});
	} },
		h('div', { class: 'section' },
			h('div', { class: 'reference' }, h('h3', {}, 'From State Net'), h('p', {}, capture.title),
				capture.abstract && h('p', {}, capture.abstract),
				capture.abstractIsAi && h('p', { class: 'quiet' }, 'State Net marks some text on this page as AI-generated.'),
				capture.topics.length > 0 && h('p', { class: 'quiet' }, `Topics: ${capture.topics.join(', ')}`),
				h('button', { class: 'text-button', type: 'button', onClick: () => { title.value ||= capture.title; summary.value ||= capture.abstract; keep(); } }, 'Use as a starting point')),
			field('Title', title), field('Summary', summary), selectionControls({ tabId: current.tabId, url: current.pageUrl }, summary, keep, 100000), field('Primary subject', primary), products.element, sectors.element,
			h('div', { class: 'field' }, 'Secondary subjects', h('div', { class: 'subject-list' }, boxes.map(({ item, box }) => h('label', {}, box, item.label))))),
		h('div', { class: 'section' }, h('h2', {}, 'Details'),
			h('div', { class: 'pair' }, field('Bill number', number), field('Sponsor', sponsor)),
			field('Location', location),
			h('div', { class: 'pair' }, field('Introduced', introduced), field('Approved', approved)),
			field('Effective dates', effective),
			dates.introducedFromPrefile && h('p', { class: 'quiet' }, 'Introduced uses the prefiling date; State Net shows no introduction yet.'),
			dates.vetoedDate && h('p', { class: 'quiet' }, `Vetoed ${showDate(dates.vetoedDate)}, so Approved is blank.`),
			dates.approvedBy && h('p', { class: 'quiet' }, `Approved comes from "${dates.approvedBy}"${dates.lawNumber ? ` Law number: ${dates.lawNumber}.` : ''}`)),
		h('div', { class: 'section' }, h('h2', {}, 'Bill actions'), capture.actions?.length ? [h('p', { class: 'quiet' }, 'Click any wording to edit it.'), picker.element] : h('p', { class: 'quiet' }, 'State Net shows no actions.')),
		h('div', { class: 'section' }, h('h2', {}, 'Full text'), textSummary(capture)));
	const save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save as draft');
	form.append(h('div', { class: 'save-bar' }, save));
	render(billHead(current), cautions(current), form, copyData());
}

function textSummary(capture) {
	if (!capture.text) return h('p', { class: 'quiet' }, capture.textUnavailable ? 'State Net has no text for this yet. You can save now and add it later.' : 'The text was not read. Choose "Read again" to retry.');
	const words = plainText(capture.text.blocks).split(/\s+/).length;
	return h('div', { class: 'stack' }, h('p', {}, `${capture.text.version.label} will be saved, ${plural(words, 'word')}.`),
		h('details', {}, h('summary', {}, 'Preview'), h('div', { class: 'diff' }, capture.text.blocks.slice(0, 60).map(block => h('p', {}, block.runs.map(([text, mark]) => mark ? h(mark, {}, text) : text))), capture.text.blocks.length > 60 && h('p', { class: 'skipped' }, `${plural(capture.text.blocks.length - 60, 'more paragraph')} will be saved`))));
}

function copyData() {
	return h('button', { class: 'text-button', type: 'button', onClick: async event => {
		const button = event.currentTarget;
		await navigator.clipboard.writeText(JSON.stringify(current.capture, null, 2));
		button.textContent = 'Copied';
	} }, 'Copy captured data (JSON)');
}

/* ---------- workflows 2 and 3: bill already on the site ---------- */

function newerText({ capture, site }) {
	const newest = capture.versions[0];
	if (!newest) return '';
	if (!site.textVersion) return 'none stored';
	return site.textVersion.label !== newest.label && newest.date >= (site.textVersion.date || '') ? 'newer version' : '';
}

function renderMatched() {
	const { capture, site } = current;
	const comparison = capture.actions && compareActions(capture.actions, site.actions, site.dismissedActionKeys);
	const text = newerText(current);
	const waiting = comparison ? comparison.fresh.length + comparison.possible.length : 0;
	current.tab ||= !waiting && text ? 'text' : 'actions';
	const tab = (name, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(current.tab === name), onClick: () => { current.tab = name; renderMatched(); } }, label);
	render(billHead(current), cautions(current),
		h('div', { class: 'tabs-row', role: 'tablist' }, tab('actions', waiting ? `Actions (${waiting} new)` : 'Actions'), tab('text', text ? `Text (${text})` : 'Text')),
		current.tab === 'actions' ? timelineView(comparison) : textView(), copyData());
}

/** Dates State Net can supply that differ from the site. Never pre-checked over an existing value. */
function milestoneChoices({ capture, site }) {
	const found = milestones(capture.actions || [], capture.effectiveDates);
	const list = value => [].concat(value || []).join(', ');
	return [['introducedDate', 'Introduced'], ['approvedDate', 'Approved'], ['effectiveDates', 'Effective']].filter(([key]) => list(found[key]) && list(found[key]) !== list(site[key]))
		.map(([key, label]) => ({ key, value: found[key], box: h('input', { type: 'checkbox', checked: !list(site[key]) }), text: list(site[key]) ? `Change ${label} from ${list(site[key])} to ${list(found[key])}` : `Set ${label} to ${list(found[key])}` }));
}

function timelineView(comparison) {
	const context = current;
	const { capture, site } = current;
	if (!comparison) return h('p', {}, 'The timeline was not read. Choose "Read again" to retry.');
	const order = [...comparison.fresh.map(action => ({ action, checked: isKeyAction(action.kind) })),
		...comparison.possible.map(({ action, site: match }) => ({ action, checked: false, note: `May already be there as "${match.text}" (${showDate(match.date)})` }))];
	const position = new Map(capture.actions.map((action, index) => [action.key, index]));
	order.sort((a, b) => position.get(a.action.key) - position.get(b.action.key));
	const picker = actionPicker(order, context.draft.timeline?.actions);
	const dates = milestoneChoices(current);
	for (const item of dates) item.box.checked = context.draft.timeline?.dates?.[item.key] ?? item.box.checked;
	const save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', onClick: event => submit(event.currentTarget, async () => {
		const actions = picker.selected(), dismissedActionKeys = picker.unselectedKeys();
		const chosen = Object.fromEntries(dates.filter(item => item.box.checked).map(item => [item.key, item.value]));
		const result = await backend.updateTimeline(site.id, { revision: site.revision, stateNetId: capture.identity.id, stateNetUrl: capture.url, actions, dismissedActionKeys, checkedThrough: checkedThrough(capture), milestones: chosen });
		const saved = await backend.get(site.id);
		if (current !== context) return;
		delete current.draft.timeline;
		await saveDraft(capture.identity.id, current.draft);
		if (current !== context) return;
		current.site = saved;
		renderBill();
		const added = result.added ?? actions.length, changes = Object.keys(chosen).length;
		showResult(added || changes ? `Timeline updated. ${[added && `${plural(added, 'action')} added`, changes && `${plural(changes, 'date')} set`].filter(Boolean).join(', ')}. Review the draft in Nicotine360 to publish.` : 'Marked as reviewed. Nothing was added.', 'alert-success', result.editUrl);
	}) });
	const label = () => {
		const actions = picker.selected().length, changes = dates.filter(item => item.box.checked).length;
		save.textContent = [actions && `Add ${plural(actions, 'action')}`, changes && `${actions ? 'update' : 'Update'} ${plural(changes, 'date')}`].filter(Boolean).join(', ') || 'Mark as reviewed, add nothing';
	};
	const simple = (items, title) => items.length > 0 && h('details', {}, h('summary', {}, `${title} (${items.length})`), h('div', { class: 'actions-list' }, items.map(item => h('div', { class: 'action plain' }, h('time', {}, showDate(item.date)), h('div', {}, item.text)))));
	const keep = () => {
		context.draft = { ...context.draft, timeline: { actions: picker.snapshot(), dates: Object.fromEntries(dates.map(item => [item.key, item.box.checked])) } };
		saveDraft(capture.identity.id, context.draft); label();
	};
	const element = h('div', { class: 'stack', onChange: keep, onInput: keep },
		dates.length > 0 && h('div', { class: 'stack' }, h('h3', {}, 'Dates'), dates.map(item => h('label', { class: 'milestone' }, item.box, item.text))),
		order.length ? [h('h3', {}, 'Not on Nicotine360 yet'), h('p', { class: 'quiet' }, 'Click any wording to edit it. Anything left unchecked is remembered as skipped.'), picker.element] : h('p', {}, 'No new State Net actions.'),
		simple(comparison.matched.map(({ site: item }) => item), 'Already there'),
		simple(comparison.skipped, 'Skipped earlier'),
		simple(comparison.siteOnly, 'Only on Nicotine360, left as is'),
		h('div', { class: 'save-bar' }, save));
	picker.element.addEventListener('change', label);
	label();
	return element;
}

async function blocksFor(index) {
	const { texts, tabId, key } = current;
	if (!texts.has(index)) {
		const { blocks } = await exclusively(() => ask(tabId, 'readVersion', index));
		if (current.key !== key) throw new Error('You moved to another bill.');
		texts.set(index, blocks);
	}
	return texts.get(index);
}

function textView() {
	const context = current;
	const { capture, site, draft } = current;
	if (!capture.versions.length) return h('p', { class: 'quiet' }, capture.textUnavailable ? 'State Net has no text for this bill yet.' : 'The text was not read. Choose "Read again" to retry.');
	const stored = site.textVersion?.plain;
	const options = capture.versions.map(version => h('option', { value: String(version.index) }, version.label));
	const from = h('select', { class: 'select select-bordered select-sm' }, stored && h('option', { value: 'site' }, `Nicotine360 copy (${site.textVersion.label || 'no version noted'})`), options.map(option => option.cloneNode(true)));
	const to = h('select', { class: 'select select-bordered select-sm' }, options);
	to.value = '0';
	if (!stored) from.value = String(capture.versions.length - 1);
	const output = h('div', { class: 'stack' });

	const keep = () => { current.draft = { ...current.draft, siteTitle: title.value, siteSummary: summary.value, note: note.value }; saveDraft(capture.identity.id, current.draft); label(); };
	const title = input({ value: draft.siteTitle ?? site.title ?? '', onInput: keep });
	const summary = h('textarea', { class: 'textarea textarea-bordered', rows: '7', onInput: keep }, draft.siteSummary ?? site.summary ?? '');
	const note = h('textarea', { class: 'textarea textarea-bordered', rows: '2', onInput: keep, placeholder: 'What changed in this version' }, draft.note || '');
	const selection = selectionControls({ tabId: current.tabId, url: current.pageUrl }, summary, keep, 100000);
	const save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', onClick: event => submit(event.currentTarget, async () => {
		const version = capture.versions[Number(to.value)];
		const payload = { revision: site.revision, stateNetId: capture.identity.id, stateNetUrl: capture.url, textVersion: await textPayload(version, await blocksFor(version.index)), title: title.value.trim(), summary: summary.value.trim(), summaryChanged: edited(), changeNote: note.value.trim() };
		const result = await backend.saveVersion(site.id, payload);
		await clearDraft(capture.identity.id);
		const saved = await backend.get(site.id);
		if (current !== context) return;
		current.draft = {};
		current.site = saved;
		renderBill();
		showResult(`Saved ${version.label}${payload.summaryChanged ? ' and your summary changes' : '. The summary is unchanged'}. Review the draft in Nicotine360 to publish.`, 'alert-success', result.editUrl);
	}) });
	const edited = () => summary.value.trim() !== (site.summary || '').trim() || title.value.trim() !== (site.title || '').trim();
	const label = () => { save.textContent = edited() ? 'Save this text and my summary changes' : 'Save this text, keep the summary'; };
	label();

	let run = 0;
	const compare = async () => {
		const mine = ++run;
		save.disabled = true;
		output.replaceChildren(h('p', { class: 'quiet' }, 'Comparing…'));
		try {
			// One at a time: both reads use the same State Net page.
			const before = from.value === 'site' ? paragraphs(stored) : (await blocksFor(Number(from.value))).map(blockText).filter(Boolean);
			const after = (await blocksFor(Number(to.value))).map(blockText).filter(Boolean);
			if (mine !== run) return;
			output.replaceChildren(...diffView(diffParagraphs(before, after)));
			save.disabled = false;
		} catch (error) {
			if (mine === run) output.replaceChildren(h('p', { class: 'warn' }, error.message), h('button', { class: 'text-button', type: 'button', onClick: compare }, 'Try again'));
		}
	};
	from.addEventListener('change', compare);
	to.addEventListener('change', compare);
	compare();

	return h('div', { class: 'stack' },
		h('div', { class: 'pair' }, field('Compare', from), field('With', to)), output,
		h('div', { class: 'section' }, field('Title', title), field('Summary', summary), selection, h('p', { class: 'quiet' }, 'Editing the summary here replaces its formatting with plain paragraphs. Use Nicotine360 to keep or edit rich formatting.'), field('Change note', note)),
		h('div', { class: 'save-bar' }, save));
}

function diffView(diff) {
	if (diff.identical) return [h('p', {}, 'The wording is the same in both.')];
	const counts = [diff.changed && `${diff.changed} edited`, diff.added && `${diff.added} added`, diff.removed && `${diff.removed} removed`].filter(Boolean).join(', ');
	const { rows } = diff;
	const near = new Set();
	rows.forEach((row, index) => { if (row.type !== 'same') for (let i = index - 1; i <= index + 1; i++) near.add(i); });
	const box = h('div', { class: 'diff', tabindex: '0', 'aria-label': 'Changes between versions' });
	const short = text => text.length > 240 ? `${text.slice(0, 240)}…` : text;
	const draw = row => row.type === 'same' ? h('p', { class: 'context' }, short(row.text))
		: row.type === 'add' ? h('ins', { class: 'whole' }, row.text) : row.type === 'remove' ? h('del', { class: 'whole' }, row.text)
			: h('p', {}, row.parts.map(([type, text]) => type === 'same' ? text : h(type, {}, text)));
	const STEP = 150;
	let index = 0;
	const more = () => {
		let drawn = 0, skipped = 0;
		const nodes = [];
		const gap = () => { if (skipped) nodes.push(h('p', { class: 'skipped' }, `${plural(skipped, 'unchanged paragraph')}`)); skipped = 0; };
		for (; index < rows.length && drawn < STEP; index++) {
			if (!near.has(index)) { skipped++; continue; }
			gap(); nodes.push(draw(rows[index])); drawn++;
		}
		gap();
		const remaining = rows.slice(index).filter(row => row.type !== 'same').length;
		if (remaining) nodes.push(h('button', { class: 'text-button', type: 'button', onClick: event => { event.currentTarget.remove(); more(); } }, `Show more (${plural(remaining, 'change')} left)`));
		box.append(...nodes);
	};
	more();
	return [h('p', {}, `Paragraphs: ${counts}.`), box];
}

/* ---------- following the editor ---------- */

async function reread() {
	if (!active || !ready || reading) return;
	const tab = await stateNetTab();
	if (!tab) { showResult('Open the bill in State Net, then choose "Read again".'); return; }
	current = null;
	await follow();
}

async function follow() {
	if (!active || !ready || reading || document.hidden) return;
	const tab = await stateNetTab();
	if (!tab) {
		const showing = current?.capture || current?.rows;
		awayNote.classList.toggle('hidden', !showing);
		if (showing) awayNote.textContent = 'You are on another tab. This panel still shows the last State Net page.';
		else if (current?.key !== 'idle') { current = { key: 'idle' }; render(h('div', { class: 'stack' }, h('h2', {}, 'Open State Net to begin'), h('p', {}, 'Go to a bill, or to your Tracking Console to check a whole page of bills.'))); }
		return;
	}
	let signature;
	try { signature = await ask(tab.id, 'signature'); } catch { return; } // page still loading
	if (!active || !ready || reading) return;
	awayNote.classList.add('hidden');
	if (!signature.ready || (current?.key === signature.key && current.tabId === tab.id)) return;
	if (signature.kind === 'bill') return loadBill(tab.id, signature.key);
	if (signature.kind === 'list') return loadList(tab.id, signature.key);
	loadId++;
	current = { key: signature.key, tabId: tab.id };
	clearResult();
	if (signature.kind === 'unavailable') {
		render(h('div', { class: 'stack' }, h('h2', {}, 'State Net is temporarily unavailable'), h('p', {}, 'State Net is showing a maintenance or service notice. News, Research, Inbox and Recent still work. Return to Bills when State Net is available.'), h('button', { class: 'text-button', type: 'button', onClick: reread }, 'Check State Net again')));
		return;
	}
	render(signature.kind === 'regulation' ? h('p', {}, 'This is a regulation. The clipper handles bills only.') : h('p', {}, 'Open a bill, or your Tracking Console, to continue.'));
}

async function start() {
	mode = await getMode();
	backend = await getBackend();
	taxonomy = null;
	current = null;
	document.getElementById('modeNote').classList.toggle('hidden', mode !== 'demo');
	if (mode === 'live' && !isSignedIn(await getSettings())) {
		current = { key: 'signed-out' };
		render(h('div', { class: 'stack' }, h('p', {}, 'Connect to Nicotine360 to match and save bills.'), h('button', { class: 'btn btn-primary btn-sm w-fit', type: 'button', onClick: () => chrome.runtime.openOptionsPage() }, 'Open settings')));
		return false;
	}
	return true;
}

document.getElementById('optionsButton')?.addEventListener('click', () => chrome.runtime.openOptionsPage());
document.getElementById('rereadButton').addEventListener('click', reread);

export async function activate(staffId) {
	active = true;
	if (owner !== staffId || !backend) {
		owner = staffId;
		reviewQueue = (await chrome.storage.local.get(queueKey()))[queueKey()] || null;
		ready = await start();
	} else ready = isSignedIn(await getSettings());
	await follow();
	drawQueue();
}
export function deactivate() { active = false; }
export function forgetDraft(staffId, id) { if (owner === staffId && current?.capture?.identity.id === id) { current = null; loadId++; } }
// Do not reset the current form when a connection expires or is renewed.
async function tick() {
	try { if (active && ready) await follow(); } catch (error) { if (!current?.capture) renderFailure(error); }
	setTimeout(tick, 800);
}
setTimeout(tick, 800);
