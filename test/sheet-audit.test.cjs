const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const bulk = require('../docs/item-checker/bulk-rewards.js');
const kind = require('../docs/item-checker/itemkind.js');
const audit = require('../extension/sheet-audit.js');
require('../docs/item-checker/catalog.js');

const catalogue = new Map(globalThis.cabalItemCatalog.items);

test('maps bead duration corrections to the right spreadsheet columns', () => {
  const csv = [
    'Item Kind,Item Index,ItemOption,ItemDuration,Stackable,Display Name,ระยะเวลา,Amt,Itemmove',
    '33561791,33557695,12,9,No,Blessing Bead - AXP UP(1000%) (1 วัน),7 วัน,1,No',
    '33561791,33557695,12,9,No,Blessing Bead - AXP UP(1000%) (1 วัน),3 วัน,1,No',
    '5016,920,9,10,No,Blessing Bead - Drop Rate (50%) 12hours,1 วัน,1,No',
  ].join('\n');
  const report = audit.checkSheet(audit.rewardRows(csv, bulk), bulk, kind, catalogue);
  assert.deepEqual(report.rows[0].diagnostics, []);
  assert.deepEqual(report.audits, []);
  assert.deepEqual(report.rows[1].diagnostics[0].fixes.map(({ cell, value }) => [cell, value]), [['C3', '10'], ['G3', '7 วัน']]);
  assert.deepEqual(report.rows[2].diagnostics[0].fixes.map(({ cell, value }) => [cell, value]), [['D4', '8']]);
});

test('uses the Amp. Master Potion exception in Sheets and offers recorded corrections', () => {
  const csv = [
    bulk.columns.join(','),
    '33562366,33558270,642,0,Yes,No,Amp. Master Potion x2,6,ถาวร',
    '33562366,33558270,2,0,Yes,No,Amp. Master Potion x2,3,ถาวร',
    '33558270,33558270,642,0,Yes,No,Amp. Master Potion x2,3,ถาวร',
    '33562366,33558270,642,0,Yes,No,Amp. Master Potion x3,3,ถาวร',
  ].join('\n');
  const report = audit.checkSheet(audit.rewardRows(csv, bulk), bulk, kind, catalogue);
  assert.deepEqual(report.rows[0].diagnostics, []);
  assert.ok(!report.audits.some(entry => entry.key === 'reward-audit:33562366:642'));
  assert.ok(report.audits.some(entry => entry.key === 'reward-audit:33562366:2'));
  for (const [offset, cell, value] of [[1, 'C3', '642'], [2, 'A4', '33562366'], [3, 'G5', 'Amp. Master Potion x2']]) {
    const [fix] = report.rows[offset].diagnostics[0].fixes;
    assert.deepEqual([fix.cell, fix.value], [cell, value]);
  }
});

test('exports saved audit pairs with exact IDs, multiline text, and no sheet metadata', () => {
  const confirmedText = 'คำอธิบาย "คูปอง"\nใช้กับบัญชีนี้';
  const observations = ['คูปอง x1,000', 'คูปอง\nแบบพิเศษ'];
  const confirmedAt = '2026-12-07T05:00:00.000Z';
  const saved = audit.confirmedAudits({
    'reward-audit:9007199254740993:806758360': {
      expected: confirmedText, observed: observations, updatedAt: confirmedAt, sheetUrl: 'private',
    },
    'reward-audit:2:3': { expected: ' =1+1' },
    'reward-audit:4:5': { observed: observations },
    'reward-audit:bad:6': { expected: 'Invalid IDs' },
    otherSetting: { expected: 'Unrelated setting' },
  });
  assert.deepEqual(saved, [
    { itemKind: '9007199254740993', itemOption: '806758360', confirmedText, observations, confirmedAt },
    { itemKind: '2', itemOption: '3', confirmedText: ' =1+1', observations: [], confirmedAt: null },
  ]);

  const csv = audit.buildAuditCsv(saved);
  assert.equal(csv[0], '\uFEFF');
  assert.deepEqual(bulk.parseDelimitedRows(csv, ','), [
    ['itemKind', 'itemOption', 'confirmedText', 'observationsJson', 'confirmedAt'],
    ['9007199254740993', '806758360', confirmedText, JSON.stringify(observations), confirmedAt],
    ['2', '3', "' =1+1", '[]', ''],
  ]);
});

test('scopes automatic reads to the current Google Sheets tab', () => {
  const url = new URL('https://docs.google.com/spreadsheets/u/1/d/test_sheet/edit?gid=4#gid=21&range=A1:C5');
  assert.equal(audit.sheetAddress(url).urls[0],
    'https://docs.google.com/spreadsheets/u/1/d/test_sheet/export?format=csv&gid=21');
  assert.equal(audit.sheetAddress(new URL('https://docs.google.com/document/d/test_sheet/edit')), null);
  assert.equal(audit.sheetAddress(new URL('https://example.com/spreadsheets/d/test_sheet/edit')), null);
});

