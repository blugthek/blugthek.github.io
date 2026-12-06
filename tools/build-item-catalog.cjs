const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const checker = resolve(__dirname, '../docs/item-checker');
const input = new TextDecoder('utf-8', { fatal: true }).decode(
  readFileSync(resolve(checker, 'plaintextdata/itemlist.txt')),
);
const [header, ...lines] = input.split(/\r?\n/);
if (!/^Item Name\tIndex(?:\t|$)/.test(header)) {
  throw new Error('Expected the Item Name and Index columns in itemlist.txt.');
}

const records = new Map();
let sourceRows = 0;
for (const [lineNumber, line] of lines.entries()) {
  if (!line.trim()) continue;
  const [rawName, rawId] = line.split('\t');
  const id = rawId?.trim();
  if (!id || !/^\d+$/.test(id)) throw new Error('Invalid Item ID on line ' + (lineNumber + 2));

  sourceRows++;
  const key = BigInt(id).toString();
  const names = records.get(key) ?? new Set();
  const name = rawName.trim().normalize('NFC');
  if (name) names.add(name);
  records.set(key, names);
}

const items = Array.from(records, ([id, names]) => [id, [...names]]);
const entries = items.map(item => '    ' + JSON.stringify(item)).join(',\n');
writeFileSync(resolve(checker, 'catalog.js'),
  'globalThis.cabalItemCatalog = {\n  sourceRows: ' + sourceRows + ',\n  items: [\n' + entries + '\n  ],\n};\n');
console.log(sourceRows + ' source rows, ' + items.length + ' distinct IDs, ' +
  items.filter(([, names]) => !names.length).length + ' IDs without a name.');
