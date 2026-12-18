import { catalogs as getCatalogs } from './catalogs.js';
import { readDraft, writeDraft, removeDraft, draftKey } from './drafts.js';
import { editLink, post } from './connection.js';
import { h, field, dateInput } from './ui.js';
import { matchLocationHints } from '../features/news/locationMatching.js';
import { searchableTerms } from './indexing.js';
import { selectionControls } from './selection.js';
import { recordReview } from './recordReview.js';

const memory = new Map();
export const forgetArticleDraft = (staffId, kind, url) => memory.delete(draftKey(staffId, kind, url));
const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function matchJournal(extracted, journals) {
  let match = journals.find(j => normalize(j.name) === normalize(extracted.journal) && extracted.journal);
  if (!match && extracted.journal) match = journals.find(j => { try { return normalize(new URL(j.homepage).pathname.split('/').filter(Boolean).at(-1)) === normalize(extracted.journal); } catch { return false; } });
  if (!match && /^jama\b/i.test(extracted.journal)) match = journals.find(j => /^jama\b/i.test(j.name));
  if (!match) { const hosts = journals.filter(j => { try { return new URL(j.homepage).hostname === new URL(extracted.sourceUrl).hostname; } catch { return false; } }); if (hosts.length === 1) match = hosts[0]; }
  return match;
}

