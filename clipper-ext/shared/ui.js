export { h } from '../features/bills/lib/dom.js';
export const field = (label, control) => {
  const wrapper = document.createElement('label');
  wrapper.className = 'field';
  control.setAttribute('aria-label', label);
  wrapper.append(label, control);
  return wrapper;
};
export const dateInput = value => /^\d{4}-\d{2}-\d{2}/.exec(value || '')?.[0] || '';
