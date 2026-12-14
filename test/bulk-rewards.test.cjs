const assert = require('node:assert/strict');
const test = require('node:test');
const rewards = require('../docs/item-checker/bulk-rewards.js');
const kind = require('../docs/item-checker/itemkind.js');
const optionCodec = require('../docs/item-checker/itemoptions.js');
require('../docs/item-checker/catalog.js');
require('../docs/item-checker/checker.js');

const catalogue = new Map(globalThis.cabalItemCatalog.items);
const coupon = ['50337837', '33556525', '1250', '12', 'Yes', 'No', 'คูปอง x1,250', '1', '7 วัน'];
const orb = ['1082365477744', '33555312', '0', '0', 'No', 'No', 'Palladium Orb +20', '1', 'ถาวร'];

test('fills and exports a bead using separate availability and buff timers', () => {
  const bead = ['33561791', '33557695', '0', '9', 'Yes', 'No', 'Blessing Bead - AXP UP(1000%) (1 วัน)', '1', 'ถาวร'];
  const fill = row => rewards.fillRewardRow(row, kind, catalogue);
  const check = row => rewards.checkRewardRow(row, kind, catalogue);

  const partial = [...bead];
  partial[1] = partial[2] = partial[3] = '';
  assert.deepEqual(fill(partial), bead);
  assert.deepEqual(check(bead).diagnostics, []);
  assert.equal(check(bead).knownOption, true);
  assert.match(rewards.rewardEpicPreview(bead, optionCodec, kind, catalogue), /Item available: ถาวร · Buff lasts: 1 วัน/);
  assert.match(rewards.buildRewardExport([check(bead)]), /0\t33561791\t0\t9\t1$/);

  const built = rewards.buildRewardRow({ itemIndex: bead[1], itemOption: '0', duration: '9',
    amount: '1', stackable: true, movable: false, name: bead[6], modifiers: { accountsBelonging: true } }, kind, catalogue);
  assert.deepEqual(built, bead);
  const dropRate = ['5016', '920', '9', '8', 'No', 'No', 'Blessing Bead - Drop Rate (50%) 12hours', '1', '1 วัน'];
  assert.deepEqual(check(dropRate).diagnostics, []);
  dropRate[3] = '9';
  assert.deepEqual(check(dropRate).diagnostics[0].fields, [3, 6]);
  // Wing rentals use a different layout from timed buff beads.
  assert.deepEqual(check(['6342', '2246', '5', '12', 'No', 'No', 'Blessing Bead - Platinum Wing', '1', '7 วัน']).diagnostics, []);
});

test('keeps the recorded Amp. Master Potion x2 option separate from award Amount', () => {
  const row = ['33562366', '33558270', '642', '0', 'Yes', 'No', 'Amp. Master Potion x2', '15', 'ถาวร'];
  const check = row => rewards.checkRewardRow(row, kind, catalogue);
  assert.deepEqual(check(row).diagnostics, []);
  assert.equal(check(row).knownOption, true);
  assert.match(rewards.buildRewardExport([check(row)]), /0\t33562366\t642\t0\t15$/);

  const built = rewards.buildRewardRow({ itemIndex: '33558270', itemOption: '2', duration: '0',
    amount: '15', stackable: true, movable: false, name: '', modifiers: { accountsBelonging: true } }, kind, catalogue);
  assert.deepEqual(built, row);
  assert.equal(kind.decodeItemKind(row[0]).AccountsBelonging, true);

  const other = [...row];
  other[2] = '643';
  other[6] = 'Amp. Master Potion x3';
  assert.equal(check(other).knownOption, false);
  assert.deepEqual(check(other).errors, []);
  assert.deepEqual(check(other).diagnostics[0].fixes, []);
  assert.match(check(other).notes[0], /Unverified Amp\. Master Potion/);
});

