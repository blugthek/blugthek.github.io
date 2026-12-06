const assert = require('node:assert/strict');
const test = require('node:test');
const { decodeItemKind, encodeItemKind, modifierMask } = require('../docs/item-checker/itemkind.js');
require('../docs/item-checker/catalog.js');

const records = globalThis.cabalItemCatalog.items;
const items = new Map(records);

test('keeps catalogue IDs unique, including aliases and unnamed IDs', () => {
  assert.equal(records.length, items.size);
  assert.ok(items.get('438').includes("Bein's Letter"));
  assert.ok(items.get('438').includes("Aike's Letter"));
  assert.deepEqual(items.get('67109313'), []);
  assert.ok(records.every(([id]) => !(BigInt(id) & modifierMask)));
});

test('resolves encoded costume and high-upgrade values to catalogue entries', () => {
  const costume = decodeItemKind('0x401517c');
  assert.ok(items.get(String(costume.ItemIndex)).includes('[Costume] Starry Night Meowjamas Blue'));
  assert.equal(encodeItemKind(costume.ItemIndex, costume), 67195260n);

  const orb = decodeItemKind('1082365477744');
  assert.ok(items.get(String(orb.ItemIndex)).includes('Palladium Orb'));
  assert.equal(encodeItemKind(orb.ItemIndex, orb), 1082365477744n);
});
