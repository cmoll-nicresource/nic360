import { SITE_URL } from './connection.js';
export const draftKey = (staffId, workflow, source) => `draft:${SITE_URL}:${staffId}:${workflow}:${source}`;
export const readDraft = async (staffId, workflow, source) => {
  const key = draftKey(staffId, workflow, source);
  return (await chrome.storage.session.get(key))[key] || null;
};
export const writeDraft = (staffId, workflow, source, value) => chrome.storage.session.set({ [draftKey(staffId, workflow, source)]: value });
export const removeDraft = (staffId, workflow, source) => chrome.storage.session.remove(draftKey(staffId, workflow, source));
