import { getSettings, isSignedIn, post, editLink, bindStaffSession, connect } from './shared/connection.js';
import { h } from './shared/ui.js';
import { articleForm, forgetArticleDraft } from './shared/articleForm.js';
import { isStateNet, scholarlyProbe } from './shared/recognize.js';
import { listDrafts, removeDraft } from './shared/drafts.js';

const $ = id => document.getElementById(id);
$('packageVersion').textContent = chrome.runtime.getManifest().version;
let owner, source = null, workflow = 'news', requestNonce, generation = 0, bills, authenticated = false;
let initialized = false, pendingCapture, reconnecting = false;
const forms = new Map();
const notice = message => { $('shellNotice').textContent = message; };
const permission = () => chrome.permissions.contains({ origins: ['https://sn.lexisnexis.com/*'] });
function renderSource() {
  if (workflow === 'bills') { $('source').replaceChildren(h('strong', {}, 'State Net'), h('span', {}, 'Follows the bill or Tracking Console you have open.')); return; }
  $('source').replaceChildren(...(source ? [h('strong', {}, source.title || source.url), h('span', {}, source.url)] : [h('span', {}, 'Click the N360 toolbar icon or press Alt+Shift+N on the page you want to capture.')]));
}
async function show(next) {
  const mine = ++generation;
  workflow = next;
  renderSource();
  bills?.deactivate();
  document.querySelectorAll('[data-workflow]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.workflow === next)));
  $('articleView').classList.toggle('hidden', next === 'bills' || next === 'recent');
  $('billView').classList.toggle('hidden', next !== 'bills');
  $('recentView').classList.toggle('hidden', next !== 'recent');
  $('inboxView').classList.toggle('hidden', next !== 'inbox');
  $('articleView').classList.toggle('hidden', ['bills', 'recent', 'inbox'].includes(next));
  notice('');
  if (!authenticated) return;
  void chrome.storage.local.set({ [`workspace:${owner}`]: { workflow: next, source, nonce: requestNonce } });
  if (next === 'inbox') { await inbox(); return; }
  if (next === 'recent') { await recent(); return; }
  if (next === 'bills') {
    const allowed = await permission();
    if (mine !== generation) return;
    $('billPermission').classList.toggle('hidden', allowed);
    $('billEditor').classList.toggle('hidden', !allowed);
    if (allowed) {
      bills ||= await import('./features/bills/panel.js');
      // A slow State Net read must not hold up startup or another capture.
      if (mine === generation) void bills.activate(owner).catch(error => { if (mine === generation) notice(`Could not read State Net: ${error.message}. News and Research are still available.`); });
    }
    return;
  }
  if (!source || isStateNet(source.url)) {
    $('articleView').replaceChildren(h('h2', {}, next === 'research' ? 'Capture a research article' : 'Capture a news article'), h('p', {}, 'Open the article, then click the N360 toolbar icon or press Alt+Shift+N.'), h('p', { class: 'quiet' }, 'News and Research work independently of State Net. Use Inbox to resume an unfinished clip.'));
    return;
  }
  const captured = source, key = `${next}:${captured.url}`;
  $('articleView').replaceChildren(h('p', {}, 'Reading the page…'));
  try {
    if (!forms.has(key)) forms.set(key, articleForm(next, captured, owner).catch(error => { forms.delete(key); throw error; }));
    const form = await forms.get(key);
    if (mine === generation) {
      $('articleView').replaceChildren(form);
      if (captured.selectionText) { form.dispatchEvent(new CustomEvent('clip-selection', { detail: captured.selectionText })); captured.selectionText = ''; }
    }
  } catch (error) {
    if (mine === generation) $('articleView').replaceChildren(h('p', { class: 'warn' }, `${error.message} Click the toolbar icon on this page to grant capture access again. Your saved draft is kept.`));
  }
}
async function inbox() {
  const mine = generation;
  try {
    const entries = await listDrafts(owner);
    if (mine !== generation) return;
    $('inboxView').replaceChildren(h('h2', {}, 'Clipping inbox'), h('p', { class: 'quiet' }, 'Private to your staff account on this browser. These items are saved locally and are not sent automatically.'), ...entries.map(entry => h('article', { class: 'recent-item' }, h('strong', {}, entry.values?.title || entry.title || entry.source.title || entry.source.url), h('span', { class: 'quiet' }, `${entry.workflow} · ${new Date(entry.updatedAt).toLocaleString()}`), h('span', { class: 'quiet' }, entry.source.url), h('div', { class: 'row' }, h('button', { class: 'text-button', onClick: async () => {
      if (entry.workflow === 'bills') { await chrome.tabs.create({ url: entry.source.url }); await show('bills'); }
      else { source = entry.source; forms.delete(`${entry.workflow}:${source.url}`); await show(entry.workflow); }
    } }, 'Resume draft'), h('button', { class: 'text-button', onClick: event => {
      const button = event.currentTarget;
      if (button.dataset.confirm !== 'yes') { button.dataset.confirm = 'yes'; button.textContent = 'Confirm discard'; return; }
      void removeDraft(owner, entry.workflow, entry.draftSource || entry.source.url).then(() => { forms.delete(`${entry.workflow}:${entry.source.url}`); forgetArticleDraft(owner, entry.workflow, entry.source.url); if (entry.workflow === 'bills') bills?.forgetDraft(owner, entry.draftSource); return inbox(); }).catch(error => notice(`Could not discard this local draft: ${error.message}`));
    } }, 'Discard local draft')))), ...(!entries.length ? [h('p', {}, 'No unfinished clips.')] : []));
  } catch (error) { $('inboxView').replaceChildren(h('p', { class: 'warn' }, error.message)); }
}
async function recent() {
  const mine = generation;
  $('recentView').replaceChildren(h('h2', {}, 'Recent items'), h('p', {}, 'Loading…'));
  try {
    const { items } = await post('/api/extension/recent');
    if (mine !== generation) return;
    $('recentView').replaceChildren(h('div', { class: 'row spread' }, h('h2', {}, 'Recent items'), h('button', { class: 'text-button', onClick: recent }, 'Refresh')), h('p', { class: 'quiet' }, 'Recent clips and linked bills across the staff workspace.'), ...items.map(item => h('article', { class: 'recent-item' }, h('span', { class: 'quiet' }, `${item.kind === 'bills' ? 'Bill' : item.kind === 'news' ? 'News' : 'Research'} · ${item.status || 'draft'}`), h('a', { href: editLink(item.editUrl), target: '_blank', rel: 'noopener' }, item.title || 'Untitled'), h('time', { class: 'quiet' }, new Date(item.updatedAt).toLocaleString()))), ...(!items.length ? [h('p', {}, 'No recent items yet.')] : []));
  } catch (error) { if (mine === generation) $('recentView').replaceChildren(h('p', { class: 'warn' }, error.message), h('button', { class: 'text-button', onClick: recent }, 'Try again')); }
}
async function capture(request) {
  if (!request || request.staffId !== owner || request.nonce === requestNonce) return;
  requestNonce = request.nonce;
  // A newer toolbar capture must win even if the earlier page is slow to read.
  const mine = ++generation;
  let tab;
  try { tab = await chrome.tabs.get(request.tabId); } catch { notice('That source tab was closed. Your drafts are kept; capture another page.'); return; }
  if (request.url !== tab.url) { notice('The source page changed after capture. Click the toolbar icon again. Your drafts are kept.'); return; }
  if (!/^https?:\/\//.test(tab.url || '')) { notice('This browser page cannot be captured. Your drafts are kept.'); return; }
  const captured = { tabId: tab.id, url: tab.url, title: tab.title || tab.url, selectionText: request.selectionText || '' };
  if (isStateNet(tab.url)) { await show('bills'); return; }
  let suggested = 'news';
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scholarlyProbe });
    if (result) suggested = 'research';
  } catch { /* restoring an earlier page still permits reading its session draft */ }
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
  $('connection').textContent = authenticated ? `Connected as ${settings.staffName || 'staff'} · Beta` : 'Connect or renew your staff connection. Your local drafts are kept.';
  $('signedOut').classList.toggle('hidden', authenticated);
  $('workspace').classList.toggle('hidden', !authenticated);
  if (!authenticated) { generation++; bills?.deactivate(); }
  else await show(workflow);
}
$('appSettings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('connectButton').addEventListener('click', async event => {
  if (reconnecting) return;
  reconnecting = true; const button = event.currentTarget; button.disabled = true;
  try { await connect(); await connectionChanged(); }
  catch (error) { $('connection').textContent = error.message; }
  finally { reconnecting = false; button.disabled = false; }
});
document.querySelectorAll('[data-workflow]').forEach(button => button.addEventListener('click', () => void show(button.dataset.workflow)));
$('extensionSettings').addEventListener('click', () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }));
chrome.permissions.onRemoved.addListener(() => { bills?.deactivate(); if (workflow === 'bills') void show('bills'); });
chrome.permissions.onAdded.addListener(() => { if (workflow === 'bills') void show('bills'); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.token || changes.tokenExp || changes.staffId)) void connectionChanged();
  if (area === 'session' && changes.captureRequest) {
    if (initialized) void capture(changes.captureRequest.newValue); else pendingCapture = changes.captureRequest.newValue;
  }
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (source && tabId !== source.tabId && workflow !== 'bills') notice('This panel keeps your captured source. Click the toolbar icon to capture the newly selected page.');
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (source?.tabId === tabId && change.url && change.url !== source.url && workflow !== 'bills') notice('The source page changed. This panel keeps your previous draft. Click the toolbar icon to capture the new page.');
});
setInterval(() => { void getSettings().then(settings => { if (authenticated && !isSignedIn(settings)) void connectionChanged(); }); }, 15000);
window.addEventListener('clip-saved', () => { if (workflow === 'recent') void recent(); });
window.addEventListener('draft-changed', () => { if (workflow === 'inbox') void inbox(); });
const initial = await getSettings();
owner = initial.staffId;
const previous = (await chrome.storage.local.get(`workspace:${initial.staffId}`))[`workspace:${initial.staffId}`];
if (previous) { source = previous.source && !isStateNet(previous.source.url) ? previous.source : null; workflow = ['news','research','bills','recent','inbox'].includes(previous.workflow) ? previous.workflow : 'news'; requestNonce = previous.nonce; }
// Recover an article obscured by a State Net capture in an older package.
if (isStateNet(previous?.source?.url)) { const drafts = (await listDrafts(owner)).filter(draft => ['news','research'].includes(draft.workflow) && !isStateNet(draft.source.url)); source = (drafts.find(draft => draft.workflow === workflow) || drafts[0])?.source || null; }
await connectionChanged();
const session = await chrome.storage.session.get(['captureRequest', 'lastSource']);
initialized = true;
if (!source && session.captureRequest?.staffId === owner && session.lastSource && !isStateNet(session.lastSource.url)) source = session.lastSource;
renderSource();
const request = pendingCapture || session.captureRequest;
if (request && request.nonce !== requestNonce) await capture(request);
else if (source && !previous) await show(workflow);
