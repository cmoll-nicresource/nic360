// demoBackend.js — stand-in for Nicotine360. Also a working example of the
// behavior the real endpoints need: idempotent adds, revision checks, and
// possible matches that are offered rather than assumed.
import { compareNumber, JURISDICTIONS } from './lib/billId.js';

const SUBJECTS = ['Flavored products', 'Licensing and retail', 'Packaging and labeling', 'Smokefree air', 'Taxation', 'Youth access']
	.map((label, index) => ({ id: index + 1, label }));
const LOCATIONS = [{ id: 1, name: 'United States', label: 'United States', level: 'country', parent: null },
	...Object.values(JURISDICTIONS).filter(name => name !== 'United States').map((name, index) => ({ id: index + 2, name, label: `${name}, United States`, level: 'state', parent: 1 }))];
const locationId = name => LOCATIONS.find(location => location.name === name).id;

const CONDITIONS = ['1. The tobacco bar came into existence on or after June 4, 2009.', '2. Only the smoking of cigars and pipes is allowed in the tobacco bar.', '3. The tobacco bar is not a retail food establishment, as defined in s. 97.30 (1) (c).'];
// Two sample records. Summaries are invented for the demo.
const seed = () => [
	{
		id: 'demo-1', revision: 1, status: 'published', editUrl: '', stateNetId: 'WI/2025000/A/211', billNumber: 'WI25-A.211', locationId: locationId('Wisconsin'), sponsor: 'Gustafson (R-055)',
		title: 'Smokefree Air Exemption for Tobacco Bars', summary: 'Sample summary: exempts a tobacco bar from the public smoking ban if it opened on or after June 4, 2009, allows only cigars and pipes, and is not a retail food establishment.',
		primarySubjectId: 4, secondarySubjectIds: [2], introducedDate: '2025-04-23', approvedDate: '', effectiveDates: [],
		actions: [{ id: 'a1', date: '2025-04-23', text: 'Introduced by Gustafson (R-055)', stateNetKey: null }, { id: 'a2', date: '2025-07-08', text: 'From ASSEMBLY Committee on STATE AFFAIRS: Recommended passage.', stateNetKey: null }],
		textVersion: { label: 'Introduced - Apr 23, 2025', date: '2025-04-23', plain: ['An Act to create 101.123 (3) (n) of the statutes; relating to: exempting tobacco bars from the public smoking ban.', 'The people of the state of Wisconsin, represented in senate and assembly, do enact as follows:', 'Section 1. 101.123 (3) (n) of the statutes is created to read:', '101.123 (3) (n) A tobacco bar that satisfies all of the following:', ...CONDITIONS].join('\n\n') },
	},
	{
		id: 'demo-2', revision: 1, status: 'published', editUrl: '', stateNetId: null, billNumber: 'SC25-HB.4303', locationId: locationId('South Carolina'), sponsor: 'Gatch (R-094)',
		title: 'Sample entry filed under a different number style', summary: 'Sample summary.', primarySubjectId: 5, secondarySubjectIds: [], introducedDate: '2025-04-03', approvedDate: '', effectiveDates: [], actions: [], textVersion: null,
	},
];

const load = async () => (await chrome.storage.local.get('demoBills')).demoBills || seed();
const save = bills => chrome.storage.local.set({ demoBills: bills });
export const resetDemo = () => chrome.storage.local.remove('demoBills');

const brief = record => ({
	id: record.id, billNumber: record.billNumber, title: record.title, status: record.status, editUrl: record.editUrl, stateNetId: record.stateNetId,
	checkedThrough: record.checkedThrough || '',
	lastActionDate: record.actions.map(action => action.date).sort().at(-1) || '',
	textVersion: record.textVersion && { label: record.textVersion.label, date: record.textVersion.date },
});
async function change(id, revision, edit) {
	const bills = await load();
	const record = bills.find(item => item.id === id);
	if (!record) throw new Error('That bill no longer exists.');
	if (record.revision !== revision) throw Object.assign(new Error('Someone else changed this bill on Nicotine360.'), { status: 409 });
	const result = edit(record) || {};
	record.revision++;
	await save(bills);
	return { bill: record, editUrl: record.editUrl, ...result };
}
function addActions(record, actions) {
	const known = new Set(record.actions.map(action => action.stateNetKey).filter(Boolean));
	const fresh = actions.filter(action => !known.has(action.stateNetKey));
	fresh.forEach(action => record.actions.push({ id: crypto.randomUUID(), ...action }));
	record.actions.sort((a, b) => a.date.localeCompare(b.date));
	return fresh.length;
}

export const demo = {
	locations: async () => LOCATIONS,
	subjects: async () => SUBJECTS,
	async match(queries) {
		const bills = await load();
		return queries.map(query => {
			const linked = bills.find(item => item.stateNetId === query.stateNetId);
			const exact = linked || bills.find(item => !item.stateNetId && compareNumber(item.billNumber, query.identity) === 'exact');
			const candidates = exact ? [] : bills.filter(item => !item.stateNetId && compareNumber(item.billNumber, query.identity) === 'possible');
			return { stateNetId: query.stateNetId, bill: exact ? brief(exact) : null, candidates: candidates.map(brief) };
		});
	},
	async get(id) {
		const record = (await load()).find(item => item.id === id);
		if (!record) throw new Error('That bill no longer exists.');
		return record;
	},
	async create(payload) {
		const bills = await load();
		const existing = bills.find(item => item.stateNetId === payload.stateNetId || item.billNumber === payload.billNumber);
		if (existing) return { duplicate: true, bill: existing, editUrl: existing.editUrl };
		const record = { ...payload, id: `demo-${crypto.randomUUID()}`, revision: 1, status: 'draft', editUrl: '', actions: [] };
		addActions(record, payload.actions);
		bills.push(record);
		await save(bills);
		return { bill: record, editUrl: '' };
	},
	link: (id, { revision, stateNetId }) => change(id, revision, record => { record.stateNetId = stateNetId; }),
	updateTimeline: (id, { revision, stateNetId, actions, dismissedActionKeys, checkedThrough, milestones }) => change(id, revision, record => {
		record.stateNetId ||= stateNetId;
		Object.assign(record, milestones, { checkedThrough, dismissedActionKeys: [...new Set([...(record.dismissedActionKeys || []), ...dismissedActionKeys])] });
		return { added: addActions(record, actions) };
	}),
	saveVersion: (id, { revision, stateNetId, textVersion, summary, title }) => change(id, revision, record => {
		record.stateNetId ||= stateNetId;
		Object.assign(record, { textVersion, summary, title });
	}),
};
