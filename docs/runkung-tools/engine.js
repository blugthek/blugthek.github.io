(() => {
  'use strict';

  const day = 86400000;
  const idPattern = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
  const serverPattern = /^SERVER\d{1,9}$/;
  const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
  const unique = values => [...new Set(values)];
  const name = value => {
    requireValue(typeof value === 'string' && idPattern.test(value), 'Invalid SQL identifier in tool configuration.');
    return value;
  };
  const my = value => '`' + name(value) + '`';
  const ms = value => '[' + name(value) + ']';
  const utf8 = new TextEncoder();
  function mysqlText(value) {
    const hex = Array.from(utf8.encode(value), byte => byte.toString(16).padStart(2, '0')).join('');
    return `CONVERT(X'${hex}' USING utf8mb4)`;
  }

  function number(value, label) {
    const text = String(value ?? '').trim();
    requireValue(/^(?:\d+|0x[\da-f]+)$/i.test(text), label + ' must be an unsigned integer.');
    const bigint = BigInt(text);
    requireValue(bigint <= 18446744073709551615n, label + ' exceeds 64 bits.');
    return String(bigint);
  }

  function numbers(value, label) {
    return unique(String(value ?? '').trim().split(/[\s,]+/).filter(Boolean).map(entry => number(entry, label)));
  }

  function bounded(value, label, min, max) {
    const parsed = Number(number(value, label));
    requireValue(parsed >= min && parsed <= max, `${label} must be from ${min} to ${max}.`);
    return parsed;
  }

  function validateConfig(config) {
    requireValue(config && Array.isArray(config.servers) && config.servers.length &&
      config.servers.every(server => typeof server === 'string' && serverPattern.test(server)), 'Use server names such as SERVER01.');
    for (const key of ['items', 'dungeons', 'drops', 'randomCost', 'randomReward']) {
      bounded(config.logCodes?.[key], key + ' log code', 1, 2147483647);
    }
    for (const key of ['dungeon', 'monster', 'kind', 'option', 'costPool', 'rewardPool', 'currency', 'openCount', 'cost']) {
      name(config.logFields?.[key]);
    }
    const { resdb, combat, spawn } = config;
    for (const value of [resdb?.prefix, resdb?.schema, resdb?.alzTable, combat?.database,
      combat?.schema, combat?.styles, combat?.nationsProcedure]) name(value);
    requireValue(Array.isArray(resdb.inventory) && resdb.inventory.length && resdb.inventory.every(source =>
      source && typeof source.label === 'string' && source.label && typeof source.table === 'string' && idPattern.test(source.table) &&
      ['account', 'character', 'none'].includes(source.owner)), 'Check the RESDB inventory source definitions.');
    requireValue(Array.isArray(combat.nations) && combat.nations.length, 'Set at least one nation.');
    for (const nation of combat.nations) bounded(nation, 'Nation', 0, 2147483647);
    requireValue(Number.isInteger(spawn?.offsetMinutes) && Math.abs(spawn.offsetMinutes) <= 840,
      'Set a time zone offset in minutes from -840 to 840.');
    bounded(spawn.channelCount, 'Channel count', 1, 1000);
    requireValue(spawn.channelGroups && typeof spawn.channelGroups === 'object' && !Array.isArray(spawn.channelGroups),
      'Define channel groups as a JSON object.');
    for (const channels of Object.values(spawn.channelGroups)) channelList(channels, spawn.channelCount);
    return config;
  }

  function date(value) {
    const time = Date.parse(value + 'T00:00:00Z');
    requireValue(/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(time) && iso(time) === value, 'Enter valid dates.');
    return time;
  }
  const iso = time => new Date(time).toISOString().slice(0, 10);
  const inList = (field, values) => values.length ? `${field} IN (${values.join(', ')})` : '';
  const where = filters => filters.filter(Boolean).length ? '\nWHERE ' + filters.filter(Boolean).join(' AND ') : '';
  const union = blocks => blocks.join('\nUNION ALL\n');
  const limit = value => bounded(value, 'Row limit', 1, 150000);

  function windowTime(value, fallback) {
    if (!value) return fallback;
    requireValue(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value), 'Enter a valid time.');
    return value.length === 5 ? value + ':00' : value;
  }

  function serverName(value) {
    const server = String(value ?? '').trim().toUpperCase();
    return serverPattern.test(server) ? server : '';
  }

  function context(input) {
    const from = date(input.from), to = date(input.to);
    requireValue(from <= to && (to - from) / day < 366, 'Choose a date range of 1–366 days.');
    const servers = unique(String(input.servers ?? '').split(/[\s,]+/).filter(Boolean).map(serverName));
    requireValue(servers.length && servers.every(Boolean), 'Select server names such as SERVER01.');
    const tables = [];
    for (let time = from; time <= to; time += day) {
      const date = iso(time);
      for (const server of servers) tables.push({ day: date, server, table: server + '_' + date.slice(2).replace(/-/g, '') });
    }
    return { tables, from: iso(from), to: iso(to), next: iso(to + day) };
  }

  function windowFilters(ctx, input) {
    const start = ctx.from + ' ' + windowTime(input.startTime, '00:00:00');
    const end = (input.endTime ? ctx.to : ctx.next) + ' ' + windowTime(input.endTime, '00:00:00');
    requireValue(start < end, 'The end time must be after the start time.');
    return [`\`datetime\` >= '${start}'`, `\`datetime\` < '${end}'`];
  }

  function logRows(tables, fields, filters) {
    return union(tables.map(t => `SELECT '${t.day}' AS LogDay, '${t.server}' AS Server, ${fields}\nFROM ${my(t.table)} AS s${where(filters)}`));
  }

  function counts(rows, groups, countField, label, rowLimit = '') {
    return `WITH logs AS (\n${rows}\n)\nSELECT ${groups.join(', ')}, ${countField} AS ${label}\nFROM logs\nGROUP BY ${groups.join(', ')}\nORDER BY ${label} DESC, ${groups.join(', ')}${rowLimit ? '\nLIMIT ' + rowLimit : ''};`;
  }

  function splitSheet(text, parser) {
    const first = text.trim().split(/\r?\n/)[0];
    return parser.parseDelimitedRows(text, first.includes('\t') ? '\t' : ',');
  }

  function parseItems(text, exact, parser) {
    const clean = String(text ?? '').replace(/^\uFEFF/, '').trim();
    requireValue(clean, 'Enter at least one item.');
    const first = clean.split(/\r?\n/)[0];
    let rows;
    if (first.startsWith('|')) {
      rows = clean.split(/\r?\n/).map(line => line.trim().replace(/^\||\|$/g, '').split('|'));
    } else if (first.includes('\t') || /^(?:Item\s*Index|\d+|0x[\da-f]+)\s*,/i.test(first)) {
      rows = splitSheet(clean, parser);
    } else {
      rows = clean.split(/\r?\n/).map(line => {
        const [, id = '', option = '', label = ''] = /^\s*(\S+)?(?:\s+(\S+))?(?:\s+(.*))?\s*$/.exec(line) ?? [];
        return [id, option, label];
      });
    }
    const result = new Map();
    for (const [index, raw] of rows.entries()) {
      const [id = '', value = '', label = ''] = raw.map(entry => entry.trim());
      if (!id || /^(?:item\s*index|item\s*id|:?-+:?)$/i.test(id)) continue;
      const item = number(id, `ItemIndex on line ${index + 1}`);
      const option = exact ? number(value, `ItemOption on line ${index + 1}`) : null;
      const key = option === null ? item : `${item}_${option}`;
      const display = (exact ? label : [value, label].filter(Boolean).join(' ')) || `Item ${key}`;
      result.set(key, { item, option, key, label: display });
    }
    requireValue(result.size, 'Enter at least one item.');
    return [...result.values()];
  }

  function itemReport(mode, input, ctx, config, parser) {
    const items = parseItems(input.items, input.match !== 'index', parser);
    const chosen = union(items.map(({ item, option, key, label }) =>
      `SELECT ${item} AS ItemIndex, ${option ?? 'NULL'} AS ItemOption, '${key}' AS ItemKey, ${mysqlText(label)} AS ItemName`));
    const filter = inList('LogCode', numbers(input.logCode || config.logCodes.items, 'LogCode'));
    const match = `i.ItemIndex = s.ItemIndex AND (i.ItemOption IS NULL OR i.ItemOption = s.${my(config.logFields.option)})`;
    const raw = mode === 'items' && input.layout === 'raw';
    const logs = union(ctx.tables.map(t => `SELECT '${t.day}' AS LogDay, '${t.server}' AS Server, i.ItemKey, i.ItemName, ${raw ? 's.*' : 's.UserNum'}\nFROM ${my(t.table)} s JOIN chosen i ON ${match}${where([filter])}`));
    const base = `WITH chosen AS (\n${chosen}\n), logs AS (\n${logs}\n)`;
    if (raw) return `${base}\nSELECT * FROM logs ORDER BY LogDay, Server, UserNum LIMIT ${limit(input.limit)};`;
    if (mode === 'users') {
      const groups = ['Server', 'UserNum', ...(input.layout === 'item' ? ['ItemKey', 'ItemName'] : [])].join(', ');
      const top = input.top ? '\nLIMIT ' + limit(input.top) : '';
      return `${base}\nSELECT ${groups}, COUNT(*) AS LogCount FROM logs\nGROUP BY ${groups} ORDER BY LogCount DESC, Server, UserNum${top};`;
    }
    const dates = union(ctx.tables.map(t => `SELECT '${t.day}' AS LogDay, '${t.server}' AS Server`));
    const source = `${base}, days AS (\n${dates}\n)\n`;
    const join = 'FROM days d CROSS JOIN chosen i\nLEFT JOIN logs l ON l.LogDay = d.LogDay AND l.Server = d.Server AND l.ItemKey = i.ItemKey';
    if (input.layout === 'daily') return source + 'SELECT d.LogDay, d.Server, i.ItemKey, i.ItemName, COUNT(l.ItemKey) AS LogCount\n' + join +
      '\nGROUP BY d.LogDay, d.Server, i.ItemKey, i.ItemName ORDER BY d.LogDay, d.Server, i.ItemKey;';
    if (input.layout === 'byItem') {
      const columns = unique(ctx.tables.map(t => t.day)).map(value => `COUNT(CASE WHEN d.LogDay = '${value}' THEN l.ItemKey END) AS \`${value}\``);
      return source + 'SELECT d.Server, i.ItemKey, i.ItemName,\n  ' + columns.join(',\n  ') + '\n' + join +
        '\nGROUP BY d.Server, i.ItemKey, i.ItemName ORDER BY d.Server, i.ItemKey;';
    }
    const columns = items.map(({ key }) => `COUNT(CASE WHEN i.ItemKey = '${key}' THEN l.ItemKey END) AS \`Item_${key}\``);
    return source + 'SELECT d.LogDay, d.Server,\n  ' + columns.join(',\n  ') + '\n' + join +
      '\nGROUP BY d.LogDay, d.Server ORDER BY d.LogDay, d.Server;';
  }

  function dungeonReport(input, ctx, config) {
    const ids = numbers(input.dungeons, 'Dungeon ID');
    requireValue(ids.length, 'Enter a dungeon ID.');
    const field = my(config.logFields.dungeon);
    const filter = inList('LogCode', numbers(input.logCode || config.logCodes.dungeons, 'LogCode'));
    const days = union(ctx.tables.map(t => `SELECT '${t.day}' AS LogDay, '${t.server}' AS Server`));
    const rows = logRows(ctx.tables, `${field} AS DungeonIdx, UserNum`, [filter, inList(field, ids)]);
    const base = `WITH days AS (\n${days}\n), logs AS (\n${rows}\n)`;
    const onDay = 'ON l.LogDay = d.LogDay AND l.Server = d.Server';
    if (input.layout === 'combined' || input.layout === 'pivot') {
      const columns = input.layout === 'pivot'
        ? ids.map(id => `COUNT(CASE WHEN l.DungeonIdx = ${id} THEN l.DungeonIdx END) AS \`Dungeon_${id}\``).join(',\n  ')
        : 'COUNT(l.DungeonIdx) AS TotalUsage';
      return `${base}\nSELECT d.LogDay, d.Server, ${columns}\nFROM days d LEFT JOIN logs l ${onDay}\nGROUP BY d.LogDay, d.Server ORDER BY d.LogDay, d.Server;`;
    }
    const dungeons = union(ids.map(id => `SELECT ${id} AS DungeonIdx`));
    const count = input.layout === 'unique' ? 'COUNT(DISTINCT l.UserNum) AS UniqueUsers' : 'COUNT(l.DungeonIdx) AS TotalUsage';
    return `${base}, dungeons AS (\n${dungeons}\n)\nSELECT d.LogDay, d.Server, i.DungeonIdx, ${count}\nFROM days d CROSS JOIN dungeons i\nLEFT JOIN logs l ${onDay} AND l.DungeonIdx = i.DungeonIdx\nGROUP BY d.LogDay, d.Server, i.DungeonIdx ORDER BY d.LogDay, d.Server, i.DungeonIdx;`;
  }

  function dropsReport(input, ctx, config) {
    const { monster, kind, option } = config.logFields;
    const filters = [`LogCode = ${number(config.logCodes.drops, 'LogCode')}`, inList(my(monster), numbers(input.monsters, 'Monster ID')),
      inList('ItemIndex', numbers(input.itemIds, 'ItemIndex')), inList('channel', numbers(input.channels, 'Channel'))];
    const rowLimit = limit(input.limit);
    if (input.layout === 'raw') return logRows(ctx.tables, 's.*', filters) + `\nORDER BY \`datetime\`, Server LIMIT ${rowLimit};`;
    const fields = `${my(monster)} AS MonsterIndex, ItemIndex, ${my(kind)} AS ItemKind, ${my(option)} AS ItemOption, channel AS Channel, UserNum, \`datetime\` AS DropTime`;
    const groups = [...(['daily', 'dailyChannel'].includes(input.layout) ? ['LogDay'] : []),
      'Server', 'MonsterIndex', 'ItemIndex', 'ItemKind', 'ItemOption', ...(['channel', 'dailyChannel'].includes(input.layout) ? ['Channel'] : [])];
    return `WITH logs AS (\n${logRows(ctx.tables, fields, filters)}\n)\nSELECT ${groups.join(', ')}, COUNT(*) AS DropLogCount,\n  COUNT(DISTINCT UserNum) AS UniqueUsers, MIN(DropTime) AS FirstDropTime, MAX(DropTime) AS LastDropTime\nFROM logs\nGROUP BY ${groups.join(', ')}\nORDER BY DropLogCount DESC, ${groups.join(', ')}\nLIMIT ${rowLimit};`;
  }

  function randomReport(input, ctx, config) {
    const { costPool, rewardPool, kind, option, currency, openCount, cost } = config.logFields;
    const rewards = ['reward', 'rewardUser', 'rewardPivot', 'rewardRaw'].includes(input.layout);
    const pool = my(rewards ? rewardPool : costPool);
    const code = number(config.logCodes[rewards ? 'randomReward' : 'randomCost'], 'LogCode');
    const pools = numbers(input.pools, 'PoolID');
    const filters = [`LogCode = ${code}`, inList(pool, pools), inList('UserNum', numbers(input.users, 'UserNum')), ...windowFilters(ctx, input)];
    const rowLimit = limit(input.limit);
    if (rewards) {
      const itemFilter = inList('ItemIndex', numbers(input.itemIds, 'ItemIndex'));
      if (input.layout === 'rewardRaw') return logRows(ctx.tables, 's.*', [...filters, itemFilter]) + `\nORDER BY \`datetime\`, Server LIMIT ${rowLimit};`;
      const fields = `UserNum, ${pool} AS PoolID, ItemIndex, ${my(kind)} AS ItemKind, ${my(option)} AS ItemOption`;
      const groups = ['Server', ...(input.layout === 'rewardUser' ? ['UserNum'] : []), 'PoolID', 'ItemIndex', 'ItemKind', 'ItemOption'];
      if (input.layout !== 'rewardPivot') return counts(logRows(ctx.tables, fields, [...filters, itemFilter]), groups, 'COUNT(*)', 'RewardLogCount', rowLimit);
      requireValue(pools.length, 'Enter at least one PoolID for a reward pivot.');
      const totals = pools.map(pool => `SUM(CASE WHEN PoolID = ${pool} THEN 1 ELSE 0 END) AS \`Pool_${pool}\``);
      const columns = pools.flatMap(pool => [
        `SUM(CASE WHEN l.PoolID = ${pool} THEN l.RewardLogCount ELSE 0 END) AS \`Pool_${pool}\``,
        `ROUND(100.0 * SUM(CASE WHEN l.PoolID = ${pool} THEN l.RewardLogCount ELSE 0 END) / NULLIF(MAX(t.\`Pool_${pool}\`), 0), 2) AS \`Pool_${pool}_Pct\``,
      ]);
      return `WITH rewards AS (\n${logRows(ctx.tables, fields, filters)}\n),\n` +
        `totals AS (SELECT Server, ${totals.join(', ')} FROM rewards GROUP BY Server),\n` +
        'item_counts AS (SELECT Server, PoolID, ItemIndex, ItemKind, ItemOption, COUNT(*) AS RewardLogCount FROM rewards' +
        where([itemFilter]) + ' GROUP BY Server, PoolID, ItemIndex, ItemKind, ItemOption)\n' +
        'SELECT l.Server, l.ItemIndex, l.ItemKind, l.ItemOption,\n  ' + columns.join(',\n  ') +
        '\nFROM item_counts l JOIN totals t ON t.Server = l.Server\n' +
        `GROUP BY l.Server, l.ItemIndex, l.ItemKind, l.ItemOption\nORDER BY l.Server, SUM(l.RewardLogCount) DESC LIMIT ${rowLimit};`;
    }
    const type = my(currency);
    if (input.layout !== 'currencyCheck') filters.push(inList(type, numbers(input.currency, 'Currency')));
    if (input.layout === 'costUser') requireValue(numbers(input.currency, 'Currency').length === 1, 'Choose one currency for a combined user cost report.');
    const fields = `UserNum, ${pool} AS PoolID, ${type} AS Currency, ${my(openCount)} AS OpenCount, ${my(cost)} AS Cost`;
    const costType = "CASE Currency WHEN 0 THEN 'Force Gem' WHEN 1 THEN 'Alz' ELSE 'Unknown' END";
    const groups = input.layout === 'daily' ? ['LogDay', 'Server', 'PoolID', 'Currency']
      : input.layout === 'currencyCheck' ? ['Server', 'Currency']
        : ['Server', 'UserNum', ...(input.layout === 'costPool' ? ['PoolID'] : []), 'Currency'];
    const totals = input.layout === 'currencyCheck' ? 'COUNT(*) AS LogCount, COUNT(Cost) AS NonNullCostLogs'
      : 'COUNT(DISTINCT UserNum) AS UniqueUsers, SUM(OpenCount) AS OpenCount';
    return `WITH logs AS (\n${logRows(ctx.tables, fields, filters)}\n)\nSELECT ${groups.join(', ')}, ${costType} AS CostType, ${totals}, SUM(Cost) AS TotalCost\nFROM logs\nGROUP BY ${groups.join(', ')}\nORDER BY Currency, TotalCost DESC, ${groups.filter(key => key !== 'Currency').join(', ')}\nLIMIT ${rowLimit};`;
  }

  function searchReport(input, ctx) {
    if (input.layout === 'tables') return "SELECT TABLE_NAME FROM information_schema.TABLES\nWHERE TABLE_SCHEMA = DATABASE()\n  AND TABLE_NAME IN (" +
      ctx.tables.map(table => `'${table.table}'`).join(', ') + ')\nORDER BY TABLE_NAME;';
    const columns = [['users', 'UserNum'], ['characters', 'CharIndex'], ['itemIds', 'ItemIndex'], ['serials', 'ItemSerial'], ['logCode', 'LogCode']];
    const filters = columns.map(([key, column]) => inList(my(column), numbers(input[key], column))).filter(Boolean);
    requireValue(filters.length, 'Enter at least one log filter.');
    return logRows(ctx.tables, 's.*', [...filters, ...windowFilters(ctx, input)]) + `\nORDER BY \`datetime\`, Server, UserNum LIMIT ${limit(input.limit)};`;
  }

  function resdbReport(input, config) {
    const server = serverName(input.server);
    requireValue(server, 'Select a server such as SERVER01.');
    const stamp = iso(date(input.snapshot)).slice(5).replace('-', '');
    const location = ms(config.resdb.prefix + server + '_' + stamp) + '.' + ms(config.resdb.schema) + '.';
    const users = inList('[UserNum]', numbers(input.users, 'UserNum'));
    if (input.layout === 'alz') {
      const top = input.top ? `TOP (${bounded(input.top, 'Top', 1, 100000)}) ` : '';
      const minimum = input.minAlz ? '[Alz] >= ' + number(input.minAlz, 'Minimum Alz') : '';
      return `SELECT ${top}[UserNum], [Alz]\nFROM ${location}${ms(config.resdb.alzTable)}` +
        where(['[UserNum] <> 0', users, minimum]) + '\nORDER BY [Alz] DESC, [UserNum];';
    }
    const ids = numbers(input.itemIds, 'ItemIndex');
    requireValue(ids.length, 'Enter at least one ItemIndex.');
    const rows = union(config.resdb.inventory.map(source => {
      const user = source.owner === 'character' ? '[CharacterIdx] / 16' : source.owner === 'account' ? '[UserNum]' : '0';
      const char = source.owner === 'character' ? '[CharacterIdx]' : '0';
      const label = source.label.replace(/'/g, "''");
      return `SELECT N'${label}' AS [Position], ${user} AS [UserNum], ${char} AS [CharIndex], [ItemIndex],\n  ([KINDIDX] & 253952) / 8192 AS [UpCore], [KINDIDX] AS [ItemKind], [Option] AS [ItemOption],\n  CASE WHEN [Period] > 31 THEN ([Period] & CAST(4160749568 AS bigint)) / 134217728 ELSE [Period] END AS [DurationIndex]\nFROM ${location}${ms(source.table)}${where([inList('[ItemIndex]', ids)])}`;
    }));
    const upgrade = input.upgrade === '' || input.upgrade == null ? '' : `[UpCore] = ${bounded(input.upgrade, 'UpCore', 0, 31)}`;
    return 'SELECT * FROM (\n' + rows + '\n) AS Inventory' + where([users, upgrade]) + '\nORDER BY [UserNum], [CharIndex], [Position];';
  }

  function combatReport(input, ctx, config) {
    const combat = config.combat;
    const styles = input.layout === 'styles';
    const procedure = [combat.database, combat.schema, styles ? combat.styles : combat.nationsProcedure].map(ms).join('.');
    const nations = styles ? [''] : numbers(input.nations, 'Nation').map(value => ', ' + bounded(value, 'Nation', 0, 2147483647));
    requireValue(nations.length, 'Enter at least one nation.');
    return ctx.tables.flatMap(t => nations.map(nation => `EXEC ${procedure} '${t.day}', ${Number(t.server.slice(6))}${nation};`)).join('\n');
  }

  function query(mode, input, config, parser) {
    if (mode === 'resdb') return resdbReport(input, config);
    const ctx = context(input);
    switch (mode) {
      case 'items': case 'users': return itemReport(mode, input, ctx, config, parser);
      case 'dungeons': return dungeonReport(input, ctx, config);
      case 'drops': return dropsReport(input, ctx, config);
      case 'random': return randomReport(input, ctx, config);
      case 'search': return searchReport(input, ctx);
      case 'combat': return combatReport(input, ctx, config);
      default: throw new Error('Choose a report.');
    }
  }

  function channelList(value, max) {
    return unique(String(value ?? '').trim().split(/[,\s]+/).filter(Boolean).flatMap(token => {
      const [first, last = first] = token.split('-');
      requireValue(/^\d+(?:-\d+)?$/.test(token), 'Enter channels or ranges such as 1, 4-8.');
      const low = bounded(first, 'Channel', 1, max), high = bounded(last, 'Channel', low, max);
      return Array.from({ length: high - low + 1 }, (_, index) => low + index);
    }));
  }

  function planSpawn(input, config) {
    const { offsetMinutes, channelCount } = config.spawn;
    const offset = offsetMinutes * 60000;
    function localTime(text) {
      const [dateText, timeText] = String(text).split('T');
      requireValue(Boolean(timeText), 'Enter an event date and time.');
      const [hours, minutes, seconds] = windowTime(timeText).split(':').map(Number);
      return date(dateText) + (hours * 3600 + minutes * 60 + seconds) * 1000 - offset;
    }
    const start = localTime(input.start), end = localTime(input.end);
    requireValue(end > start && end - start <= 3660 * day, 'Enter an event window of up to 3,660 days.');
    requireValue(input.monsters.length, 'Add at least one monster.');
    const rows = [], waveRows = [];
    input.monsters.forEach((monster, index) => {
      const label = monster.name.trim() || 'Monster ' + (index + 1);
      const count = Number(number(monster.amount, 'Monsters per spawn'));
      const channels = channelList(monster.channels, channelCount).length;
      requireValue(channels, 'Choose a channel for ' + label + '.');
      const maps = monster.perMap ? unique(monster.maps.split(/[,\n]+/).map(map => map.trim().toLowerCase()).filter(Boolean)).length : 1;
      requireValue(maps, 'Enter at least one map for ' + label + '.');
      const perRound = count * channels * maps;
      let cycles = 0;
      if (monster.mode === 'wave') {
        const times = unique(monster.waves.split(/[,\s]+/).filter(Boolean).map(time => {
          const valid = windowTime(time);
          const [h, m, s] = valid.split(':').map(Number);
          return (h * 3600 + m * 60 + s) * 1000;
        }));
        requireValue(times.length, 'Enter at least one wave time for ' + label + '.');
        for (let localDay = Math.floor((start + offset) / day) * day; localDay - offset < end; localDay += day) {
          const rounds = times.filter(time => localDay + time - offset >= start && localDay + time - offset < end).length;
          cycles += rounds;
          waveRows.push([label, iso(localDay), rounds, rounds * perRound]);
        }
      } else {
        const interval = bounded(monster.interval, 'Respawn seconds', 1, Number.MAX_SAFE_INTEGER);
        cycles = Math.max(0, Math.ceil((end - start) / (interval * 1000)) - (monster.initial ? 0 : 1));
      }
      requireValue(Number.isSafeInteger(cycles * perRound), 'Spawn total exceeds the exact integer range.');
      rows.push([label, monster.mode, channels, maps, cycles, cycles * perRound]);
    });
    return { rows, waveRows };
  }

  const api = { validateConfig, query, planSpawn, splitSheet, serverName };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.runKungEngine = api;
})();
