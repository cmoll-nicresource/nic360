// backend.js — everything the panel asks of Nicotine360 goes through here.
//
// Two implementations with the same methods:
//   live  the site's /api/extension/bills endpoints (see docs/bill-clipper.md)
//   demo  an isolated sample store inside this browser
import { apiFetch } from './shared.js';
import { demo } from './demoBackend.js';

const send = (method, body) => ({ method, body: JSON.stringify(body) });
const bill = id => `/api/extension/bills/${encodeURIComponent(id)}`;
// Chrome omits Origin on privileged GETs. POST reads keep the server's exact
// extension-origin check, with no Origin-less authentication fallback.
const read = path => apiFetch(path, send('POST', {}));

const live = {
	// Already used by the News Clipper.
	locations: async () => (await read('/api/extension/locations')).locations,
	subjects: async () => (await read('/api/extension/subjects')).subjects,
	match: async bills => {
		const results = [];
		for (let start = 0; start < bills.length; start += 100)
			results.push(...(await apiFetch('/api/extension/bills/match', send('POST', { bills: bills.slice(start, start + 100) }))).results);
		return results;
	},
	get: async id => (await read(bill(id))).bill,
	create: payload => apiFetch('/api/extension/bills', send('POST', payload)),
	link: (id, payload) => apiFetch(`${bill(id)}/link`, send('POST', payload)),
	updateTimeline: (id, payload) => apiFetch(`${bill(id)}/actions`, send('POST', payload)),
	saveVersion: (id, payload) => apiFetch(`${bill(id)}/versions`, send('POST', payload)),
};

export async function getMode() {
	return (await chrome.storage.local.get('mode')).mode === 'demo' ? 'demo' : 'live';
}
export const setMode = mode => chrome.storage.local.set({ mode });
export const getBackend = async () => (await getMode()) === 'live' ? live : demo;
