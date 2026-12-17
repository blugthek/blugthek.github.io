const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../docs/runkung-tools/engine.js');
const parser = require('../docs/item-checker/bulk-rewards.js');
const config = require('../docs/runkung-tools/tools.json');

const dates = { from: '2026-12-09', to: '2026-12-10', servers: 'SERVER01, server03' };
const query = (mode, input, settings = config) => engine.query(mode, { ...dates, limit: '100', ...input }, settings, parser);

test('item reports parse spreadsheet rows and match optional variants using configurable log fields', () => {
  const settings = structuredClone(config);
  settings.logFields.option = 'vari08';
  settings.logCodes.items = 42;
  const sql = query('items', {
    items: 'ItemIndex,ItemOption,Item Name\n33559694,0x14,"GM\'s Blessing, Lv.3"', match: 'exact', layout: 'daily',
  }, engine.validateConfig(settings));
  assert.match(sql, /33559694 AS ItemIndex, 20 AS ItemOption/);
  assert.match(sql, /CONVERT\(X'[\da-f]+' USING utf8mb4\)/);
  assert.match(sql, /s\.`vari08`/);
  assert.match(sql, /LogCode IN \(42\)/);
  assert.match(sql, /`SERVER03_261210`/);
  assert.match(sql, /LEFT JOIN logs/);
});

test('log search preserves 64-bit serial IDs and validates dates, servers, and configuration', () => {
  const sql = query('search', { serials: '18446744073709551615', layout: 'search' });
  assert.match(sql, /`ItemSerial` IN \(18446744073709551615\)/);
  assert.match(sql, /`datetime` < '2026-12-11 00:00:00'/);
  const selected = query('search', { layout: 'tables', servers: ['SERVER03'] });
  assert.match(selected, /SERVER03_261209/);
  assert.doesNotMatch(selected, /SERVER01/);
  assert.throws(() => query('search', { layout: 'tables', servers: [] }), /server names/);
  assert.throws(() => query('search', { layout: 'tables', from: '2026-02-30' }), /valid dates/);
  assert.throws(() => query('search', { layout: 'tables', servers: 'unknown server' }), /server names/);
  const settings = structuredClone(config);
  delete settings.resdb.inventory[0].table;
  assert.throws(() => engine.validateConfig(settings), /inventory source/);
});

test('reward pivot totals keep all items in the denominator', () => {
  const sql = query('random', { layout: 'rewardPivot', pools: '5,6', itemIds: '33559694' });
  const [, base, totals, items] = sql.split(/(?:WITH rewards AS \(|\),\ntotals AS \(|\),\nitem_counts AS \()/);
  assert.doesNotMatch(base, /ItemIndex IN/);
  assert.match(totals, /SUM\(CASE WHEN PoolID = 6 THEN 1 ELSE 0 END\) AS `Pool_6`/);
  assert.match(items, /ItemIndex IN \(33559694\)/);
  assert.match(sql, /NULLIF\(MAX\(t\.`Pool_6`\), 0\)/);
});

test('spawn planner counts unique channels and maps and excludes the window end', () => {
  const interval = {
    name: 'Interval', amount: '2', channels: '1-3, 2', perMap: true, maps: 'Red, Blue, red', mode: 'interval', interval: '300', initial: true,
  };
  const wave = { name: 'Wave', amount: '1', channels: '1', mode: 'wave', waves: '23:00, 01:30, 18:00' };
  const hour = engine.planSpawn({ start: '2026-12-20T23:00', end: '2026-12-21T00:00', monsters: [interval] }, config);
  assert.deepEqual(hour.rows, [['Interval', 'interval', 3, 2, 12, 144]]);
  const overnight = engine.planSpawn({ start: '2026-12-20T23:00', end: '2026-12-21T18:00', monsters: [wave] }, config);
  assert.deepEqual(overnight.waveRows, [['Wave', '2026-12-20', 1, 1], ['Wave', '2026-12-21', 1, 1]]);
});
