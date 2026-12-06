const assert = require('node:assert/strict');
const test = require('node:test');

require('../docs/item-checker/checker.js');

const header = '[EventInventoryItem]\tKind\tOption\tPeriod\tCount';
const check = globalThis.checkEventInventory;

test('accepts Windows line endings and preserves long numeric fields', () => {
  const exportText = `\uFEFF${header}\r\n0\t18446744073709551615\t0\t12\t1\r\n`;
  assert.equal(check(exportText), 'Format valid. Checked 1 item row.');
});

test('identifies the source line of an invalid row after a blank line', () => {
  assert.match(check(`${header}\n\n1\t10\t0\t12\t1`), /^Line 3 .* row index 0 /);
});
