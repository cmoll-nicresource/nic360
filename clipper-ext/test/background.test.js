import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { randomUUID } from 'node:crypto';

test('selection context menu opens from the user gesture and binds capture to the current staff and top-level source', async () => {
  const events = {}, captures = [], opened = [], menus = [];
  const listener = name => ({ addListener: fn => { events[name] = fn; } });
  const chrome = { action: { onClicked: listener('action') }, commands: { onCommand: listener('command') }, runtime: { onInstalled: listener('install') },
    contextMenus: { onClicked: listener('menu'), removeAll: fn => fn(), create: item => menus.push(item) },
    sidePanel: { open: args => { opened.push(args); return Promise.resolve(); } }, storage: { session: { set: async value => captures.push(value.captureRequest) } } };
  const code = (await readFile(new URL('../background.js', import.meta.url), 'utf8')).replace("import { getSettings } from './shared/connection.js';", '');
  runInNewContext(code, { chrome, crypto: { randomUUID }, console, getSettings: async () => ({ staffId: 42 }) });
  events.install();
  assert.equal(menus[0].contexts[0], 'selection');
  const tab = { id: 7, windowId: 9, url: 'https://news.example/story', title: 'News' };
  events.menu({ menuItemId: 'clip-selection', frameId: 0, selectionText: 'Chosen text' }, tab);
  assert.equal(opened.length, 1, 'open happens before asynchronous settings lookup');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(captures[0].selectionText, 'Chosen text'); assert.equal(captures[0].staffId, 42); assert.equal(captures[0].tabId, 7); assert.equal(captures[0].url, tab.url);
  events.menu({ menuItemId: 'clip-selection', frameId: 3, selectionText: 'Untrusted frame text' }, tab);
  await new Promise(resolve => setImmediate(resolve)); assert.equal(captures.length, 1);
});