test('parses a spreadsheet header, CRLF, quoted cells, and unheaded Markdown', () => {
  const escaped = [...coupon];
  escaped[6] = '"Name with a tab\tand a ""quote"""';
  const tsv = '\uFEFF' + rewards.columns.join('\t') + '\r\n' + escaped.join('\t') + '\r\n';
  assert.equal(rewards.parseRewardRows(tsv)[0][6], 'Name with a tab\tand a "quote"');
  const markdown = [coupon, rewards.columns.map(() => ':---:'), orb]
    .map(row => '| ' + row.join(' | ') + ' |').join('\n');
  assert.deepEqual(rewards.parseRewardRows(markdown), [coupon, orb]);
  assert.throws(() => rewards.parseRewardRows('1\t2\t3\t4\t5\t6\t7\t8\t9\t10'), /more cells/);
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

test('completes short positional rows and maps incomplete reordered headers', () => {
  const short = rewards.parseRewardRows(coupon.slice(0, 7).join('\t'))[0];
  assert.deepEqual(rewards.fillRewardRow(short, kind, catalogue), coupon);

  const partial = rewards.parseRewardRows('Item Name\tPeriod\tItemKind\nPalladium Orb\tถาวร\t1082365477744')[0];
  const completed = rewards.fillRewardRow(partial, kind, catalogue);
  assert.deepEqual(completed, [orb[0], orb[1], '', '0', '', '', 'Palladium Orb', '1', 'ถาวร']);
  const checks = rewards.checkRewardRow(completed, kind, catalogue);
  assert.deepEqual(checks.errors, ['ItemOption must be an unsigned integer.']);
  assert.match(checks.notes.join(' '), /Stackable is empty/);

  const conflicting = [...coupon];
  conflicting[8] = '1 วัน';
  assert.deepEqual(rewards.fillRewardRow(conflicting, kind, catalogue), conflicting);
});

test('builds a reward with the supplied flags and keeps stack count separate from amount', () => {
  const details = {
    itemIndex: coupon[1], itemOption: '1250', duration: '12', amount: '2',
    name: '', stackable: true, movable: false,
    modifiers: { accountsBelonging: true, special: true },
  };
  const row = rewards.buildRewardRow(details, kind, catalogue);
  assert.deepEqual(row, [coupon[0], coupon[1], '1250', '12', 'Yes', 'No', 'คูปอง', '2', '7 วัน']);
  const checked = rewards.checkRewardRow(row, kind, catalogue);
  assert.deepEqual(checked.errors, []);
  assert.match(rewards.buildRewardExport([checked]), /0\t50337837\t1250\t12\t2$/);
  assert.throws(() => rewards.buildRewardRow({ ...details, itemOption: '0' }, kind, catalogue), /positive stack quantity/);
});

test('matches localized minute labels without changing the pasted name', () => {
  const row = ['33559521', '33555425', '30', '0', 'Yes', 'No', 'Extreme Holy Water (15 นาที)', '1', 'ถาวร'];
  assert.deepEqual(rewards.checkRewardRow(row, kind, catalogue).notes, []);
  assert.match(rewards.buildExcelRows([row]), /Extreme Holy Water \(15 นาที\)/);
});

const costume = ['33560418', '33556322', '806758360', '10', 'No', 'No', '[Costume] Lion Doll Clothes', '1', '3 วัน'];
const costumeStats = '(Max Critical Rate+5%),(Critical Rate+4%),(Critical DMG+4%)';

test('maps the alternate sheet order with headers or typed headerless rows', () => {
  const headers = 'Item Kind\tItem Index\tItemOption\tDurationIndex\tStackable\tDisplay Name\tระยะเวลา\tAmt\tItemmove';
  const alternate = row => [row[0], row[1], row[2], row[3], row[4], row[6], row[8], row[7], row[5]].join('\t');
  const body = [coupon, costume].map(alternate).join('\r\n');
  assert.deepEqual(rewards.parseRewardRows(headers + '\r\n' + body), [coupon, costume]);
  assert.deepEqual(rewards.parseRewardRows(body), [coupon, costume]);

  const withoutFlags = [...costume.slice(0, 4), costume[6], costume[7], costume[8]].join('\t');
  assert.deepEqual(rewards.parseRewardRows(withoutFlags), [[...costume.slice(0, 4), '', '', ...costume.slice(6)]]);
  assert.deepEqual(rewards.parseRewardRows(body + '\n' + withoutFlags)[2], [...costume.slice(0, 4), '', '', ...costume.slice(6)]);
});

test('keeps quoted or wrapped costume stats in the item name when round-tripping', () => {
  const alternate = [costume[0], costume[1], costume[2], costume[3], costume[4], costume[6] + '\n' + costumeStats,
    costume[8], costume[7], costume[5]];
  const [unquoted] = rewards.parseRewardRows(alternate.join('\t'));
  alternate[5] = '"' + alternate[5] + '"';
  const [quoted] = rewards.parseRewardRows(alternate.join('\t'));
  assert.deepEqual(quoted, unquoted);
  assert.equal(quoted[6], costume[6] + '\n' + costumeStats);
  assert.deepEqual(rewards.parseRewardRows(rewards.buildExcelRows([quoted])), [quoted]);
  assert.deepEqual(rewards.checkRewardRow(quoted, kind, catalogue).notes, []);
  assert.match(rewards.rewardEpicPreview(quoted, optionCodec), /Pasted stats.*Max Critical Rate \+5%/);
});

test('uses recorded stats only for the exact item and option pair', () => {
  assert.match(rewards.rewardEpicPreview(costume, optionCodec), /Epic \/ slots.*Critical DMG \+4%/);
  const otherCostume = [...costume];
  otherCostume[1] = '1088';
  otherCostume[6] = 'Cutie Santa Suit';
  assert.match(rewards.rewardEpicPreview(otherCostume, optionCodec), /grade 5.*code 8.*7 × 2, 6 × 1/);
  assert.doesNotMatch(rewards.rewardEpicPreview(otherCostume, optionCodec), /Max Critical Rate/);
  assert.equal(rewards.rewardEpicPreview(coupon, optionCodec), '');
  const conflicting = [...costume];
  conflicting[6] += ' (Critical DMG+5%)';
  assert.match(rewards.checkRewardRow(conflicting, kind, catalogue).notes.join(' '), /Pasted stats differ/);
});
