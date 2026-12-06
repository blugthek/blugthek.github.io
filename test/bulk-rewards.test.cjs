const assert = require('node:assert/strict');
const test = require('node:test');
const rewards = require('../docs/item-checker/bulk-rewards.js');
const kind = require('../docs/item-checker/itemkind.js');
require('../docs/item-checker/catalog.js');
require('../docs/item-checker/checker.js');

const catalogue = new Map(globalThis.cabalItemCatalog.items);
const coupon = ['50337837', '33556525', '1250', '12', 'Yes', 'No', 'คูปอง x1,250', '1', '7 วัน'];
const orb = ['1082365477744', '33555312', '0', '0', 'No', 'No', 'Palladium Orb +20', '1', 'ถาวร'];

test('parses a spreadsheet header, CRLF, quoted cells, and unheaded Markdown', () => {
  const escaped = [...coupon];
  escaped[6] = '"Name with a tab\tand a ""quote"""';
  const tsv = '\uFEFF' + rewards.columns.join('\t') + '\r\n' + escaped.join('\t') + '\r\n';
  assert.equal(rewards.parseRewardRows(tsv)[0][6], 'Name with a tab\tand a "quote"');
  const markdown = [coupon, rewards.columns.map(() => ':---:'), orb]
    .map(row => '| ' + row.join(' | ') + ' |').join('\n');
  assert.deepEqual(rewards.parseRewardRows(markdown), [coupon, orb]);
  assert.throws(() => rewards.parseRewardRows('1\t2'), /Expected nine/);
});

test('checks name, quantity, upgrade, and Thai period while keeping large values exact', () => {
  const check = row => rewards.checkRewardRow(row, kind, catalogue);
  const checked = [check(coupon), check(orb)];
  for (const row of checked) {
    assert.deepEqual(row.errors, []);
    assert.deepEqual(row.notes, []);
  }
  const output = rewards.buildRewardExport(checked);
  assert.match(output, /0\t50337837\t1250\t12\t1\n1\t1082365477744\t0\t0\t1$/);
  assert.equal(globalThis.checkEventInventory(output), 'Format valid. Checked 2 item rows.');

  const changed = [...coupon];
  changed[2] = '100';
  changed[8] = '1 วัน';
  const result = check(changed);
  assert.match(result.errors.join(' '), /Stack quantity/);
  assert.match(result.notes.join(' '), /DurationIndex 9/);
  assert.throws(() => rewards.buildRewardExport([result]), /Fix the flagged rows/);

  const wrongIndex = [...orb];
  wrongIndex[1] = '33556525';
  assert.match(check(wrongIndex).errors.join(' '), /resolves to ItemIndex 33555312/);
});

test('copies the nine displayed columns with optional Excel headers', () => {
  assert.equal(rewards.buildExcelRows([coupon]), coupon.join('\t'));
  const withHeaders = rewards.buildExcelRows([coupon, orb], { includeHeaders: true });
  assert.deepEqual(withHeaders.split('\r\n'), [rewards.columns, coupon, orb].map(row => row.join('\t')));
  assert.deepEqual(rewards.parseRewardRows(withHeaders), [coupon, orb]);
});

test('escapes spreadsheet cell boundaries and protects long codes and formula-like text', () => {
  const row = [...coupon];
  row[0] = '050337837';
  row[2] = '18446744073709551615';
  row[6] = '=Name "with"\ta tab';
  const text = rewards.buildExcelRows([row]);
  assert.match(text, /^'050337837\t33556525\t'18446744073709551615\t/);
  assert.match(text, /"'=Name ""with""\ta tab"/);
  const [pasted] = rewards.parseRewardRows(text);
  const verified = rewards.checkRewardRow(pasted, kind, catalogue);
  assert.deepEqual(verified.errors, []);
  assert.equal(verified.fields[1], '18446744073709551615');
});
