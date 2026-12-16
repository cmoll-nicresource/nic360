import { getSettings, isSignedIn, signOut, connect } from './shared.js';
import { getMode, setMode } from './backend.js';
import { resetDemo } from './demoBackend.js';
const errorAlert = document.getElementById('errorAlert');
async function render() {
  const mode = await getMode();
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  document.getElementById('resetButton').classList.toggle('hidden', mode !== 'demo');
  document.getElementById('liveSettings').classList.toggle('hidden', mode !== 'live');
  const settings = await getSettings(), connected = isSignedIn(settings);
  document.getElementById('signedInView').classList.toggle('hidden', !connected);
  document.getElementById('connectView').classList.toggle('hidden', connected);
  document.getElementById('staffNameText').textContent = settings.staffName || '';
  document.getElementById('staffRoleText').textContent = settings.staffRole || '';
  document.getElementById('expiryText').textContent = connected ? `Expires ${new Date(settings.tokenExp * 1000).toLocaleString()}` : '';
}
async function run(button, action) {
  button.disabled = true; errorAlert.classList.add('hidden');
  try { await action(); await render(); }
  catch (error) { errorAlert.textContent = error.message; errorAlert.classList.remove('hidden'); }
  finally { button.disabled = false; }
}
document.getElementById('connectButton').addEventListener('click', event => run(event.currentTarget, connect));
document.getElementById('signOutButton').addEventListener('click', event => run(event.currentTarget, signOut));
document.querySelectorAll('input[name="mode"]').forEach(radio => radio.addEventListener('change', () => run(radio, () => setMode(radio.value))));
document.getElementById('resetButton').addEventListener('click', event => run(event.currentTarget, async () => { await resetDemo(); document.getElementById('resetButton').textContent = 'Demo data reset'; }));
render().catch(error => { errorAlert.textContent = error.message; errorAlert.classList.remove('hidden'); });