test('finds multiple reward tables in sheet CSV and keeps option audits scoped to the kind', () => {
  const csv = [
    'Event rewards',
    '',
    'Item Kind,Item Index,ItemOption,DurationIndex,Stackable,Display Name,ระยะเวลา,Amt,Itemmove',
    '33560418,33556322,806758360,10,No,"[Costume] Lion Doll Clothes\n(Max Critical Rate+5%),(Critical Rate+4%),(Critical DMG+4%)",3 วัน,1,No',
    '',
    'ItemKind,ItemOption,ItemIndex,Item Name,DurationIndex,Stackable,Itemmove',
    '103488,806758360,1088,"Cutie Santa Suit\n(Max Critical Rate+7%),(Critical Rate+6%)",12,No,No',
    '123,0,9,Incorrect ID,0,No,No',
  ].join('\n');
  const rows = audit.rewardRows(csv, bulk);
  assert.deepEqual(rows.map(row => row.number), [4, 7, 8]);
  const report = audit.checkSheet(rows, bulk, kind, catalogue);
  assert.deepEqual(report.rows.map(row => row.errors.length), [0, 0, 1]);
  const [lion, santa] = report.audits;
  assert.notEqual(lion.key, santa.key);
  assert.equal(audit.auditState(lion, undefined), 'New');
  assert.equal(audit.auditState(lion, { expected: 'Max Critical Rate +5%, Critical Rate +4%, Critical DMG +4%' }), 'Confirmed');
  assert.equal(audit.auditState(santa, { expected: lion.observations[0].text }), 'Different');
});

test('ends a reward table at another section and reads relocated headers independently', () => {
  const csv = [
    'Unique Code,-,,,300',
    ',Item Kind,Item Index,ItemOption,DurationIndex,Stackable,Display Name,ระยะเวลา,Amt,Itemmove',
    ',33560621,33556525,1250,12,Yes,"คูปอง x1,250",7 วัน,1,No',
    ',33560621,33556525,broken,12,Yes,คูปอง,7 วัน,1,No',
    ',FOR GP,,,,,FOR BD,เพิ่มเติม',
    ',ชุดไฟล์,Code รีวิว,สถานะ,ผู้รับผิดชอบ,,ผู้เช็ค CODE',
    ',1',
    ',2,8182',
    '',
    '3,4,5,6,7',
    'Amt,Itemmove,Display Name,ItemOption,ระยะเวลา,Stackable,Item Kind,DurationIndex,Item Index',
    '1,No,คูปอง,1250,7 วัน,Yes,33560621,12,33556525',
    '',
    '1,No,คูปอง,1250,7 วัน,Yes,33560621,12,33556525',
  ].join('\n');
  const rows = audit.rewardRows(csv, bulk);
  assert.deepEqual(rows.map(row => row.number), [3, 4, 12]);
  assert.deepEqual(rows[2].values,
    ['33560621', '33556525', '1250', '12', 'Yes', 'No', 'คูปอง', '1', '7 วัน']);
  const report = audit.checkSheet(rows, bulk, kind, catalogue);
  assert.deepEqual(report.rows.map(row => row.errors.length), [0, 1, 0]);
});

test('does not resume checking on numbered tracker rows after a blank separator', () => {
  const reward = '33560621,33556525,1250,12,Yes,No,คูปอง,1,7 วัน';
  const replacements = Array.from({ length: 25 }, (_, index) => String(index + 1));
  const csv = [bulk.columns.join(','), ...Array(12).fill(reward), '', ...replacements].join('\n');
  const rows = audit.rewardRows(csv, bulk);
  const checked = audit.checkSheet(rows, bulk, kind, catalogue);
  assert.equal(checked.rows.length, 12);
  assert.equal(checked.rows.filter(row => row.errors.length || row.notes.length).length, 0);
});

test('maps mismatches to the real Sheets columns after header reordering', () => {
  const prefix = ','.repeat(25);
  const csv = [
    'Rewards',
    prefix + 'Item Kind,Item Index,Display Name,ระยะเวลา,ItemOption,DurationIndex,Stackable,Amt,Itemmove',
    prefix + '33559694,33555598,GM\'s Blessing (Lv. 3) Holy Water x20,ถาวร,20,12,Yes,1,No',
  ].join('\n');
  const [row] = audit.checkSheet(audit.rewardRows(csv, bulk), bulk, kind, catalogue).rows;
  assert.deepEqual(row.errors, []);
  assert.equal(row.diagnostics[0].severity, 'mismatch');
  assert.deepEqual(row.diagnostics[0].cells, [
    { address: 'AE3', label: 'DurationIndex', value: '12' },
    { address: 'AC3', label: 'Period', value: 'ถาวร' },
  ]);
  assert.equal(audit.cellLink('https://docs.google.com/spreadsheets/d/demo/edit?gid=42#range=A1', 'AE3'),
    'https://docs.google.com/spreadsheets/d/demo/edit?gid=42#range=AE3&gid=42');

  const [pasted] = audit.checkSheet(audit.rewardRows(csv, bulk).map(({ number, values }) => ({ number, values })),
    bulk, kind, catalogue).rows;
  assert.ok(pasted.diagnostics[0].cells.every(cell => cell.address === null));
});

test('Reward Builder exposes every duration choice before JavaScript runs', () => {
  const page = readFileSync(require('node:path').resolve(__dirname, '../docs/item-checker/index.html'), 'utf8');
  const picker = page.match(/<select id="reward-duration"([^>]*)>([\s\S]*?)<\/select>/);
  assert.ok(picker);
  assert.doesNotMatch(picker[1], /\bdisabled\b/);
  const choices = [...picker[2].matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)];
  assert.deepEqual(choices.map(([, id, label]) => [Number(id), label]),
    bulk.rewardPeriods(kind).map(([id, label]) => [id, label + ' · ' + id]));
});
