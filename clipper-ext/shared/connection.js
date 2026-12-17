export const SITE_URL = 'https://beta.nicotine360.org';
const KEYS = ['token', 'tokenExp', 'connectionId', 'staffId', 'staffName', 'staffRole', 'capabilities'];
let initialized;
let sessionStaffId;
// A panel belongs to one staff account for its entire lifetime. An account
// switch reloads the panel; pending work must never use the new staff's token.
export function bindStaffSession(id) { if (sessionStaffId === undefined && id != null) sessionStaffId = id; }
async function initialize() {
  await (initialized ||= chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }));
}
export async function getSettings() { await initialize(); return chrome.storage.local.get(KEYS); }
export function isSignedIn(s) { return !!s.token?.startsWith('nic360_clip_') && Number(s.tokenExp) * 1000 > Date.now() && Number.isSafeInteger(s.staffId); }
export async function clearConnection() { await chrome.storage.local.remove(['token', 'tokenExp', 'connectionId', 'capabilities']); }
export async function apiFetch(path, options = {}) {
  const settings = await getSettings();
  if (sessionStaffId !== undefined && settings.staffId !== sessionStaffId) throw new Error('The connected staff account changed. Reopen the panel to continue.');
  if (!isSignedIn(settings)) throw Object.assign(new Error('Your connection expired. Reconnect in Settings; your draft is kept.'), { status: 401 });
  if (!path.startsWith('/api/extension/')) throw new Error('Unsupported clipper API path.');
  let response;
  try {
    response = await fetch(SITE_URL + path, { ...options, credentials: 'omit', headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: `Bearer ${settings.token}` } });
  } catch { throw new Error('Could not reach Nicotine360. Check your connection and try again. Your draft is kept.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    // A late response must not erase a newer connection established meanwhile.
    if ((await getSettings()).token === settings.token) await clearConnection();
  }
  if (!response.ok) throw Object.assign(new Error(data.error || `Request failed (${response.status}).`), { status: response.status, code: data.code });
  return data;
}
export const post = (path, body = {}) => apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
export async function signOut() {
  if (isSignedIn(await getSettings())) await post('/api/extension/disconnect');
  await clearConnection();
}
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export async function connect() {
  await initialize();
  const state = secret(), verifier = secret();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const redirect = chrome.identity.getRedirectURL('connect');
  const url = new URL('/extension/connect', SITE_URL);
  url.search = new URLSearchParams({ state, code_challenge: challenge, redirect_uri: redirect }).toString();
  const returned = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
  if (!returned) throw new Error('Connection cancelled.');
  const callback = new URL(returned), expected = new URL(redirect);
  if (callback.origin !== expected.origin || callback.pathname !== expected.pathname || callback.hash || callback.searchParams.getAll('state').length !== 1 || callback.searchParams.get('state') !== state || callback.searchParams.getAll('code').length !== 1)
    throw new Error('Invalid connection response. Please try again.');
  const response = await fetch(SITE_URL + '/api/extension/token', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: callback.searchParams.get('code'), code_verifier: verifier, redirect_uri: redirect }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Connection failed.');
  if (!Number.isSafeInteger(data.user?.id) || !data.capabilities?.includes('unified')) throw new Error('The site has not enabled this N360 Clipper package yet.');
  await chrome.storage.local.set({ token: data.token, tokenExp: data.exp, connectionId: data.connectionId, staffId: data.user.id, staffName: data.user.name, staffRole: data.user.role, capabilities: data.capabilities });
}
export function editLink(value) {
  const url = new URL(value, SITE_URL);
  if (url.origin !== SITE_URL || !url.pathname.startsWith('/admin/collections/')) throw new Error('Invalid staff workspace link.');
  return url.href;
}
