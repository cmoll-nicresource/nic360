import { SITE_URL, getSettings } from './connection.js';
export const draftKey = (staffId, workflow, source) => `draft:${SITE_URL}:${staffId}:${workflow}:${source}`;
export const readDraft = async (staffId, workflow, source) => {
  await getSettings();
  const key = draftKey(staffId, workflow, source);
  const local = (await chrome.storage.local.get(key))[key];
  if (local) return local;
  const previous = (await chrome.storage.session.get(key))[key];
  if (previous) { await chrome.storage.local.set({ [key]: previous }); await chrome.storage.session.remove(key); }
  return previous || null;
};
export async function writeDraft(staffId, workflow, source, value) {
  await getSettings();
  const entry = { ...value, workflow, draftSource: source, source: value.source || { url: source, title: value.values?.title || value.title || source }, updatedAt: new Date().toISOString() };
  await chrome.storage.local.set({ [draftKey(staffId, workflow, source)]: entry });
  window.dispatchEvent(new Event('draft-changed'));
}
export async function removeDraft(staffId, workflow, source) {
  const key = draftKey(staffId, workflow, source);
  await Promise.all([chrome.storage.local.remove(key), chrome.storage.session.remove(key)]);
  window.dispatchEvent(new Event('draft-changed'));
}
export async function listDrafts(staffId) {
  await getSettings();
  const prefix = `draft:${SITE_URL}:${staffId}:`;
  return Object.entries(await chrome.storage.local.get(null)).filter(([key, value]) => key.startsWith(prefix) && value?.workflow && value?.source?.url).map(([key, value]) => ({ key, ...value })).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}
