import { getSettings, isSignedIn, post, editLink, bindStaffSession } from './shared/connection.js';
import { h } from './shared/ui.js';
import { articleForm } from './shared/articleForm.js';
import { isStateNet, scholarlyProbe } from './shared/recognize.js';

const $ = id => document.getElementById(id);
let owner, source = null, workflow = 'news', requestNonce, generation = 0, bills, authenticated = false;
const forms = new Map();
const notice = message => { $('shellNotice').textContent = message; };
const permission = () => chrome.permissions.contains({ origins: ['https://sn.lexisnexis.com/*'] });
function renderSource() {
  $('source').replaceChildren(...(source ? [h('strong', {}, source.title || source.url), h('span', {}, source.url)] : [h('span', {}, 'Click the N360 toolbar icon or press Alt+Shift+N on the page you want to capture.')]));
}
async function show(next) {
  const mine = ++generation;
  workflow = next;
  bills?.deactivate();
  document.querySelectorAll('[data-workflow]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.workflow === next)));
  $('articleView').classList.toggle('hidden', next === 'bills' || next === 'recent');
  $('billView').classList.toggle('hidden', next !== 'bills');
  $('recentView').classList.toggle('hidden', next !== 'recent');
  notice('');
  if (!authenticated) return;
  if (next === 'recent') { await recent(); return; }
  if (next === 'bills') {
    const allowed = await permission();
    if (mine !== generation) return;
    $('billPermission').classList.toggle('hidden', allowed);
    $('billEditor').classList.toggle('hidden', !allowed);
    if (allowed) {
      bills ||= await import('./features/bills/panel.js');
      if (mine === generation) await bills.activate(owner);
    }
    return;
  }
  if (!source || isStateNet(source.url)) {
    $('articleView').replaceChildren(h('p', {}, 'Open an article and click the N360 toolbar icon to capture it.'));
    return;
  }
  const captured = source, key = `${next}:${captured.url}`;
  $('articleView').replaceChildren(h('p', {}, 'Reading the page…'));
  try {
    if (!forms.has(key)) forms.set(key, articleForm(next, captured, owner).catch(error => { forms.delete(key); throw error; }));
    const form = await forms.get(key);
    if (mine === generation) $('articleView').replaceChildren(form);
  } catch (error) {
    if (mine === generation) $('articleView').replaceChildren(h('p', { class: 'warn' }, `${error.message} Click the toolbar icon on this page to grant capture access again. Your saved draft is kept.`));
  }
}
async function recent() {
  const mine = generation;
  $('recentView').replaceChildren(h('h2', {}, 'Recent items'), h('p', {}, 'Loading…'));
  try {
    const { items } = await post('/api/extension/recent');
    if (mine !== generation) return;
    $('recentView').replaceChildren(h('div', { class: 'row spread' }, h('h2', {}, 'Recent items'), h('button', { class: 'text-button', onClick: recent }, 'Refresh')), h('p', { class: 'quiet' }, 'Recent clips and linked bills across the staff workspace.'), ...items.map(item => h('article', { class: 'recent-item' }, h('span', { class: 'quiet' }, `${item.kind === 'bills' ? 'Bill' : item.kind === 'news' ? 'News' : 'Research'} · ${item.status || 'draft'}`), h('a', { href: editLink(item.editUrl), target: '_blank', rel: 'noopener' }, item.title || 'Untitled'), h('time', { class: 'quiet' }, new Date(item.updatedAt).toLocaleString()))), !items.length ? h('p', {}, 'No recent items yet.') : null);
  } catch (error) { if (mine === generation) $('recentView').replaceChildren(h('p', { class: 'warn' }, error.message), h('button', { class: 'text-button', onClick: recent }, 'Try again')); }
}
async function capture(request) {
  if (!request || request.nonce === requestNonce) return;
  requestNonce = request.nonce;
  // A newer toolbar capture must win even if the earlier page is slow to read.
  const mine = ++generation;
  let tab;
  try { tab = await chrome.tabs.get(request.tabId); } catch { notice('That source tab was closed. Your drafts are kept; capture another page.'); return; }
  if (!/^https?:\/\//.test(tab.url || '')) { notice('This browser page cannot be captured. Your drafts are kept.'); return; }
  const captured = { tabId: tab.id, url: tab.url, title: tab.title || tab.url };
  let suggested = 'news';
  if (isStateNet(tab.url)) suggested = 'bills';
  else {
    try {
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scholarlyProbe });
      if (result) suggested = 'research';
    } catch { /* restoring an earlier page still permits reading its session draft */ }
  }
  if (mine !== generation) return;
  source = captured; renderSource();
  await chrome.storage.session.set({ lastSource: captured });
  await show(suggested);
}
async function connectionChanged() {
  const settings = await getSettings();
  if (owner !== undefined && settings.staffId !== owner && settings.staffId != null) { location.reload(); return; }
  owner = settings.staffId;
  bindStaffSession(owner);
  authenticated = isSignedIn(settings);
  $('connection').textContent = authenticated ? `Connected as ${settings.staffName || 'staff'} · Beta` : 'Connect or renew your staff connection. Your session drafts are kept.';
  $('signedOut').classList.toggle('hidden', authenticated);
  $('workspace').classList.toggle('hidden', !authenticated);
  if (!authenticated) { generation++; bills?.deactivate(); }
  else await show(workflow);
}
$('appSettings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('connectButton').addEventListener('click', () => chrome.runtime.openOptionsPage());
document.querySelectorAll('[data-workflow]').forEach(button => button.addEventListener('click', () => void show(button.dataset.workflow)));
$('enableBills').addEventListener('click', async () => {
  // permissions.request must run directly in the click's user gesture.
  const pending = chrome.permissions.request({ origins: ['https://sn.lexisnexis.com/*'] });
  try { if (await pending) await show('bills'); else notice('State Net access was declined. News and Research remain available. You can enable Bills later.'); }
  catch (error) { notice(error.message); }
});
chrome.permissions.onRemoved.addListener(() => { bills?.deactivate(); if (workflow === 'bills') void show('bills'); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.token || changes.tokenExp || changes.staffId)) void connectionChanged();
  if (area === 'session' && changes.captureRequest) void capture(changes.captureRequest.newValue);
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (source && tabId !== source.tabId && workflow !== 'bills') notice('This panel keeps your captured source. Click the toolbar icon to capture the newly selected page.');
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (source?.tabId === tabId && change.url && change.url !== source.url && workflow !== 'bills') notice('The source page changed. This panel keeps your previous draft. Click the toolbar icon to capture the new page.');
});
setInterval(() => { void getSettings().then(settings => { if (authenticated && !isSignedIn(settings)) void connectionChanged(); }); }, 15000);
window.addEventListener('clip-saved', () => { if (workflow === 'recent') void recent(); });
await connectionChanged();
const session = await chrome.storage.session.get(['captureRequest', 'lastSource']);
source = session.lastSource || null; renderSource();
if (session.captureRequest) await capture(session.captureRequest);
else if (source) await show(workflow);
