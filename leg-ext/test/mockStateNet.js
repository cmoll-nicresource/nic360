// A stand-in for State Net with the class names, structure and behavior seen on
// the live site on 2026-12-15. Serves /track and /usa/legislation/... pages.
export const BILLS = {
	'WI/2025000/A/211': {
		heading: 'Wisconsin Assembly Bill 211 (2025-2026)', citation: '(2025) WI A 211', sponsor: 'Nate Gustafson (R-055)', last: 'Gustafson', co: 36, status: 'Vetoed', detail: 'Vetoed by Governor',
		title: 'Exempting Tobacco Bars from the Public Smoking Ban', abstract: 'Exempts tobacco bars from the public smoking ban.', topics: ['Tobacco Industry & Sales', 'Indoor Air Quality'], related: 'WI/2025000/S/211',
		stages: [['INTRODUCED', [['APR 23', 2025, 'INTRODUCED.'], ['APR 23', 2025, 'To ASSEMBLY Committee on STATE AFFAIRS.'], ['JUNE 17', 2025, 'Public Hearing held.']]],
			['1ST COMMITTEE', [['JULY 8', 2025, 'From ASSEMBLY Committee on STATE AFFAIRS:  Recommended passage.'], ['JULY 8', 2025, 'To ASSEMBLY Committee on RULES.'], ['SEP 11', 2025, 'In ASSEMBLY.  Amendment no. 1 adopted.']]],
			['1ST CHAMBER', [['SEP 11', 2025, 'In ASSEMBLY.  Read third time.  Passed ASSEMBLY.  *****To SENATE.']]],
			['2ND CHAMBER', [['NOV 18', 2025, 'In SENATE.  Read third time.  Passed SENATE.'], ['NOV 19', 2025, 'Ordered Enrolled.']]],
			['TO EXECUTIVE', [['DEC 4', 2025, '*****To GOVERNOR.']]], ['EXECUTIVE', [['DEC 5', 2025, 'Vetoed by GOVERNOR.'], ['MAY 12', 2026, 'In ASSEMBLY.  Placed on Calendar.']]]],
		versions: [['Enrolled - Nov 19, 2025', `<p class="center"><b>2025 WISCONSIN ACT</b></p><p class="indent">An Act <i><b>to create</b></i> 101.123 (3) (n) of the statutes; <b>relating to:</b> exempting tobacco bars from the public smoking ban.</p><p class="indent">The people of the state of Wisconsin, represented in senate and assembly, do enact as follows:</p><p class="indent"><b>Section 1.</b> <a></a><a class="code-link-icon">101.123<img class="code-link-icon-img"></a>101.123 (3) (n) of the statutes is created to read:</p><p class="indent">101.123 <b>(3)</b> (n) A tobacco bar that satisfies all of the following:</p><p>1. The tobacco bar came into existence on or after June 4, 2009.</p><p>2. Only the smoking of cigars and pipes is allowed in the tobacco bar.</p><p>3. The tobacco bar is not a retail food establishment, as defined in s. 97.30 (1) (c).</p><p>4. A notice that smoking of cigars and pipes is allowed on the premises is displayed in a conspicuous place in the tobacco bar.</p><p>5. Persons under the age of 21 are prohibited from entering the tobacco bar premises.</p>`],
			['Introduced - Apr 23, 2025', `<p class="center">2025 ASSEMBLY BILL 211</p><p class="indent">An Act <i><b>to create</b></i> 101.123 (3) (n) of the statutes; <b>relating to:</b> exempting tobacco bars from the public smoking ban.</p><p class="indent">The people of the state of Wisconsin, represented in senate and assembly, do enact as follows:</p><p class="indent"><b>Section 1.</b> 101.123 (3) (n) of the statutes is created to read:</p><p class="indent">101.123 <b>(3)</b> (n) A tobacco bar that satisfies all of the following:</p><p>1. The tobacco bar came into existence on or after June 4, 2009.</p><p>2. Only the smoking of cigars and pipes is allowed in the tobacco bar.</p><p>3. The tobacco bar is not a retail food establishment, as defined in s. 97.30 (1) (c).</p>`]],
	},
	'SC/2025000/H/4303': {
		heading: 'South Carolina House Bill 4303 (2025-2026)', citation: '(2025) SC H 4303', sponsor: 'Gil Gatch (R-094)', last: 'Gatch', co: 2, status: 'Enacted', detail: 'Chaptered', effective: '10/01/2025, 07/01/2026', title: 'Sample Title', abstract: 'Sample abstract.', topics: [],
		stages: [['INTRODUCED', [['APR 3', 2025, 'INTRODUCED.']]], ['2ND CHAMBER', []], ['CONCURRENCE', [['MAY 13', 2026, 'Passed SENATE.  *****To HOUSE for concurrence.'], ['MAY 14', 2026, 'HOUSE concurred in SENATE amendments.']]], ['EXECUTIVE', [['MAY 19', 2026, 'Signed by GOVERNOR.'], ['JUNE 3', 2026, 'Act No. 234']]]],
		versions: [['Enacted - June 3, 2026', '<p>SECTION 1. A retailer <strike>may</strike> <u class="ins">shall</u> collect the tax.</p><table><tr><td>Cigars</td><td>5%</td></tr></table>']],
	},
	'MO/2027000/H/214': {
		heading: 'Missouri House Bill 214 (2027)', citation: '(2027) MO H 214', sponsor: 'Adrian Plank (D-047)', last: 'Plank', co: 0, status: 'Pending', detail: 'HOUSE', title: 'Smoking Regulations', abstract: 'Modifies provisions relating to smoking regulations.', topics: ['Indoor Air Quality'],
		stages: [['INTRODUCED', [['DEC 1', 2026, 'PREFILED.']]]], upcoming: ['JAN 6', 2027, 'Session Convenes'],
		versions: [['Prefiled - Dec 1, 2026', '<p>Be it enacted by the General Assembly of the State of Missouri.</p>']],
	},
	'NV/2027000/BDR/514': {
		heading: 'Nevada Bill Draft Request 514 (2027)', citation: '(2027) NV BDR 514', sponsor: 'Joint Interim Standing Committee on Revenue', co: 0, status: 'Pending', detail: 'Bill Draft Request', title: 'Tobacco Products', abstract: 'Revises the taxation of tobacco products.', topics: [], stages: [['INTRODUCED', [['SEP 1', 2026, 'Bill Draft Request.']]]], versions: [],
	},
};

