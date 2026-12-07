const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const bulk = require('../docs/item-checker/bulk-rewards.js');
const kind = require('../docs/item-checker/itemkind.js');
const audit = require('../extension/sheet-audit.js');
require('../docs/item-checker/catalog.js');

const catalogue = new Map(globalThis.cabalItemCatalog.items);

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

test('Reward Builder exposes every duration choice before JavaScript runs', () => {
  const page = readFileSync(require('node:path').resolve(__dirname, '../docs/item-checker/index.html'), 'utf8');
  const picker = page.match(/<select id="reward-duration"([^>]*)>([\s\S]*?)<\/select>/);
  assert.ok(picker);
  assert.doesNotMatch(picker[1], /\bdisabled\b/);
  const choices = [...picker[2].matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)];
  assert.deepEqual(choices.map(([, id, label]) => [Number(id), label]),
    bulk.rewardPeriods(kind).map(([id, label]) => [id, label + ' · ' + id]));
});
