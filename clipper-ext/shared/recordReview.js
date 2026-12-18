import { post, editLink } from './connection.js';
import { h } from './ui.js';

export function recordReview(kind, extracted, collect, source, onTarget, catalogs = {}) {
  const box = h('section', { class: 'reference stack', 'aria-label': 'Existing N360 items' });
  const results = h('div', { class: 'stack' }), preview = h('div', { class: 'stack' });
  const query = h('input', { class: 'input input-bordered', type: 'search', 'aria-label': 'Search existing items', placeholder: 'Search by title or URL' });
  let target = null, fields = [], run = 0, reviewedValues;
  const clear = () => { run++; target = null; fields = []; preview.replaceChildren(); onTarget(null); };
  const draw = records => results.replaceChildren(...(records.length ? records.map(record => h('div', { class: 'stack' }, h('strong', {}, record.title), h('span', { class: 'quiet' }, `${record.status || 'draft'} · Modified ${new Date(record.updatedAt).toLocaleString()}`), h('div', { class: 'row' }, h('a', { class: 'text-button', href: editLink(record.editUrl), target: '_blank', rel: 'noopener' }, 'Open existing item'), h('button', { type: 'button', class: 'text-button', onClick: () => void choose(record.id) }, 'Review an update')))) : [h('p', { class: 'quiet' }, 'No matching item found.')]));
  async function choose(id) {
    clear(); const mine = run; onTarget(null, true); preview.replaceChildren(h('p', {}, 'Loading the latest draft…'));
    try {
      const { record } = await post('/api/extension/records', { op: 'read', kind, id });
      if (mine !== run) return;
      target = record; onTarget(record);
      const explain = h('p', { class: 'quiet' }, 'Choose which fields to replace. Text changes use plain paragraphs. Unselected fields and the published copy are kept.');
      const before = record.values, after = collect();
      reviewedValues = JSON.parse(JSON.stringify(after));
      fields = Object.keys(after).filter(name => JSON.stringify(before[name] ?? '') !== JSON.stringify(after[name] ?? '')).map(name => {
        const box = h('input', { type: 'checkbox', checked: false, value: name, 'aria-label': `Update ${name}` });
        const label = ({ title: 'Title', sourceDate: 'Source date', excerptText: 'Excerpt', imageUrl: 'Preview image', locationIds: 'Locations', primarySubjectId: 'Primary subject', subjectIds: 'Secondary subjects', productIds: 'Products', sectorIds: 'Sectors', authors: 'Authors', publishedDate: 'Published date', doiLink: 'DOI', body: 'Abstract / body', journalId: 'Journal' })[name] || name;
        return { name, box, node: h('div', { class: 'stack' }, h('label', { class: 'row' }, box, label), h('div', { class: 'pair' }, h('div', { class: 'quiet' }, 'Existing: ', show(before[name], name)), h('div', { class: 'quiet' }, 'Proposed: ', show(after[name], name)))) };
      });
      preview.replaceChildren(h('strong', {}, `Updating: ${record.title}`), explain, ...fields.map(f => f.node), ...(!fields.length ? [h('p', {}, 'These fields are unchanged.')] : []), h('button', { type: 'button', class: 'text-button', onClick: () => void choose(id) }, 'Refresh comparison'), h('button', { type: 'button', class: 'text-button', onClick: clear }, 'Cancel update'));
    } catch (error) { if (mine === run) { onTarget(null); preview.replaceChildren(h('p', { class: 'warn' }, error.message)); } }
  }
  const show = (value, field) => {
    const catalog = catalogs[({ locationIds: 'locations', primarySubjectId: 'subjects', subjectIds: 'subjects', productIds: 'products', sectorIds: 'sectors', journalId: 'journals' })[field]];
    const label = id => { const term = catalog?.find(t => t.id === Number(id)); return term?.label || term?.name || (id ? `Unavailable term (${id})` : '(none)'); };
    if (Array.isArray(value)) return value.map(label).join(', ') || '(none)';
    if (catalog) return label(value);
    const text = String(value ?? ''); return text.length > 500 ? h('details', {}, h('summary', {}, text.slice(0,500) + '… Show full text'), h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, text)) : text || '(empty)';
  };
  async function find(search = false) {
    const mine = ++run; results.replaceChildren(h('p', { class: 'quiet' }, 'Checking N360…'));
    try {
      const { records } = await post('/api/extension/records', { kind, op: search ? 'search' : 'match', query: query.value.trim(), sourceUrl: extracted.sourceUrl || extracted.url || source.url, doiLink: extracted.doiLink });
      if (mine === run) draw(records);
    } catch (error) { if (mine === run) results.replaceChildren(h('p', { class: 'warn' }, error.message), h('button', { type: 'button', class: 'text-button', onClick: () => void find(search) }, 'Check again')); }
  }
  box.append(h('strong', {}, 'Already on N360?'), results, h('div', { class: 'row' }, query, h('button', { type: 'button', class: 'text-button', onClick: () => void find(true) }, 'Search existing items')), preview);
  void find();
  return { element: box, update: async values => {
    if (!target) return null;
    const selected = fields.filter(f => f.box.checked).map(f => f.name);
    if (!selected.length) throw new Error('Choose at least one field in the update comparison.');
    // Re-render the comparison if wording changed after the user reviewed it.
    if (JSON.stringify(values) !== JSON.stringify(reviewedValues)) throw new Error('Your fields changed. Refresh the comparison and review the proposed update again.');
    return post('/api/extension/records', { op: 'update', kind, id: target.id, revision: target.revision, fields: selected, values });
  }, get target() { return target; } };
}