// Runs inside the page.
function app(BILLS) {
	const root = document.getElementById('root');
	const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
	const path = location.pathname.split('/').slice(3, 7).join('/');
	if (location.pathname === '/track') {
		const row = (href, title, name, actions) => `<div class="ResultsListEntry"><div class="ResultsListEntry_ContentContainer"><div class="ResultLink"><a class="link sr_le-title" href="${href}">${title}</a></div><div class="ResultsListEntry_Attribute title">${name}</div><ul class="ResultsListEntry_Attribute status">${actions.map(([d, t]) => `<li class="LatestAction_list-item"><span class="LatestAction_date">${d}<span></span>:</span><span>${t}</span></li><li class="LatestAction_list-item"></li>`).join('')}</ul></div></div>`;
		const pages = [[row('/usa/regulation/CO/2026/19390/text', 'Colorado Regulation 19390', 'Cigarette Tax', [['June 30, 2026', 'Rule Adoption']]),
			row('/usa/legislation/WI/2025000/A/211/text', 'Wisconsin Assembly Bill  211 (2025-2026)', 'Exempting Tobacco Bars', [['May 12, 2026', 'In ASSEMBLY.  Placed on Calendar.'], ['Dec 5, 2025', 'Vetoed by GOVERNOR.']]),
			row('/usa/legislation/SC/2025000/H/4303/text', 'South Carolina House Bill 4303 (2025-2026)', 'Sample Title', [['June 3, 2026', 'Act No. 234']])],
		[row('/usa/legislation/MO/2027000/H/214/text', 'Missouri House Bill 214 (2027)', 'Smoking Regulations', [['Dec 1, 2026', 'PREFILED.']]), row('/usa/legislation/NV/2027000/BDR/514/text', 'Nevada Bill Draft Request 514 (2027)', 'Tobacco Products', [['Sep 1, 2026', 'Bill Draft Request.']])]];
		const show = n => { root.innerHTML = `<main><div class="ResultsList">${pages[n].join('')}</div><button id="next">next</button></main>`; document.getElementById('next').onclick = () => show(1 - n); };
		return show(0);
	}
	const b = BILLS[path];
	const state = { tab: { text: 'Text', timeline: 'Timeline' }[location.pathname.split('/')[7]] || 'Overview', version: 0, reverse: false };
	window.mock = state;
	root.innerHTML = `<main><div class="reader-title-header"><div class="cr_title-container"><h4>${b.heading}</h4></div><div class="cr_meta-container">${b.citation}<div class="cr_content-meta-spacer"></div><span class="cr_meta-author-link">${b.sponsor}</span>${b.co ? `<span> and </span><span>${b.co} Co-sponsors</span>` : ''}<div class="cr_content-meta-spacer"></div><div class="br_bill-status-wrapper">${b.status}</div><div class="cr_content-meta-spacer"></div><div class="br_bill-committee-wrapper"><div>${b.detail}</div></div></div><div class="cr_meta-container"><span>${b.effective ? `Effective Dates: ${b.effective}` : ''}</span></div><div class="br_bill-title">${b.title}</div><div class="cr_content-summary-container"><span class="cr_content-summary-text">${b.abstract}</span></div>${b.related ? `<a class="link related-bills-bill" href="/usa/legislation/${b.related}">WI S 211</a>` : ''}<ul>${b.topics.map(t => `<li class="sr_topic-item topic_tiles">${t}</li>`).join('')}</ul></div><div id="tabs"></div><div id="body"></div></main>`;
	const body = document.getElementById('body');
	const tabs = () => { const bar = document.getElementById('tabs'); bar.replaceChildren(...['Overview', 'Text', 'Timeline', 'Resources'].map(name => { const d = document.createElement('div'); d.role = 'tab'; d.className = `cr_tabs-bar-tab ${state.tab === name ? 'current' : ''}`; d.textContent = name; d.onclick = () => { state.tab = name; history.pushState({}, '', `/usa/legislation/${path}/${name.toLowerCase()}`); draw(); }; return d; })); };
	function article() { const holder = document.getElementById('xml-text-display'); holder.replaceChildren(); setTimeout(() => holder.isConnected && holder.append(el(`<article><div class="text-id"></div><div class="document"><div class="document-text">${b.versions[state.version][1]}</div></div></article>`)), 180); }
	function draw() {
		tabs(); body.replaceChildren();
		if (state.tab === 'Overview') setTimeout(() => state.tab === 'Overview' && b.last && body.append(el(`<ul class="PartisanBreakdown_grid"><li><div class="PartisanBreakdown_primary-author-container">${b.last} - <div class="PartisanBreakdown_PartyIcon R">R</div></div></li></ul>`)), 120);
		if (state.tab === 'Timeline') setTimeout(() => {
			if (state.tab !== 'Timeline') return;
			const flip = list => state.reverse ? [...list].reverse() : list;
			body.replaceChildren(el(`<section id="bill-reader-timeline"><button class="GVS_Button Timeline_Button">Collapse All</button><button id="sort" class="GVS_Button Timeline_Button">${state.reverse ? 'Oldest to Newest' : 'Newest to Oldest'}</button>${flip(b.stages).map(([title, rows]) => `<div class="tl_stage-wrapper"><div class="tl_stage-toggle"><span class="tl_stage-toggle-title passed">${title}</span></div><div class="tl_stage-collapse-body">${flip(rows).map(([d, y, t], i) => `<div class="tl_stage-action passed"><div class="tl_stage-date"><span class="tl_sd-monty-day">${d}</span><span class="tl_sd-year">${y}</span></div><div class="tl_stage-action-description passed"><div class="tl_dot">·</div>${i % 2 ? `<a class="recent-update-action-link">${t}</a>` : `<span class="tl_stage-action-description-text">${t}</span>`}</div></div>`).join('')}</div></div>`).join('')}${b.upcoming ? `<ul class="timeline-upcoming-list"><li class="upcoming-deadline major"><span>${b.upcoming[0]}</span><span>${b.upcoming[1]}</span><span>Important</span><span>${b.upcoming[2]}</span></li></ul>` : ''}</section>`));
			document.getElementById('sort').onclick = () => { state.reverse = !state.reverse; draw(); };
		}, 120);
		if (state.tab === 'Text') {
			if (!b.versions.length) { body.append(el('<section id="ContentReader_Text"><div id="NoText"><span>No text available for this measure at this time</span></div></section>')); return; }
			body.append(el(`<section id="ContentReader_Text"><div class="cr_text-versions-wrapper"><div id="dd"><button class="Dropdown_Button TextVersion_DropdownButton"></button></div></div><div><span>AI-generated</span><p>An AI summary that must never be captured.</p></div><div id="xmlArticle"><div class="xml-text" id="xml-text-display"></div></div></section>`));
			const dd = document.getElementById('dd'), button = dd.firstChild;
			button.textContent = b.versions[state.version][0];
			button.onclick = () => { if (dd.querySelector('ul')) { dd.querySelector('ul').remove(); return; } const ul = document.createElement('ul'); ul.className = 'Dropdown_Menu'; b.versions.forEach(([label], i) => { const li = document.createElement('li'); li.className = `DropdownListItem ${i === state.version ? 'selected' : ''}`; li.textContent = label; li.onclick = () => { state.version = i; ul.remove(); button.textContent = label; article(); }; ul.append(li); }); dd.append(ul); };
			article();
		}
	}
	draw();
}
export const mockPage = `<!DOCTYPE html><title>State Net (mock)</title><div id="root"></div><script>(${app})(${JSON.stringify(BILLS)})</script>`;
