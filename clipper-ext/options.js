import { connect, getSettings, isSignedIn, signOut } from './shared/connection.js';
const $ = id => document.getElementById(id);
const origins = ['https://sn.lexisnexis.com/*'];
async function render() {
  const settings = await getSettings(), signedIn = isSignedIn(settings);
  $('status').textContent = signedIn ? `Connected as ${settings.staffName || 'staff'}. Expires ${new Date(settings.tokenExp * 1000).toLocaleString()}.` : 'Connect your staff account to begin.';
  $('connect').classList.toggle('hidden', signedIn); $('disconnect').classList.toggle('hidden', !signedIn);
  const allowed = await chrome.permissions.contains({ origins });
  $('permission').textContent = allowed ? 'State Net access is enabled.' : 'State Net access is optional. Enable it to use Bills.';
  $('stateNet').classList.toggle('hidden', allowed);
}
async function run(button, work) {
  button.disabled = true; $('error').classList.add('hidden');
  try { await work(); await render(); } catch (error) { $('error').textContent = error.message; $('error').classList.remove('hidden'); }
  finally { button.disabled = false; }
}
$('connect').addEventListener('click', event => void run(event.currentTarget, connect));
$('disconnect').addEventListener('click', event => void run(event.currentTarget, signOut));
$('stateNet').addEventListener('click', event => { const request = chrome.permissions.request({ origins }); void run(event.currentTarget, async () => { if (!await request) throw new Error('State Net access was declined. You can continue using News and Research.'); }); });
chrome.storage.onChanged.addListener((_, area) => { if (area === 'local') void render(); });
await render();
