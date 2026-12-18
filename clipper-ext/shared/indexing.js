import { h, field } from './ui.js';

export function searchableTerms(label, items, selected = [], single = false) {
  const group = crypto.randomUUID();
  const filter = h('input', { type: 'search', class: 'input input-bordered', placeholder: `Search ${label.toLowerCase()}`, 'aria-label': `Search ${label.toLowerCase()}` });
  const selectedIds = new Set([].concat(selected || []).map(String).filter(Boolean));
  const choices = h('div', { class: 'subject-list', role: 'group', 'aria-label': label });
  const rows = items.map(item => {
    const name = item.label || item.name;
    const box = h('input', { type: single ? 'radio' : 'checkbox', name: single ? group : undefined, value: item.id, checked: selectedIds.has(String(item.id)) });
    box.addEventListener('change', () => { if (single && box.checked) rows.forEach(row => { if (row.box !== box) row.box.checked = false; }); });
    const row = h('label', {}, box, name); choices.append(row); return { box, row, name };
  });
  filter.addEventListener('input', () => { const query = filter.value.trim().toLowerCase(); rows.forEach(({ row, name }) => row.classList.toggle('hidden', !name.toLowerCase().includes(query))); });
  const element = h('div', { class: 'stack' }, field(label, filter), choices);
  if (single) element.append(h('button', { type: 'button', class: 'text-button', onClick: () => { rows.forEach(row => { row.box.checked = false; }); element.dispatchEvent(new Event('change', { bubbles: true })); } }, 'Clear primary subject'));
  return { element, get: () => single ? Number(rows.find(row => row.box.checked)?.box.value) || '' : rows.filter(row => row.box.checked).map(row => Number(row.box.value)), set: value => { const ids = new Set([].concat(value || []).map(String)); rows.forEach(row => { row.box.checked = ids.has(row.box.value); }); } };
}
