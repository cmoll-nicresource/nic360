import { getSettings } from './shared/connection.js';

// onClicked (or the keyboard command) supplies activeTab access to this source.
// Opening the panel happens before any await, while the user gesture is live.
async function capture(tab) {
  if (tab?.id == null || tab.windowId == null) return;
  const opened = chrome.sidePanel.open({ windowId: tab.windowId });
  await opened;
  await getSettings();
  await chrome.storage.session.set({ captureRequest: { tabId: tab.id, url: tab.url || '', title: tab.title || '', nonce: crypto.randomUUID() } });
}
chrome.action.onClicked.addListener(tab => capture(tab).catch(console.error));
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'capture-page') {
    try { await capture(tab); } catch (error) { console.error(error); }
  }
});
chrome.runtime.onInstalled.addListener(() => { void getSettings(); });
