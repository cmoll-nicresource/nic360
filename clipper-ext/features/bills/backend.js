import { post } from '../../shared/connection.js';
import { catalogs } from '../../shared/catalogs.js';
const bill = id => `/api/extension/bills/${encodeURIComponent(id)}`;
const backend = {
  locations: async () => (await catalogs()).locations,
  subjects: async () => (await catalogs()).subjects,
  async match(bills) {
    const results = [];
    for (let i = 0; i < bills.length; i += 100) results.push(...(await post('/api/extension/bills/match', { bills: bills.slice(i, i + 100) })).results);
    return results;
  },
  get: async id => (await post(bill(id))).bill,
  create: body => post('/api/extension/bills', body),
  link: (id, body) => post(`${bill(id)}/link`, body),
  updateTimeline: (id, body) => post(`${bill(id)}/actions`, body),
  saveVersion: (id, body) => post(`${bill(id)}/versions`, body),
};
export const getMode = async () => 'live';
export const getBackend = async () => backend;
