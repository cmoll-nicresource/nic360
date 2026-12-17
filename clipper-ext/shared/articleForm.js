import { catalogs as getCatalogs } from './catalogs.js';
import { readDraft, writeDraft, removeDraft, draftKey } from './drafts.js';
import { editLink, post } from './connection.js';
import { h, field, dateInput } from './ui.js';
import { matchLocationHints } from '../features/news/locationMatching.js';

const memory = new Map();
const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function matchJournal(extracted, journals) {
  let match = journals.find(j => normalize(j.name) === normalize(extracted.journal) && extracted.journal);
  if (!match && extracted.journal) match = journals.find(j => { try { return normalize(new URL(j.homepage).pathname.split('/').filter(Boolean).at(-1)) === normalize(extracted.journal); } catch { return false; } });
  if (!match && /^jama\b/i.test(extracted.journal)) match = journals.find(j => /^jama\b/i.test(j.name));
  if (!match) {
    const hosts = journals.filter(j => { try { return new URL(j.homepage).hostname === new URL(extracted.sourceUrl).hostname; } catch { return false; } });
    if (hosts.length === 1) match = hosts[0];
  }
  return match;
}

export async function articleForm(kind, source, staffId) {
  const research = kind === 'research';
  const key = draftKey(staffId, kind, source.url);
  const [catalogs, stored] = await Promise.all([getCatalogs(), readDraft(staffId, kind, source.url)]);
  if (!memory.has(key) && stored) memory.set(key, stored);
  const saved = memory.get(key);
  let extracted = saved?.extracted;
  if (!extracted) {
    const script = `features/${kind}/contentScript.js`;
    await chrome.scripting.executeScript({ target: { tabId: source.tabId }, files: [script] });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: source.tabId }, args: [kind, source.url], func: (type, expectedUrl) => {
      if (location.href !== expectedUrl) throw new Error('The source page changed. Capture it again with the toolbar icon.');
      return type === 'research' ? window.__nicResearchExtract() : window.__nicClipExtract();
    } });
    extracted = result;
  }
  const suggestions = matchLocationHints(extracted.locationHints, catalogs.locations);
  const journal = research && matchJournal(extracted, catalogs.journals);
  const defaults = research ? { title: extracted.title, authors: extracted.authors, publishedDate: dateInput(extracted.publishedDate), doiLink: extracted.doiLink, body: extracted.body, journalId: journal?.id || '' }
    : { title: extracted.title, excerptText: extracted.excerptText, sourceDate: dateInput(extracted.publishedTime), imageUrl: extracted.imageUrl || '', locationIds: suggestions.ids };
  const values = { ...defaults, ...saved?.values };
  const form = h('form', { class: 'stack clip-form', 'aria-label': research ? 'Research draft' : 'News draft' });
  const controls = {};
  const fields = h('fieldset', { class: 'stack' });
  function add(name, label, multiline = false, type = 'text') {
    const control = h(multiline ? 'textarea' : 'input', { class: multiline ? 'textarea textarea-bordered' : 'input input-bordered', name, type: multiline ? undefined : type, rows: multiline ? (name === 'body' ? 12 : 7) : undefined, value: values[name] || '', required: name === 'title', maxlength: name === 'title' ? 1000 : undefined });
    if (multiline) control.value = values[name] || '';
    controls[name] = control;
    fields.append(field(label, control));
  }
  add('title', 'Title');
  if (research) {
    add('authors', 'Authors (in order)'); add('publishedDate', 'Published date', false, 'date'); add('doiLink', 'DOI link');
    const select = h('select', { class: 'select select-bordered', name: 'journalId' }, h('option', { value: '' }, 'Choose later'), catalogs.journals.map(j => h('option', { value: j.id }, j.name)));
    select.value = String(values.journalId);
    controls.journalId = select;
    fields.append(field('Journal', select), h('p', { class: 'quiet' }, journal ? 'Review the matched journal.' : `Journal detected: ${extracted.journal || 'unknown'}. Choose an existing journal or leave it for review.`));
    add('body', 'Abstract / body', true);
    if (extracted.warnings?.length) fields.append(h('p', { class: 'quiet' }, extracted.warnings.join(' ')));
  } else {
    add('sourceDate', 'Published date', false, 'date'); add('excerptText', 'Excerpt', true); add('imageUrl', 'Preview image (HTTPS URL)');
    const preview = h('img', { class: 'clip-preview hidden', alt: 'News preview', referrerpolicy: 'no-referrer' });
    const updatePreview = () => { const url = controls.imageUrl.value.trim(); preview.classList.toggle('hidden', !/^https:\/\//i.test(url)); if (/^https:\/\//i.test(url)) preview.src = url; else preview.removeAttribute('src'); };
    controls.imageUrl.addEventListener('change', updatePreview); updatePreview(); fields.append(preview);
    const list = h('div', { class: 'subject-list', role: 'group', 'aria-label': 'Locations' }, catalogs.locations.map(location => h('label', {}, h('input', { type: 'checkbox', name: 'locationIds', value: location.id, checked: values.locationIds.includes(location.id) }), location.label || location.name)));
    controls.locationIds = list;
    fields.append(h('div', { class: 'field' }, 'Locations (up to 20)', list), h('p', { class: 'quiet' }, suggestions.unmatched.length ? `Unmatched places: ${suggestions.unmatched.join(', ')}. Review the selected locations.` : 'Review the suggested locations. Subject and product indexing happens on Nicotine360.'));
  }
  const collect = () => Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, name === 'locationIds' ? [...control.querySelectorAll('input:checked')].map(i => Number(i.value)) : control.value]));
  const persist = () => { const draft = { extracted, values: collect() }; memory.set(key, draft); void writeDraft(staffId, kind, source.url, draft); };
  fields.addEventListener('input', persist); fields.addEventListener('change', persist); persist();
  const status = h('div', { class: 'stack', role: 'status' });
  const save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save draft');
  form.append(fields, status, save);
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (save.disabled) return;
    const data = collect();
    save.disabled = fields.disabled = true; status.replaceChildren(h('p', {}, 'Saving…'));
    try {
      const body = research ? { ...data, sourceUrl: extracted.sourceUrl } : { title: data.title, excerptText: data.excerptText, sourceDate: data.sourceDate, locationIds: data.locationIds, sourceUrl: extracted.url, socialPreview: { description: extracted.description, imageUrl: data.imageUrl } };
      const result = await post(`/api/extension/${research ? 'research' : 'articles'}`, body);
      memory.delete(key); await removeDraft(staffId, kind, source.url);
      status.replaceChildren(h('p', {}, result.duplicate ? 'Already on Nicotine360. Open the existing draft.' : 'Saved as a draft. Review and index it on Nicotine360.'), h('a', { class: 'text-button', href: editLink(result.editUrl), target: '_blank', rel: 'noopener' }, 'Open on Nicotine360'), result.warnings?.length ? h('p', { class: 'quiet' }, result.warnings.join(' · ')) : null);
      window.dispatchEvent(new Event('clip-saved'));
    } catch (error) { status.replaceChildren(h('p', { class: 'warn' }, error.message)); }
    finally { save.disabled = fields.disabled = false; }
  });
  return form;
}
