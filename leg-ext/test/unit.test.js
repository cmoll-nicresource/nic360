import test from 'node:test';
import assert from 'node:assert/strict';
import { compareNumber, parseSiteNumber, parseShortNumber, preFilingLabel, siteBillNumber, siteSponsor, stateNetIdFromUrl } from '../lib/billId.js';
import { classify, compareActions, isKeyAction, milestones, prepareActions } from '../lib/timeline.js';
import { diffParagraphs, htmlText, markedText, plainText, wordDiff } from '../lib/textDiff.js';

const bill = (state, sessionYear, type, number) => ({ state, sessionYear, type, number });
const WI = bill('WI', 2025, 'A', '211');

test('bill numbers follow the house format', () => {
	assert.equal(siteBillNumber(WI), 'WI25-A.211');
	assert.equal(siteBillNumber(bill('NJ', 2026, 'S', '4012')), 'NJ26-S.4012');
	assert.equal(siteBillNumber(bill('TX', 2027, 'H', '188')), 'TX27-H.188');
});
test('only the house format is an exact match; variants need confirming', () => {
	assert.equal(compareNumber('WI25-A.211', WI), 'exact');
	for (const variant of ['WI25-AB.211', 'WI-25-A-211', 'WI25 A 0211', 'WI26-A.211']) assert.equal(compareNumber(variant, WI), 'possible', variant);
	for (const other of ['WI25-S.211', 'WI25-A.2110', 'WI23-A.211', 'MI25-A.211', 'nonsense', '']) assert.equal(compareNumber(other, WI), null, other);
	assert.equal(parseSiteNumber('not a bill'), null);
	assert.equal(compareNumber('FL98-H.J.R.4817', bill('FL', 1998, 'HJR', '4817')), 'possible');
	assert.equal(compareNumber('US97-H.Res.247', bill('US', 1997, 'HR', '247')), 'possible');
	assert.equal(compareNumber('US1997-H.Res.247', bill('US', 2025, 'HR', '247')), null);
	assert.equal(parseSiteNumber('WI98-A.670', 1998).year, 1998);
	assert.equal(parseSiteNumber('MA13-Canton.001'), null);
	assert.equal(parseSiteNumber('US98-H.Con.Res.'), null);
});
test('sponsors are shortened only for people', () => {
	assert.equal(siteSponsor('Nate Gustafson (R-055)', 'Gustafson'), 'Gustafson (R-055)');
	assert.equal(siteSponsor('Joe S. San Agustin (D-At-Large)', 'San Agustin'), 'San Agustin (D-At-Large)');
	assert.equal(siteSponsor('Nate Gustafson (R-055)'), 'Gustafson (R-055)');
	assert.equal(siteSponsor('Office of the Governor'), 'Office of the Governor');
});
test('short site numbers and exact State Net source URLs supply different levels of evidence', () => {
	assert.deepEqual(parseShortNumber('HB.001465'), { type: 'H', number: '1465' });
	assert.equal(stateNetIdFromUrl('https://sn.lexisnexis.com/usa/legislation/PR/2025000/H/1465/timeline?userOwnerID=ignored'), 'PR/2025000/H/1465');
	assert.equal(stateNetIdFromUrl('https://sn.lexisnexis.com/usa/legislation/WI/1997000/A/578/text'), 'WI/1997000/A/578');
	for (const url of ['https://app.policynote.com/legislation/uuid', 'https://evil.example/usa/legislation/PR/2025000/H/1465', 'javascript:alert(1)', 'https://sn.lexisnexis.com/usa/legislation/XX/2025000/H/1465']) assert.equal(stateNetIdFromUrl(url), null);
});
test('pre-filing requests are flagged per state', () => {
	assert.equal(preFilingLabel(bill('NV', 2027, 'BDR', '514')), 'bill draft request');
	assert.equal(preFilingLabel(WI), '');
});
// Every string below was read from a live State Net timeline.
test('live wording is classified', () => {
	const cases = { 'INTRODUCED.': 'introduced', 'Introduced.': 'introduced', 'PREFILED.': 'prefiled', 'To ASSEMBLY Committee on STATE AFFAIRS.': 'referred', 'Public Hearing held.': 'hearing', 'Full Committee Work Session: 02/18/2026.': 'hearing',
		'From ASSEMBLY Committee on STATE AFFAIRS: Recommended passage.': 'reported', 'In ASSEMBLY. Amendment no. 1 adopted.': 'amended', 'In ASSEMBLY. Amendment No. 1 offered.': 'other', 'Amended in SENATE Committee on FINANCE.': 'amended', 'Amended on HOUSE floor.': 'amended',
		'In ASSEMBLY. Read third time. Passed ASSEMBLY. *****To SENATE.': 'passed', 'Passed HOUSE. *****To SENATE.': 'passed', 'HOUSE concurred in SENATE amendments.': 'concurred', '*****To GOVERNOR.': 'toGovernor', 'Signed by GOVERNOR.': 'signed', 'Vetoed by GOVERNOR.': 'vetoed',
		'Chapter No. 59': 'lawNumber', 'Act No. 234': 'lawNumber', 'Public Law No. 38-112': 'lawNumber', 'Session Law Number 2026-41': 'lawNumber', 'Ordered Enrolled.': 'other', 'In ASSEMBLY. Placed on Calendar.': 'other', 'Filed as LSR 2600': 'other', "Eligible for GOVERNOR'S desk.": 'other', 'Substituted for A10009C': 'other' };
	for (const [text, kind] of Object.entries(cases)) assert.equal(classify(text), kind, text);
	assert.ok(isKeyAction('vetoed') && !isKeyAction('hearing'));
});
test('a veto leaves the approval date empty, and later actions do not hide it', () => {
	const found = milestones(prepareActions([{ date: '2025-04-23', text: 'INTRODUCED.' }, { date: '2025-12-05', text: 'Vetoed by GOVERNOR.' }, { date: '2026-05-12', text: 'In ASSEMBLY. Placed on Calendar.' }]));
	assert.deepEqual([found.introducedDate, found.approvedDate, found.vetoedDate], ['2025-04-23', '', '2025-12-05']);
});
test('approval is the signature, not the later chaptering', () => {
	const found = milestones(prepareActions([{ date: '2025-12-10', text: 'PREFILED.' }, { date: '2026-01-07', text: 'Introduced.' }, { date: '2026-05-19', text: 'Signed by GOVERNOR.' }, { date: '2026-06-03', text: 'Act No. 234' }]), ['2026-07-01']);
	assert.deepEqual([found.introducedDate, found.introducedFromPrefile, found.approvedDate, found.lawNumber, found.effectiveDates[0]], ['2026-01-07', false, '2026-05-19', 'Act No. 234', '2026-07-01']);
});
test('comparing timelines never doubles up, and leaves site-only actions alone', () => {
	const actions = prepareActions([{ date: '2025-04-23', text: 'INTRODUCED.' }, { date: '2025-07-08', text: 'Passed HOUSE.  *****To SENATE.' }, { date: '2025-07-09', text: 'Read.' }, { date: '2025-07-09', text: 'Read.' }]);
	assert.notEqual(actions[2].key, actions[3].key);
	const site = [{ date: '2025-04-23', text: 'Introduced by Gustafson (R-055)' }, { date: '2025-07-08', text: 'Passed House. To Senate.' }, { date: '2025-08-01', text: 'Our own note' }];
	const first = compareActions(actions, site);
	assert.deepEqual([first.matched.length, first.possible.length, first.fresh.length, first.siteOnly.length], [1, 1, 2, 1]);
	const again = compareActions(actions, actions.map(action => ({ date: action.date, text: 'Reworded by an editor', stateNetKey: action.key })));
	assert.deepEqual([again.matched.length, again.fresh.length], [4, 0]);
	const reviewed = compareActions(actions, site, [...first.fresh, ...first.possible.map(pair => pair.action)].map(action => action.key));
	assert.deepEqual([reviewed.fresh.length, reviewed.possible.length, reviewed.skipped.length], [0, 0, 3]);
});
test('text formats keep or drop struck words as labeled, and escape HTML', () => {
	const blocks = [{ runs: [['A retailer ', ''], ['may', 'del'], [' ', ''], ['shall', 'ins'], [' collect <tax> & report.', '']] }];
	assert.equal(plainText(blocks), 'A retailer shall collect <tax> & report.');
	assert.equal(markedText(blocks), 'A retailer [-may-] {+shall+} collect <tax> & report.');
	assert.equal(htmlText(blocks), '<p>A retailer <del>may</del> <ins>shall</ins> collect &lt;tax&gt; &amp; report.</p>');
});
test('diff finds edits, additions and removals, and ignores quote styles', () => {
	const diff = diffParagraphs(['Title', 'The fee is $100 per store each year.', 'Old rule about cigars only.', 'It’s final.'], ['Title', 'The fee is $250 per store each year.', "It's final.", 'A wholly new paragraph.']);
	assert.deepEqual([diff.changed, diff.added, diff.removed], [1, 1, 1]);
	assert.deepEqual(wordDiff('fee is $100 now', 'fee is $250 now').filter(([type]) => type !== 'same'), [['del', '$100'], ['ins', '$250']]);
	assert.ok(diffParagraphs(['Same'], ['Same']).identical);
});
test('diff always rebuilds both sides exactly, including at budget-bill size', () => {
	let seed = 7; const random = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
	const words = 'tax license vapor retail cigar the of shall store fee permit youth act state'.split(' ');
	const line = () => Array.from({ length: 12 + random(20) }, () => words[random(words.length)]).join(' ') + (random(4) ? ` ${random(9999)}` : '');
	for (const size of [0, 1, 40, 11000]) {
		const before = Array.from({ length: size }, line), after = [];
		for (const text of before) { const roll = random(20); if (roll === 0) continue; after.push(roll === 1 ? text.replace(/\w+/, 'amended') : text); if (roll === 2) after.push(line()); }
		const started = performance.now(), { rows } = diffParagraphs(before, after);
		assert.ok(performance.now() - started < 5000, 'too slow');
		const side = (skip, kind) => rows.filter(row => row.type !== skip).map(row => row.text ?? row.parts.filter(([type]) => type !== kind).map(([, text]) => text).join(''));
		assert.deepEqual(side('add', 'ins'), before); assert.deepEqual(side('remove', 'del'), after);
	}
});