export async function articleForm(kind, source, staffId) {
  const research = kind === 'research', key = draftKey(staffId, kind, source.url);
  const [catalogs, stored] = await Promise.all([getCatalogs(), readDraft(staffId, kind, source.url)]);
  if (!memory.has(key) && stored) memory.set(key, stored);
  const saved = memory.get(key);
  let extracted = saved?.extracted;
  if (!extracted) {
    await chrome.scripting.executeScript({ target: { tabId: source.tabId }, files: [`features/${kind}/contentScript.js`] });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: source.tabId }, args: [kind, source.url], func: (type, expectedUrl) => {
      if (location.href !== expectedUrl) throw new Error('The source page changed. Capture it again with the toolbar icon.');
      return type === 'research' ? window.__nicResearchExtract() : window.__nicClipExtract();
    } });
    extracted = result;
  }
  const suggestions = matchLocationHints(extracted.locationHints, catalogs.locations), journal = research && matchJournal(extracted, catalogs.journals);
  const defaults = research ? { title: extracted.title, authors: extracted.authors, publishedDate: dateInput(extracted.publishedDate), doiLink: extracted.doiLink, body: extracted.body, journalId: journal?.id || '' }
    : { title: extracted.title, excerptText: extracted.excerptText, sourceDate: dateInput(extracted.publishedTime), imageUrl: extracted.imageUrl || '', locationIds: suggestions.ids, primarySubjectId: '', subjectIds: [], productIds: [], sectorIds: [] };
  const values = { ...defaults, ...saved?.values }, controls = {}, terms = {};
  const form = h('form', { class: 'stack clip-form', 'aria-label': research ? 'Research draft' : 'News draft' });
  const fields = h('fieldset', { class: 'stack' }), status = h('div', { class: 'stack', role: 'status' }), localStatus = h('p', { class: 'quiet', role: 'status' });
  const save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save draft');
  function add(name, label, multiline = false, type = 'text') {
    const control = h(multiline ? 'textarea' : 'input', { class: multiline ? 'textarea textarea-bordered' : 'input input-bordered', name, type: multiline ? undefined : type, rows: multiline ? (name === 'body' ? 12 : 7) : undefined, value: values[name] || '', required: name === 'title', maxlength: name === 'title' ? 1000 : undefined });
    if (multiline) control.value = values[name] || '';
    controls[name] = control; fields.append(field(label, control));
  }
  const collect = () => ({ ...Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, control.value])), ...Object.fromEntries(Object.entries(terms).map(([name, term]) => [name, term.get()])) });
  let writes = Promise.resolve(), savedSequence = 0;
  const persist = () => {
    const draft = { extracted, values: collect(), source }, sequence = ++savedSequence;
    memory.set(key, draft); localStatus.textContent = 'Saving locally…';
    writes = writes.catch(() => {}).then(() => writeDraft(staffId, kind, source.url, draft)).then(() => { if (sequence === savedSequence) localStatus.textContent = 'Saved locally · available in Inbox'; }).catch(() => { localStatus.textContent = 'Could not save locally. Keep this panel open and save to N360 before closing.'; });
  };
  add('title', 'Title');
  if (research) {
    add('authors', 'Authors (in order)'); add('publishedDate', 'Published date', false, 'date'); add('doiLink', 'DOI link');
    const select = h('select', { class: 'select select-bordered', name: 'journalId' }, h('option', { value: '' }, 'Choose later'), catalogs.journals.map(j => h('option', { value: j.id }, j.name)));
    select.value = String(values.journalId); controls.journalId = select;
    fields.append(field('Journal', select), h('p', { class: 'quiet' }, journal ? 'Review the matched journal.' : `Journal detected: ${extracted.journal || 'unknown'}. Choose an existing journal or leave it for review.`));
    add('body', 'Abstract / body', true);
    const doiStatus = h('div', { class: 'stack', role: 'status' });
    fields.append(h('button', { class: 'text-button', type: 'button', onClick: async event => {
      const button = event.currentTarget; button.disabled = true;
      doiStatus.replaceChildren(h('p', { class: 'quiet' }, 'Looking up DOI metadata…'));
      const requestedDoi = controls.doiLink.value;
      try {
        const { metadata } = await post('/api/extension/doi', { doiLink: requestedDoi });
        if (requestedDoi !== controls.doiLink.value) throw new Error('The DOI changed. Look it up again.');
        const matched = matchJournal({ ...metadata, sourceUrl: source.url }, catalogs.journals);
        const proposed = { title: metadata.title, authors: metadata.authors, publishedDate: metadata.publishedDate, doiLink: metadata.doiLink, ...(matched ? { journalId: String(matched.id) } : {}) };
        const choices = Object.entries(proposed).filter(([, value]) => value).map(([name, value]) => ({ name, value, previous: controls[name].value, box: h('input', { type: 'checkbox', checked: !controls[name].value, 'aria-label': `Use DOI ${name}` }) }));
        doiStatus.replaceChildren(h('p', { class: 'quiet' }, `Crossref · ${metadata.journal || 'Journal not supplied'}. Choose the fields to apply.`), ...choices.map(choice => h('label', { class: 'stack' }, h('span', { class: 'row' }, choice.box, `${choice.name}: ${choice.value}`), h('small', {}, `Current: ${choice.previous || '(empty)'}`))), h('button', { type: 'button', class: 'text-button', onClick: () => {
          if (controls.doiLink.value !== requestedDoi || choices.some(choice => choice.box.checked && controls[choice.name].value !== choice.previous)) { doiStatus.prepend(h('p', { class: 'warn' }, 'A field changed while you reviewed the DOI. Look it up again before applying.')); return; }
          choices.filter(c => c.box.checked).forEach(c => { controls[c.name].value = c.value; }); persist(); doiStatus.replaceChildren(h('p', {}, 'Selected DOI metadata applied. Review before saving.'));
        } }, 'Apply selected DOI metadata'));
      } catch (error) { doiStatus.replaceChildren(h('p', { class: 'warn' }, error.message)); }
      finally { button.disabled = false; }
    } }, 'Find missing metadata from DOI'), doiStatus);
    if (extracted.warnings?.length) fields.append(h('p', { class: 'quiet' }, extracted.warnings.join(' ')));
  } else {
    add('sourceDate', 'Published date', false, 'date'); add('excerptText', 'Excerpt', true); add('imageUrl', 'Preview image (HTTPS URL)');
    const preview = h('img', { class: 'clip-preview hidden', alt: 'News preview', referrerpolicy: 'no-referrer' });
    const updatePreview = () => { const url = controls.imageUrl.value.trim(); preview.classList.toggle('hidden', !/^https:\/\//i.test(url)); if (/^https:\/\//i.test(url)) preview.src = url; else preview.removeAttribute('src'); };
    controls.imageUrl.addEventListener('change', updatePreview); updatePreview(); fields.append(preview);
    for (const [name, label, items, single] of [['locationIds', 'Locations', catalogs.locations], ['primarySubjectId', 'Primary subject', catalogs.subjects.filter(s => s.primaryEligible !== false), true], ['subjectIds', 'Secondary subjects', catalogs.subjects], ['productIds', 'Products', catalogs.products || []], ['sectorIds', 'Sectors', catalogs.sectors || []]]) {
      terms[name] = searchableTerms(label, items, values[name], single); fields.append(terms[name].element);
    }
    if (suggestions.unmatched.length) fields.append(h('p', { class: 'quiet' }, `Unmatched places: ${suggestions.unmatched.join(', ')}.`));
  }
  const picker = selectionControls(source, controls[research ? 'body' : 'excerptText'], persist, research ? 300000 : 10000);
  controls[research ? 'body' : 'excerptText'].closest('.field').after(picker);
  form.addEventListener('clip-selection', event => { if (typeof event.detail === 'string') picker.offer(event.detail); });
  const review = recordReview(kind, extracted, collect, source, (target, loading = false) => { save.disabled = loading; save.textContent = target ? 'Save selected changes as draft' : 'Save draft'; }, catalogs);
  fields.addEventListener('input', persist); fields.addEventListener('change', persist);
  form.append(review.element, fields, localStatus, status, save);
  persist();
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (save.disabled) return;
    const data = collect(); save.disabled = fields.disabled = true; review.element.inert = true; status.replaceChildren(h('p', {}, 'Saving…'));
    try {
      const body = research ? { ...data, sourceUrl: extracted.sourceUrl } : { ...data, sourceUrl: extracted.url, socialPreview: { description: extracted.description, imageUrl: data.imageUrl } };
      const result = review.target ? await review.update(data) : await post(`/api/extension/${research ? 'research' : 'articles'}`, body);
      await writes;
      if (!result.duplicate) { memory.delete(key); await removeDraft(staffId, kind, source.url); }
      status.replaceChildren(h('p', {}, result.duplicate ? 'Already on Nicotine360. Open the existing draft.' : 'Saved as a draft. Review and index it on Nicotine360.'), h('a', { class: 'text-button', href: editLink(result.editUrl), target: '_blank', rel: 'noopener' }, 'Open on Nicotine360'), ...(result.warnings?.length ? [h('p', { class: 'quiet' }, result.warnings.join(' · '))] : []));
      localStatus.textContent = result.duplicate ? 'Your local wording is kept in Inbox. Review an update or discard it when finished.' : 'Saved to N360'; window.dispatchEvent(new Event('clip-saved'));
    } catch (error) { status.replaceChildren(h('p', { class: 'warn' }, error.message)); }
    finally { save.disabled = fields.disabled = false; review.element.inert = false; }
  });
  return form;
}
