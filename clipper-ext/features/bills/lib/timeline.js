// lib/timeline.js — classify State Net actions, find milestones, and compare
// them with what the site already has.

// Order matters: the first rule that matches wins.
// SEEN = wording observed on live State Net pages. The rest is anticipated
// wording for outcomes none of the sampled bills had reached.
const RULES = [
	['override', /\bveto\b.*\boverrid|\boverrid\w*\b.*\bveto|\bpassed\b.*\bover\b.*\bveto/i],
	['partialVeto', /\b(line[- ]item|partial(ly)?)\b.*\bveto|\bveto\w*\b.*\bin part\b/i],
	['vetoed', /^(pocket )?veto(ed)?\b/i],                                       // SEEN "Vetoed by GOVERNOR."
	['signed', /\b(signed|approved) by (the )?governor\b/i],                    // SEEN "Signed by GOVERNOR."
	['lawUnsigned', /\bwithout (the )?(governor'?s )?(signature|approval)\b|\bbecame law\b/i],
	// SEEN "Chapter No. 59", "Act No. 234", "Public Law No. 38-112", "Session Law Number 2026-41"
	['lawNumber', /^(public |session )?(acts?|law|chapter(ed)?)\b.*\b(no\.?|number)\s*\S*\d/i],
	['toGovernor', /^to (the )?governor\b/i],                                   // SEEN "*****To GOVERNOR."
	['prefiled', /^pre-?filed\b|^filed\.?$/i],                                  // SEEN "PREFILED."
	['introduced', /^introduced\b/i],                                           // SEEN "INTRODUCED." "Introduced."
	['failed', /\b(failed (to pass|passage)|indefinitely postponed|died (in|on)|defeated)\b/i],
	['concurred', /\bconcurred\b/i],                                            // SEEN
	['passed', /\bpassed (the )?(house|senate|assembly|legislature|council|chamber)\b/i], // SEEN
	['reported', /^from .*\bcommittee\b/i],                                     // SEEN
	['amended', /^amended\b|\bamendment\b.*\badopted\b|\bcommittee substitute\b.*\badopted\b/i], // SEEN
	['referred', /^(re-?referred )?to .*\bcommittee\b|\breferred to\b/i],       // SEEN
	['hearing', /\b(hearing|work session|executive session)\b/i],               // SEEN
];
const KEY_KINDS = new Set(['prefiled', 'introduced', 'reported', 'amended', 'passed', 'concurred', 'toGovernor', 'signed', 'lawUnsigned', 'vetoed', 'partialVeto', 'override', 'lawNumber', 'failed']);

/** "*****To GOVERNOR." -> "To GOVERNOR."  State Net's wording is otherwise untouched. */
export const tidyAction = text => String(text || '').replace(/\*{2,}\s*/g, '').replace(/\s+/g, ' ').trim();
export const classify = text => RULES.find(([, pattern]) => pattern.test(tidyAction(text)))?.[0] || 'other';
export const isKeyAction = kind => KEY_KINDS.has(kind);
const normalize = text => tidyAction(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Adds kind and a stable key. State Net repeats identical rows on one day, so
 * repeats are numbered; the key lets the server ignore a second submission. */
export function prepareActions(rows) {
	const seen = new Map();
	return (rows || []).filter(row => row.date && row.text).map(row => {
		const base = `${row.date}|${normalize(row.text)}`;
		const count = (seen.get(base) || 0) + 1;
		seen.set(base, count);
		return { date: row.date, text: tidyAction(row.text), stage: row.stage, kind: classify(row.text), key: count > 1 ? `${base}|${count}` : base };
	});
}

export function milestones(actions, effectiveDates = []) {
	const first = kind => actions.find(action => action.kind === kind);
	const last = (...kinds) => actions.filter(action => kinds.includes(action.kind)).at(-1);
	const introduced = first('introduced') || first('prefiled');
	const approved = last('override') || last('signed', 'lawUnsigned', 'partialVeto');
	const vetoed = last('vetoed');
	return {
		introducedDate: introduced?.date || '',
		introducedFromPrefile: introduced?.kind === 'prefiled',
		approvedDate: approved?.date || '',
		approvedBy: approved?.text || '',
		// A later override supersedes the veto.
		vetoedDate: vetoed && !(approved && approved.date >= vetoed.date) ? vetoed.date : '',
		lawNumber: last('lawNumber')?.text.replace(/\.$/, '') || '',
		effectiveDates,
	};
}

const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** Sorts State Net's actions against the site's.
 *  matched  - same State Net key, or same date and wording
 *  possible - probably the same event in the site's own words; shown for a decision
 *  fresh    - nothing like it on the site
 *  skipped  - the editor already saw it and chose not to add it
 *  siteOnly - on the site, not on State Net; never changed by this extension */
export function compareActions(actions, siteActions, dismissedKeys = []) {
	const dismissed = new Set(dismissedKeys);
	const unused = new Set(siteActions || []);
	const take = test => { for (const site of unused) if (test(site)) { unused.delete(site); return site; } return null; };
	const result = { matched: [], possible: [], fresh: [], skipped: [], siteOnly: [] };
	let rest = [];
	for (const action of actions) {
		const site = take(item => item.stateNetKey === action.key);
		if (site) result.matched.push({ action, site }); else rest.push(action);
	}
	const unmatched = rest; rest = [];
	for (const action of unmatched) {
		const site = take(item => !item.stateNetKey && item.date === action.date && normalize(item.text) === normalize(action.text));
		if (site) result.matched.push({ action, site }); else rest.push(action);
	}
	for (const action of rest) {
		if (dismissed.has(action.key)) { result.skipped.push(action); continue; }
		const site = action.kind === 'other' ? null : take(item => !item.stateNetKey && classify(item.text) === action.kind && daysApart(item.date, action.date) <= 3);
		if (site) result.possible.push({ action, site }); else result.fresh.push(action);
	}
	result.siteOnly = [...unused];
	const position = new Map(actions.map((action, index) => [action.key, index]));
	result.matched.sort((a, b) => position.get(a.action.key) - position.get(b.action.key));
	return result;
}
