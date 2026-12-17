import { getSettings, post } from './connection.js';
let cached, owner, loadedAt = 0;
export async function catalogs(force = false) {
  const settings = await getSettings();
  if (!cached || owner !== settings.staffId || force || Date.now() - loadedAt > 300000) {
    const id = settings.staffId;
    const result = await post('/api/extension/catalogs');
    if ((await getSettings()).staffId !== id) throw new Error('The connected staff account changed.');
    cached = result; owner = id; loadedAt = Date.now();
  }
  return cached;
}
