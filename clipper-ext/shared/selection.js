import { h } from './ui.js';

// Runs in the source's isolated world, never in the website's JavaScript world.
export function installSelectionPicker(requestId, expectedUrl) {
  if (location.href !== expectedUrl) return { error: 'The source page changed. Capture the page again.' };
  window.__n360SelectionCleanup?.();
  let timeout;
  const cleanup = () => { clearTimeout(timeout); document.removeEventListener('mouseup', selected, true); document.removeEventListener('keyup', selected, true); window.__n360SelectionCleanup = null; };
  const selected = event => {
    if (event.key === 'Escape') { cleanup(); void chrome.runtime.sendMessage({ type: 'selection-cancelled', requestId }).catch(() => {}); return; }
    const target = event.target;
    if (target instanceof Element && target.closest('input,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]')) return;
    const text = window.getSelection()?.toString().trim();
    if (!text) return;
    cleanup();
    void chrome.runtime.sendMessage({ type: 'selected-text', requestId, url: location.href, text: text.slice(0, 300001) }).catch(() => {});
  };
  document.addEventListener('mouseup', selected, true); document.addEventListener('keyup', selected, true);
  timeout = setTimeout(() => { cleanup(); void chrome.runtime.sendMessage({ type: 'selection-cancelled', requestId }).catch(() => {}); }, 120000);
  window.__n360SelectionCleanup = cleanup;
  return { ok: true };
}

export function selectionControls(source, control, persist, maxLength) {
  const box = h('div', { class: 'stack' }), status = h('div', { role: 'status', class: 'stack' });
  let requestId, timer, revision, candidate;
  const stop = () => { requestId = null; clearTimeout(timer); };
  const preview = text => {
    if (text.length > maxLength) { status.replaceChildren(h('p', { class: 'warn' }, `The selected text exceeds ${maxLength.toLocaleString()} characters. Select a shorter passage.`)); return; }
    candidate = text;
    status.replaceChildren(h('p', { class: 'quiet' }, 'Review the selected passage. Your current text is kept until you apply it.'), h('textarea', { class: 'textarea textarea-bordered', rows: 6, readOnly: true, 'aria-label': 'Selected passage', value: text }), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn-primary btn-sm', onClick: () => {
      if (control.value !== revision) { revision = control.value; status.prepend(h('p', { class: 'warn' }, 'Your current text changed while selecting. Review it, then click Replace text again.')); return; }
      const before = control.value, applied = candidate; control.value = applied; persist();
      status.replaceChildren(h('p', { class: 'quiet' }, 'Text replaced. Save the draft when ready.'), h('button', { type: 'button', class: 'text-button', onClick: () => { if (control.value !== applied) { status.replaceChildren(h('p', { class: 'quiet' }, 'You edited the replacement. Your newer wording is kept.')); return; } control.value = before; persist(); status.replaceChildren(); } }, 'Undo replacement'));
    } }, 'Replace text'), h('button', { type: 'button', class: 'text-button', onClick: () => { status.replaceChildren(); } }, 'Keep current text')));
  };
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (!requestId || message.requestId !== requestId || sender.tab?.id !== source.tabId || sender.frameId !== 0) return;
    if (message.type === 'selection-cancelled') { stop(); status.replaceChildren(h('p', { class: 'quiet' }, 'Selection cancelled. Your text is unchanged.')); }
    else if (message.type === 'selected-text' && message.url === source.url && typeof message.text === 'string') { stop(); preview(message.text); }
  });
  box.append(h('button', { type: 'button', class: 'text-button', onClick: async () => {
    requestId = crypto.randomUUID(); revision = control.value;
    try {
      const [installed] = await chrome.scripting.executeScript({ target: { tabId: source.tabId }, func: installSelectionPicker, args: [requestId, source.url] });
      if (!installed?.result?.ok) throw new Error('The source page changed.');
      await chrome.tabs.update(source.tabId, { active: true });
      status.replaceChildren(h('p', { class: 'quiet' }, 'Highlight the replacement passage on the source page, then return here to review it. Press Escape to cancel.'), h('button', { type: 'button', class: 'text-button', onClick: () => { stop(); status.replaceChildren(h('p', { class: 'quiet' }, 'Selection cancelled. Your text is unchanged.')); } }, 'Cancel selection'));
      timer = setTimeout(() => { if (requestId) { stop(); status.replaceChildren(h('p', { class: 'quiet' }, 'Selection timed out. Your text is unchanged.')); } }, 120000);
    } catch { stop(); status.replaceChildren(h('p', { class: 'warn' }, 'Capture the source page with the toolbar icon first, then try selecting text again. Your current text is kept.')); }
  } }, 'Select replacement text on page'), status);
  box.offer = text => { revision = control.value; preview(text); };
  return box;
}
