// statenet/reader.js — reads the State Net page the editor has open.
//
// Injected on demand by panel.js (chrome.scripting.executeScript), never as a
// standing content script. It only does what a person could do on the page:
// read what is displayed, and click State Net's own tabs and version menu.
// It makes no requests of its own and never touches Tracking Center controls
// (priority, position, tags, commentary, suppress).
//
// Every State Net selector is in SEL, so a State Net redesign is a one-place fix.
(() => {
	if (window.__n360StateNet) return;
	const SEL = {
		heading: '.reader-title-header h4',
		header: '.reader-title-header',
		meta: '.cr_meta-container',
		metaSpacer: 'cr_content-meta-spacer',
		status: '.br_bill-status-wrapper',
		statusDetail: '.br_bill-committee-wrapper',
		title: '.br_bill-title',
		abstract: '.cr_content-summary-text',
		topic: '.sr_topic-item',
		related: 'a.related-bills-bill',
		tab: '.cr_tabs-bar-tab',
		currentTab: '.cr_tabs-bar-tab.current',
		primarySponsor: '.PartisanBreakdown_primary-author-container',

		timeline: '#bill-reader-timeline',
		timelineButton: '.Timeline_Button',
		stage: '.tl_stage-wrapper',
		stageTitle: '.tl_stage-toggle-title',
		// Future reminders ("Session Convenes") are .upcoming-deadline rows, not
		// .tl_stage-action, so they are never picked up as bill actions.
		action: '.tl_stage-action',
		actionDay: '.tl_sd-monty-day', // State Net's own spelling
		actionYear: '.tl_sd-year',
		actionText: '.tl_stage-action-description',
		actionDot: '.tl_dot',

		versionButton: '.TextVersion_DropdownButton',
		versionItem: '.cr_text-versions-wrapper .DropdownListItem',
		article: '#xml-text-display article', // State Net's AI summary sits outside this
		noText: '#NoText',

		listEntry: '.ResultsListEntry',
		listTitle: 'a.sr_le-title',
		listBillTitle: '.ResultsListEntry_Attribute.title',
		listAction: '.LatestAction_list-item',
		listActionDate: '.LatestAction_date',
		listPage: '.Pagination_PageNumber',
	};

	const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
	const clean = value => String(value || '').replace(/[\s ]+/g, ' ').trim();
	const $ = (selector, root = document) => root.querySelector(selector);
	const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
	const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

	async function until(test, timeout = 10000, every = 100) {
		const end = Date.now() + timeout;
		for (;;) {
			const value = test();
			if (value) return value;
			if (Date.now() > end) return null;
			await sleep(every);
		}
	}

	/** "Nov 19, 2025", "JUNE 17" + "2025", "04/01/2026" -> "2025-11-19" */
	function isoDate(text) {
		const value = clean(text);
		let m = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
		if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
		m = value.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
		const month = m && MONTHS[m[1].toUpperCase()];
		return month ? `${m[3]}-${String(month).padStart(2, '0')}-${m[2].padStart(2, '0')}` : '';
	}

	/** /usa/legislation/WI/2025000/A/211/text -> its parts. The address is the
	 * most reliable identity on the page: list rows omit the year. */
	function identify(path = location.pathname) {
		const m = path.match(/^\/usa\/legislation\/([A-Z]{2})\/(\d{4})([^/]*)\/([^/]+)\/([^/]+)/);
		if (!m) return null;
		const [, state, year, suffix, type, number] = m;
		return { id: `${state}/${year}${suffix}/${type}/${number}`, state, sessionCode: year + suffix, sessionYear: Number(year), special: !/^0*$/.test(suffix), type, number };
	}
	const billUrl = id => `${location.origin}/usa/legislation/${id}`;

	function assertSameBill(id) {
		if (identify()?.id !== id) throw new Error('State Net moved to a different page while this bill was being read.');
	}

	function readHeader() {
		const identity = identify();
		const header = $(SEL.header);
		if (!identity || !header) throw new Error('No bill is open on this page.');
		const heading = clean($(SEL.heading)?.textContent);

		// First meta line: citation | sponsor and N Co-sponsors | status | detail
		const meta = $$(SEL.meta, header)[0];
		const groups = [[]];
		for (const node of meta?.childNodes || []) {
			if (node.classList?.contains(SEL.metaSpacer)) groups.push([]);
			else if (clean(node.textContent)) groups.at(-1).push(node);
		}
		const isStatus = node => node.matches?.(`${SEL.status}, ${SEL.statusDetail}`);
		const sponsorGroup = groups.slice(1).find(group => group.length && !group.some(isStatus)) || [];
		const coSponsors = sponsorGroup.map(node => clean(node.textContent).match(/^(\d+) Co-?sponsors?$/i)).find(Boolean);

		const effectiveLine = $$(SEL.meta, header).map(node => clean(node.textContent)).find(text => /^Effective Dates?:/i.test(text)) || '';
		return {
			identity,
			url: billUrl(identity.id),
			heading,
			citation: clean(groups[0].map(node => node.textContent).join(' ')),
			sessionLabel: heading.match(/\(([^()]+)\)$/)?.[1] || String(identity.sessionYear),
			sponsor: sponsorGroup.length ? clean(sponsorGroup[0].textContent) : '',
			coSponsorCount: coSponsors ? Number(coSponsors[1]) : 0,
			status: clean($(SEL.status, header)?.textContent),
			statusDetail: clean($(SEL.statusDetail, header)?.textContent),
			title: clean($(SEL.title, header)?.textContent),
			abstract: clean($(SEL.abstract, header)?.textContent),
			abstractIsAi: /AI-generated/i.test(header.textContent),
			topics: $$(SEL.topic, header).map(node => clean(node.textContent)).filter(Boolean),
			related: $$(SEL.related, header).map(node => ({ id: identify(node.pathname)?.id || '', label: clean(node.textContent) })).filter(item => item.id),
			effectiveDates: [...new Set((effectiveLine.match(/\d{1,2}\/\d{1,2}\/\d{4}/g) || []).map(isoDate).filter(Boolean))],
		};
	}

	const currentTab = () => clean($(SEL.currentTab)?.textContent);
	async function openTab(name) {
		if (currentTab() === name) return true;
		const tab = $$(SEL.tab).find(node => clean(node.textContent) === name);
		if (!tab) return false;
		tab.click();
		return !!(await until(() => currentTab() === name, 5000));
	}

	async function readSponsorLastName() {
		if (!(await openTab('Overview'))) return '';
		const node = await until(() => $(SEL.primarySponsor), 5000);
		// "Gustafson -" followed by a party badge element
		const own = [...(node?.childNodes || [])].filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.textContent).join(' ');
		return clean(own).replace(/\s*-\s*$/, '');
	}

	async function readTimeline() {
		if (!(await openTab('Timeline'))) throw new Error('The Timeline tab did not open.');
		await until(() => $(SEL.timeline) && $(SEL.action), 8000);
		if (!$(SEL.timeline)) throw new Error('The timeline did not load.');
		let count = -1;
		await until(() => { const now = $$(SEL.action).length; const settled = now === count; count = now; return settled; }, 4000, 200);

		// Collapsed stages stay in the DOM, so nothing needs expanding.
		const rows = [];
		for (const stage of $$(SEL.stage, $(SEL.timeline))) {
			const title = clean($(SEL.stageTitle, stage)?.textContent);
			for (const action of $$(SEL.action, stage)) {
				const text = $(SEL.actionText, action)?.cloneNode(true);
				text?.querySelectorAll(SEL.actionDot).forEach(dot => dot.remove());
				rows.push({
					date: isoDate(`${clean($(SEL.actionDay, action)?.textContent)} ${clean($(SEL.actionYear, action)?.textContent)}`),
					text: clean(text?.textContent),
					stage: title,
				});
			}
		}
		// The sort button names the order it would switch TO.
		const newestFirst = $$(SEL.timelineButton).some(button => /^Oldest to Newest/i.test(clean(button.textContent)));
		return newestFirst ? rows.reverse() : rows;
	}

	/** Versions exist in the DOM only while the menu is open. */
	async function withVersionMenu(use) {
		const button = $(SEL.versionButton);
		if (!button) return null;
		if (!$(SEL.versionItem)) button.click();
		const items = await until(() => { const found = $$(SEL.versionItem); return found.length ? found : null; }, 3000);
		const result = items ? await use(items) : null;
		if ($(SEL.versionItem)) { $(SEL.versionButton)?.click(); await until(() => !$(SEL.versionItem), 1000); }
		return result;
	}

	function parseVersion(label, index) {
		const m = clean(label).match(/^(.*?)\s+-\s+([A-Za-z]+\.? \d{1,2}, \d{4})$/);
		return { index, label: clean(label), type: m ? m[1] : clean(label), date: m ? isoDate(m[2]) : '' };
	}

	/** Bill text as paragraphs of [text, mark] runs. mark is '' | 'ins' | 'del',
	 * from State Net's <u class="ins"> and <strike>: changes to existing LAW,
	 * not changes between versions of the bill. */
	function articleToBlocks(article) {
		const blocks = [];
		let runs = [], kind = '';
		const BLOCK = /^(P|DIV|TABLE|THEAD|TBODY|TR|UL|OL|LI|H[1-6]|SECTION|BLOCKQUOTE|PRE|HR)$/;
		const push = (text, mark) => {
			const value = text.replace(/[\s ]+/g, ' ');
			if (!value) return;
			const last = runs.at(-1);
			if (last && last[1] === mark) last[0] = (last[0] + value).replace(/ {2,}/g, ' ');
			else runs.push([value, mark]);
		};
		const flush = () => {
			if (runs.length) { runs[0][0] = runs[0][0].replace(/^ /, ''); runs.at(-1)[0] = runs.at(-1)[0].replace(/ $/, ''); }
			runs = runs.filter(([text]) => text);
			if (runs.some(([text]) => text.trim())) blocks.push(kind ? { runs, kind } : { runs });
			runs = [];
		};
		const walk = (node, mark) => {
			for (const child of node.childNodes) {
				if (child.nodeType === Node.TEXT_NODE) { push(child.textContent, mark); continue; }
				if (child.nodeType !== Node.ELEMENT_NODE || child.matches('script, style, svg, img, .code-link-icon, .text-id')) continue;
				const tag = child.tagName;
				if (tag === 'BR') { flush(); continue; }
				if (tag === 'TR') {
					flush(); kind = 'row';
					[...child.children].forEach((cell, index) => { if (index) push(' | ', ''); walk(cell, mark); });
					flush(); kind = ''; continue;
				}
				const nextMark = /^(STRIKE|DEL|S)$/.test(tag) ? 'del' : tag === 'INS' || (tag === 'U' && child.classList.contains('ins')) ? 'ins' : mark;
				const isBlock = BLOCK.test(tag) && kind !== 'row';
				if (isBlock) { flush(); if (child.classList.contains('center')) kind = 'center'; }
				walk(child, nextMark);
				if (isBlock) { flush(); if (kind === 'center') kind = ''; }
			}
		};
		walk(article, '');
		flush();
		return blocks;
	}

	/** Reads one version. index 0 is State Net's newest. */
	async function readText(index, id) {
		if (!(await openTab('Text'))) throw new Error('The Text tab did not open.');
		const ready = () => $(SEL.noText) || clean($(SEL.article)?.textContent);
		if (!(await until(ready, 20000))) throw new Error('The bill text did not load.');
		if ($(SEL.noText)) return { versions: [], version: null, blocks: [] };

		const before = $(SEL.article);
		const menu = await withVersionMenu(items => {
			const versions = items.map((item, i) => parseVersion(item.textContent, i));
			const target = items[index];
			if (!target) throw new Error('That version is no longer listed.');
			const alreadyOpen = target.classList.contains('selected');
			if (!alreadyOpen) target.click();
			return { versions, alreadyOpen };
		});
		const versions = menu?.versions || [];
		if (menu && !menu.alreadyOpen) {
			// State Net removes the old article, then mounts a new one.
			const swapped = await until(() => { const now = $(SEL.article); return now && now !== before && clean(now.textContent) && clean($(SEL.versionButton)?.textContent) === versions[index].label; }, 20000);
			if (!swapped) throw new Error(`"${versions[index].label}" did not load.`);
		}
		let size = -1;
		await until(() => { const now = $(SEL.article)?.textContent.length; const settled = now && now === size; size = now; return settled; }, 10000, 200);
		assertSameBill(id);
		return { versions, version: versions[index] || { index: 0, label: 'Text', type: 'Text', date: '' }, blocks: articleToBlocks($(SEL.article)) };
	}

	async function restoring(id, work) {
		const start = currentTab();
		try { return await work(); } finally {
			if (start && identify()?.id === id) await openTab(start);
		}
	}

	const api = {
		/** Cheap check the panel repeats to notice navigation and list paging. */
		signature() {
			const heading = [document.title, $('h1')?.textContent, $('h2')?.textContent].join(' ');
			if (!$(SEL.heading) && /\b(?:(?:scheduled|undergoing|down for)\s+maintenance|(?:service|site|state\s*net).{0,40}(?:maintenance|temporarily unavailable))\b/i.test(heading)) return { kind: 'unavailable', key: `unavailable:${location.pathname}`, ready: true };
			const identity = identify();
			if (identity) return { kind: 'bill', key: `bill:${identity.id}`, id: identity.id, ready: !!$(SEL.heading) };
			if (/^\/usa\/regulation\//.test(location.pathname)) return { kind: 'regulation', key: `regulation:${location.pathname}`, ready: true };
			const entries = $$(`${SEL.listEntry} ${SEL.listTitle}`);
			if (entries.length) return { kind: 'list', key: `list:${entries.map(a => a.pathname).join()}`, ready: true };
			return { kind: 'other', key: `other:${location.pathname}`, ready: true };
		},

		/** Header, full timeline, version list and newest text, then back to the tab the editor was on. */
		async readBill() {
			if (!(await until(() => $(SEL.heading), 10000))) throw new Error('The bill page did not finish loading.');
			const header = readHeader();
			const id = header.identity.id;
			const warnings = [];
			const attempt = async (work, fallback, label) => {
				try { const value = await work(); assertSameBill(id); return value; } catch (error) {
					assertSameBill(id);
					warnings.push(`${label}: ${error.message}`);
					return fallback;
				}
			};
			return restoring(id, async () => {
				// Only a person has a surname to look up ("Nate Gustafson (R-055)").
				const sponsorLastName = /\(.+\)$/.test(header.sponsor) ? await attempt(readSponsorLastName, '', 'Sponsor surname') : '';
				const actions = await attempt(readTimeline, null, 'Timeline');
				const text = await attempt(() => readText(0, id), null, 'Bill text');
				return { ...header, sponsorLastName, actions, versions: text?.versions || [], text: text?.version ? { version: text.version, blocks: text.blocks } : null, textUnavailable: !!text && !text.version, warnings };
			});
		},

		async readVersion(index) {
			const id = identify()?.id;
			if (!id) throw new Error('No bill is open on this page.');
			return restoring(id, async () => { const { version, blocks } = await readText(index, id); return { version, blocks }; });
		},

		/** The rows on the page currently shown; paging is left to the editor. */
		readList() {
			const bills = [];
			let regulations = 0;
			for (const entry of $$(SEL.listEntry)) {
				const link = $(SEL.listTitle, entry);
				const identity = link && identify(link.pathname);
				if (!identity) { regulations++; continue; }
				const actions = $$(SEL.listAction, entry).map(item => {
					const date = $(SEL.listActionDate, item);
					return date && { date: isoDate(clean(date.textContent).replace(/:$/, '')), text: clean(item.textContent.slice(date.textContent.length)) };
				}).filter(Boolean);
				bills.push({
					identity, url: billUrl(identity.id),
					heading: clean(link.textContent),
					title: clean($(SEL.listBillTitle, entry)?.textContent),
					latestAction: actions[0] || null,
				});
			}
			return { bills, regulations };
		},
	};

	// Multiple panels can inspect the same tab. Serialize operations which switch
	// State Net tabs/version menus so one read cannot interrupt another.
	let queue = Promise.resolve();
	window.__n360StateNet = (method, ...args) => {
		const run = async () => {
			try { return { ok: true, value: await api[method](...args) }; } catch (error) { return { ok: false, error: error.message }; }
		};
		if (method === 'signature') return run();
		return queue = queue.then(run, run);
	};
})();
