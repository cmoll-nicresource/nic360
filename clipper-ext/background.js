import { getSettings } from './shared/connection.js';

// onClicked (or the keyboard command) supplies activeTab access to this source.
// Opening the panel happens before any await, while the user gesture is live.
async function capture(tab, selectionText = '') {
  if (tab?.id == null || tab.windowId == null) return;
  const opened = chrome.sidePanel.open({ windowId: tab.windowId });
  await opened;
  const settings = await getSettings();
  await chrome.storage.session.set({ captureRequest: { staffId: settings.staffId, tabId: tab.id, url: tab.url || '', title: tab.title || '', selectionText: selectionText.slice(0,300001), nonce: crypto.randomUUID() } });
}
chrome.action.onClicked.addListener(tab => capture(tab).catch(console.error));
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'capture-page') {
    try { await capture(tab); } catch (error) { console.error(error); }
  }
});
chrome.runtime.onInstalled.addListener(() => {
  void getSettings();
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: 'clip-selection', title: 'Clip selected text to N360', contexts: ['selection'], documentUrlPatterns: ['https://*/*', 'http://*/*'] }));
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'clip-selection' && !info.frameId) void capture(tab, info.selectionText || '').catch(console.error);
});
