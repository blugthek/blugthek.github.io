(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const engine = globalThis.runKungEngine;
  const page = document.body.dataset.runkung;
  const key = 'runkung-tools.v1';
  const auditLimit = 100;
  let fallback = {};
  let defaults;
  let config;
  let readError = false;

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function store() {
    let data;
    try { data = JSON.parse(localStorage.getItem(key) || '{}'); } catch { data = fallback; }
    const saved = data && typeof data === 'object' ? data : {};
    return { settings: saved.settings ?? null, drafts: saved.drafts ?? {}, audit: Array.isArray(saved.audit) ? saved.audit : [] };
  }

  function updateStore(update) {
    const data = store();
    update(data);
    data.audit = data.audit.slice(0, auditLimit);
    fallback = data;
    for (;;) {
      try {
        localStorage.setItem(key, JSON.stringify(data));
        return true;
      } catch (error) {
        if (error.name !== 'QuotaExceededError' || data.audit.length <= 1) return false;
        data.audit.pop();
      }
    }
  }

  function record(action, tool, summary, extra) {
    return updateStore(data => {
      data.audit.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), action, tool, summary, ...extra });
    });
  }

  function status(id, message, error = false) {
    const node = $(id);
    node.textContent = message;
    node.classList.toggle('rk-error', error);
  }

  async function copy(output, statusId, tool, label) {
    if (!output.value) return;
    try {
      await navigator.clipboard.writeText(output.value);
      const saved = record('Copied output', tool, label);
      status(statusId, saved ? 'Copied.' : 'Copied. Browser storage is unavailable.');
    } catch {
      output.focus();
      output.select();
      status(statusId, 'Output selected. Use your keyboard to copy.');
    }
  }

  const select = (id, title, choices, only) => ({ id, title, choices, only });
  const field = (id, title, type = 'text', placeholder = '', only) => ({ id, title, type, placeholder, only });
  const choice = (value, label) => [value, label];
  const timeFields = [field('startTime', 'Start time on first day', 'time'), field('endTime', 'End time on last day (exclusive)', 'time')];
  const itemFields = [select('match', 'Item matching', [choice('exact', 'ItemIndex and option value'), choice('index', 'ItemIndex only')]),
    field('items', 'Items (ItemIndex, option value, name)', 'textarea', '33558019\t2056\tExample reward'), field('logCode', 'LogCode')];
  const reports = {
    items: { title: 'Item summary', hint: 'MySQL. Paste TSV, CSV, or Markdown. Counts are matching log rows.', fields: [
      ...itemFields, select('layout', 'Result layout', [choice('byDay', 'Day as rows'), choice('byItem', 'Item as rows'),
        choice('daily', 'Daily detail'), choice('raw', 'Raw item logs')]), field('limit', 'Row limit', 'number', '', ['raw'])] },
    users: { title: 'User summary', hint: 'MySQL. Count matching item logs by server and UserNum.', fields: [
      ...itemFields, select('layout', 'Grouping', [choice('user', 'User totals'), choice('item', 'User and item')]),
      select('top', 'Ranking limit', [choice('', 'All users'), choice('10', 'Top 10'), choice('50', 'Top 50'), choice('100', 'Top 100')])] },
    dungeons: { title: 'Dungeon activity', hint: 'MySQL. Counts dungeon log rows or distinct users per dungeon and day.', fields: [
      field('dungeons', 'Dungeon IDs', 'text', '4369, 4370'), field('logCode', 'LogCode'), select('layout', 'Result layout', [
        choice('combined', 'Daily totals'), choice('detail', 'Day and dungeon'), choice('pivot', 'Dungeon columns'), choice('unique', 'Distinct users')])] },
    drops: { title: 'Event drops', hint: 'MySQL. DropLogCount counts drop log rows. Add names from pasted results below.', fields: [
      field('monsters', 'Monster IDs'), field('itemIds', 'ItemIndex values'), field('channels', 'Channels'),
      select('layout', 'Result layout', [choice('total', 'Total by monster and item'), choice('daily', 'Daily totals'),
        choice('channel', 'Channel totals'), choice('dailyChannel', 'Day and channel'), choice('raw', 'Raw drop logs')]), field('limit', 'Row limit', 'number')] },
    random: { title: 'Random Box', hint: 'MySQL. Cost and reward reports use their own PoolID fields. Currency values 0 and 1 are Force Gem and Alz.', fields: [
      select('layout', 'Report', [choice('costPool', 'Cost by user and pool'), choice('daily', 'Daily costs'), choice('costType', 'Cost by user and currency'),
        choice('costUser', 'Cost by user in one currency'), choice('currencyCheck', 'Check currency data'), choice('reward', 'Rewards by pool'),
        choice('rewardUser', 'Rewards by user'), choice('rewardPivot', 'Reward counts and percentages by pool'), choice('rewardRaw', 'Raw reward logs')]),
      field('pools', 'Pool IDs', 'text', '5, 6, 7'), field('users', 'UserNum values'),
      field('currency', 'Currency (optional)', 'text', '0 or 1', ['costPool', 'daily', 'costType', 'costUser']),
      field('itemIds', 'ItemIndex values', 'text', '', ['reward', 'rewardUser', 'rewardPivot', 'rewardRaw']),
      ...timeFields, field('limit', 'Row limit', 'number')] },
    search: { title: 'GameLog search', hint: 'MySQL. Combine filters or check the daily table names in your current database.', fields: [
      select('layout', 'Action', [choice('search', 'Search logs'), choice('tables', 'Check daily tables')]),
      ...[field('users', 'UserNum values'), field('characters', 'CharIndex values'), field('itemIds', 'ItemIndex values'),
        field('serials', 'ItemSerial values'), field('logCode', 'Log codes'), ...timeFields, field('limit', 'Row limit', 'number')]
        .map(definition => ({ ...definition, only: ['search'] }))] },
    resdb: { title: 'RESDB lookups', hint: 'SQL Server. Select a snapshot date to look up inventory or Alz balances.', fields: [
      select('layout', 'Report', [choice('items', 'Inventory and owners'), choice('alz', 'Alz balances')]),
      field('snapshot', 'Snapshot date', 'date'), field('users', 'UserNum values'), field('itemIds', 'ItemIndex values', 'text', '', ['items']),
      field('upgrade', 'UpCore', 'number', '', ['items']), field('top', 'Ranking limit', 'number', '', ['alz']),
      field('minAlz', 'Minimum Alz', 'text', '', ['alz'])] },
    combat: { title: 'Combat / Nation War', hint: 'SQL Server. Generate the configured reporting procedure calls for each date and server.', fields: [
      select('layout', 'Report', [choice('styles', 'Battle Style'), choice('nation', 'Combat by nation')]),
      field('nations', 'Nation IDs', 'text', '', ['nation'])] },
  };

  function control(definition, value) {
    const { id, title, type, choices, placeholder, only } = definition;
    const label = element('label', title);
    const node = element(choices ? 'select' : type === 'textarea' ? 'textarea' : 'input');
    node.name = id;
    if (choices) {
      for (const [key, name] of choices) {
        const option = element('option', name);
        option.value = key;
        node.append(option);
      }
    } else if (type === 'textarea') {
      node.rows = 5;
      node.spellcheck = false;
      label.className = 'rk-wide';
    } else {
      node.type = type;
      if (type === 'time') node.step = '1';
      if (type === 'checkbox') node.checked = Boolean(value);
    }
    if (type !== 'checkbox' && value != null) node.value = value;
    if (placeholder) node.placeholder = placeholder;
    if (only) label.dataset.only = only.join(' ');
    if (type === 'checkbox') label.prepend(node);
    else label.append(node);
    return label;
  }

  function restoreEntry(tool) {
    const id = new URLSearchParams(location.search).get('restore');
    return store().audit.find(entry => entry.id === id && entry.tool === tool && entry.input && typeof entry.output === 'string');
  }

  function setupQuery() {
    const form = $('rk-form'), fields = $('rk-fields'), picker = $('rk-mode'), output = $('rk-result');
    const choices = $('rk-server-choices'), serverNameInput = $('rk-server-name');
    const customServer = $('rk-custom-server'), serverError = $('rk-server-error');
    const parser = globalThis.cabalBulkRewards;
    const restored = restoreEntry('query');
    let current;
    let generated;

    function switchFields() {
      const layout = fields.querySelector('[name="layout"]')?.value;
      for (const label of fields.querySelectorAll('[data-only]')) {
        label.hidden = !label.dataset.only.split(' ').includes(layout);
        label.firstElementChild.disabled = label.hidden;
      }
    }

    function addServerChoice(server, selected) {
      const label = element('label', server);
      const input = element('input');
      const single = current === 'resdb';
      input.type = single ? 'radio' : 'checkbox';
      input.name = single ? 'server' : 'servers';
      input.value = server;
      input.checked = selected;
      label.prepend(input);
      choices.append(label);
      return input;
    }

    function drawServers(values) {
      const single = current === 'resdb';
      const saved = single ? values.server : values.servers;
      const selections = Array.isArray(saved) ? saved : String(saved || config.servers[0]).split(/[\s,]+/);
      const selected = selections.map(engine.serverName).filter(Boolean);
      if (single && !selected.length) selected.push(config.servers[0]);
      const servers = new Set([...config.servers, ...(store().drafts.customServers ?? []), ...selected]);
      $('rk-server-label').textContent = single ? 'Server' : 'Servers';
      choices.replaceChildren();
      for (const server of servers) addServerChoice(server, selected.includes(server));
      customServer.open = false;
      serverError.hidden = true;
      serverNameInput.value = '';
    }

    function draw(mode, replay) {
      const report = reports[mode];
      current = mode;
      picker.value = mode;
      $('rk-description').textContent = report.hint;
      const shared = mode === 'resdb' ? [] : [field('from', 'First day', 'date'), field('to', 'Last day', 'date')];
      const placeholders = { logCode: config.logCodes[mode === 'users' ? 'items' : mode], nations: config.combat.nations.join(', ') };
      const values = { startTime: '00:00:00', limit: mode === 'items' || mode === 'search' ? 5000 : 50000,
        ...(replay?.input ?? store().drafts[mode]) };
      fields.replaceChildren(...[...shared, ...report.fields].map(definition => control({ ...definition,
        placeholder: placeholders[definition.id] ? 'Default: ' + placeholders[definition.id] : definition.placeholder,
      }, values[definition.id])));
      drawServers(values);
      switchFields();
      output.value = replay?.output ?? '';
      generated = replay;
      $('rk-copy').disabled = !output.value;
      status('rk-status', replay ? 'Restored from local audit.' : '');
    }

    function formValues() {
      const data = new FormData(form);
      const input = Object.fromEntries(data);
      if (current !== 'resdb') input.servers = data.getAll('servers');
      return input;
    }

    function saveDraft(server) {
      const input = formValues();
      if (!updateStore(data => {
        data.drafts[current] = input;
        if (server && !config.servers.includes(server)) {
          data.drafts.customServers = [...new Set([...(data.drafts.customServers ?? []), server])];
        }
      })) status('rk-status', 'Browser storage is unavailable.', true);
    }

    function invalidateOutput() {
      generated = null;
      output.value = '';
      $('rk-copy').disabled = true;
      status('rk-status', '');
    }

    function selectCustomServer() {
      const server = engine.serverName(serverNameInput.value);
      if (!server) {
        status('rk-server-error', 'Enter a server name such as SERVER05.', true);
        serverError.hidden = false;
        serverNameInput.focus();
        return;
      }
      const input = Array.from(choices.querySelectorAll('input')).find(option => option.value === server)
        ?? addServerChoice(server, true);
      input.checked = true;
      customServer.open = false;
      serverError.hidden = true;
      serverNameInput.value = '';
      input.focus();
      invalidateOutput();
      saveDraft(server);
    }

    for (const [name, report] of Object.entries(reports)) {
      const option = element('option', report.title);
      option.value = name;
      picker.append(option);
    }
    const selected = restored?.mode ?? location.hash.slice(1);
    draw(Object.hasOwn(reports, selected) ? selected : 'items', restored);
    picker.addEventListener('change', () => {
      saveDraft();
      draw(picker.value);
      history.replaceState(null, '', location.pathname + '#' + current);
    });
    fields.addEventListener('change', event => {
      if (event.target.name === 'layout') switchFields();
      saveDraft();
    });
    fields.addEventListener('input', invalidateOutput);
    choices.addEventListener('change', () => {
      invalidateOutput();
      saveDraft();
    });
    $('rk-server-add').addEventListener('click', selectCustomServer);
    serverNameInput.addEventListener('input', () => { serverError.hidden = true; });
    serverNameInput.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      selectCustomServer();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const input = formValues();
      if (!input.nations) input.nations = config.combat.nations.join(', ');
      if (!input.logCode && ['items', 'users', 'dungeons'].includes(current)) {
        input.logCode = String(config.logCodes[current === 'users' ? 'items' : current]);
      }
      try {
        if (current !== 'resdb' && !input.servers.length) throw new Error('Select at least one server.');
        output.value = engine.query(current, input, config, parser);
        generated = { mode: current, input, output: output.value };
        $('rk-copy').disabled = false;
        const message = output.value.length > 30000 ? 'Generated SQL is over 30,000 characters. Check your client’s input limit.' : 'SQL ready to copy.';
        const saved = record('Generated SQL', 'query', reports[current].title, generated);
        status('rk-status', saved ? message : message + ' Browser storage is unavailable.');
      } catch (error) {
        generated = null;
        output.value = '';
        $('rk-copy').disabled = true;
        status('rk-status', error.message, true);
      }
    });
    $('rk-copy').addEventListener('click', () => copy(output, 'rk-status', 'query', reports[generated?.mode ?? current].title));
    setupNames(parser);
    $('rk-run').disabled = false;
  }

  function setupNames(parser) {
    const output = $('rk-name-output');
    $('rk-name-form').addEventListener('submit', async event => {
      event.preventDefault();
      const input = $('rk-name-input').value.trim();
      try {
        const [header, ...rows] = engine.splitSheet(input, parser).filter(row => row.some(value => value.trim()));
        const normalized = value => value.trim().toLowerCase().replace(/[\s_]/g, '');
        const index = header?.findIndex(value => normalized(value) === 'itemindex') ?? -1;
        if (index < 0) throw new Error('Include an ItemIndex column in the first row.');
        const oldName = header.findIndex(value => normalized(value) === 'itemname');
        const nameIndex = oldName < 0 ? header.length : oldName;
        if (oldName < 0) header.push('ItemName');
        await loadScript('../item-checker/catalog.js');
        const catalog = new Map(globalThis.cabalItemCatalog.items);
        let matched = 0;
        for (const row of rows) {
          const id = String(row[index] ?? '').trim().replace(/^'/, '');
          const label = /^(?:\d+|0x[\da-f]+)$/i.test(id) ? catalog.get(String(BigInt(id)))?.[0] : '';
          while (row.length < header.length) row.push('');
          if (!row[nameIndex] && label) { row[nameIndex] = label; matched++; }
        }
        output.value = parser.buildExcelRows([header, ...rows]);
        $('rk-name-copy').disabled = false;
        const summary = `Added names to ${matched} of ${rows.length} rows.`;
        status('rk-name-status', summary);
        record('Added item names', 'query', summary);
      } catch (error) {
        output.value = '';
        $('rk-name-copy').disabled = true;
        status('rk-name-status', error.message, true);
      }
    });
    $('rk-name-copy').addEventListener('click', () => copy(output, 'rk-name-status', 'query', 'Named query results'));
  }

  const spawnDefaults = { mode: 'interval', name: '', amount: '1', channels: '1', maps: '', initial: true, interval: '300', waves: '' };

  function setupSpawn() {
    const form = $('rk-form'), holder = $('rk-monsters'), output = $('rk-result');
    const restored = restoreEntry('spawn');
    const draft = restored?.input ?? store().drafts.spawn ?? {};
    const offset = config.spawn.offsetMinutes;
    const absolute = Math.abs(offset);
    status('rk-timezone', `Times use UTC${offset < 0 ? '−' : '+'}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}.`);

    function numberRows() {
      [...holder.children].forEach((box, index) => { box.querySelector('legend').textContent = 'Monster ' + (index + 1); });
    }

    function values() {
      const monsters = [...holder.children].map(box => Object.fromEntries([...box.querySelectorAll('[name]')].map(input =>
        [input.name, input.type === 'checkbox' ? input.checked : input.value])));
      return { start: form.elements.start.value, end: form.elements.end.value, monsters };
    }

    function changed() {
      output.value = '';
      $('rk-copy').disabled = true;
      if (!updateStore(data => { data.drafts.spawn = values(); })) status('rk-status', 'Browser storage is unavailable.', true);
      else status('rk-status', '');
    }

    function addMonster(monster) {
      const box = element('fieldset');
      box.className = 'rk-monster';
      box.append(element('legend'));
      const grid = element('div');
      grid.className = 'field-grid';
      const { channelGroups, channelCount } = config.spawn;
      const definitions = [field('name', 'Monster name'), field('amount', 'Monsters per spawn', 'number'),
        field('channels', 'Channels', 'text', `1-${channelCount}`), select('channelPreset', 'Set channels', [choice('', 'Choose a group'),
          choice(`1-${channelCount}`, 'All channels'), ...Object.entries(channelGroups).map(([name, value]) => choice(value, name))]),
        field('perMap', 'Count per map', 'checkbox'), field('maps', 'Maps (comma separated)'),
        select('mode', 'Spawn mode', [choice('interval', 'Respawn interval'), choice('wave', 'Daily waves')]),
        field('interval', 'Respawn interval (seconds)', 'number', '', ['interval']),
        field('initial', 'Spawn at event start', 'checkbox', '', ['interval']),
        field('waves', 'Daily wave times (HH:MM)', 'text', '01:30, 18:00', ['wave'])];
      grid.append(...definitions.map(definition => control(definition, monster[definition.id])));
      function showFields() {
        const mode = grid.querySelector('[name="mode"]').value;
        for (const label of grid.querySelectorAll('[data-only]')) label.hidden = label.dataset.only !== mode;
        grid.querySelector('[name="maps"]').parentElement.hidden = !grid.querySelector('[name="perMap"]').checked;
      }
      const preset = grid.querySelector('[name="channelPreset"]');
      preset.removeAttribute('name');
      preset.addEventListener('change', () => {
        if (preset.value) grid.querySelector('[name="channels"]').value = preset.value;
        preset.value = '';
      });
      grid.addEventListener('change', showFields);
      const remove = element('button', 'Remove monster');
      remove.type = 'button';
      remove.addEventListener('click', () => { box.remove(); numberRows(); changed(); });
      box.append(grid, remove);
      holder.append(box);
      showFields();
      numberRows();
    }

    form.elements.start.value = draft.start ?? '';
    form.elements.end.value = draft.end ?? '';
    for (const monster of draft.monsters ?? [spawnDefaults]) addMonster({ ...spawnDefaults, ...monster });
    if (restored) {
      output.value = restored.output;
      $('rk-copy').disabled = false;
      status('rk-status', 'Restored from local audit.');
    }
    $('rk-add-monster').addEventListener('click', () => { addMonster(spawnDefaults); changed(); });
    form.addEventListener('change', changed);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const input = values();
      try {
        const { rows, waveRows } = engine.planSpawn(input, config);
        const tsv = rows => rows.map(row => row.map(String).map(value => /^[=+@-]/.test(value) ? "'" + value : value)
          .map(value => /["\t\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value).join('\t')).join('\r\n');
        output.value = tsv([['Monster', 'Mode', 'Channels', 'Maps', 'Rounds', 'Total spawns'], ...rows]);
        if (waveRows.length) output.value += '\r\n\r\n' + tsv([['Monster', 'Date', 'Wave rounds', 'Total spawns'], ...waveRows]);
        $('rk-copy').disabled = false;
        const summary = rows.length + ' monster plans calculated.';
        const saved = record('Calculated spawns', 'spawn', summary, { input, output: output.value });
        status('rk-status', saved ? summary : summary + ' Browser storage is unavailable.');
      } catch (error) {
        output.value = '';
        $('rk-copy').disabled = true;
        status('rk-status', error.message, true);
      }
    });
    $('rk-copy').addEventListener('click', () => copy(output, 'rk-status', 'spawn', 'Spawn summary'));
    $('rk-run').disabled = $('rk-add-monster').disabled = false;
  }

  function setupAudit() {
    const box = $('rk-config'), dialog = $('rk-clear-dialog');
    const stamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Bangkok' });
    const dump = value => JSON.stringify(value, null, 2);
    function render() {
      const { settings, drafts, audit } = store();
      $('rk-clear').disabled = !settings && !Object.keys(drafts).length && !audit.length;
      const holder = $('rk-audit');
      if (!audit.length) { holder.replaceChildren(element('p', 'No local audit entries.')); return; }
      const table = element('table');
      table.className = 'rk-audit-table';
      const header = table.createTHead().insertRow();
      for (const label of ['Time (Bangkok)', 'Action', 'Details', 'Open']) {
        const th = element('th', label);
        th.scope = 'col';
        header.append(th);
      }
      const rows = table.createTBody();
      for (const entry of audit) {
        const date = new Date(entry.at);
        const row = rows.insertRow();
        row.append(element('td', Number.isFinite(date.getTime()) ? stamp.format(date) : '—'), element('td', entry.action), element('td', entry.summary));
        const cell = row.insertCell();
        if (entry.input && ['query', 'spawn'].includes(entry.tool)) {
          const link = element('a', 'Restore');
          link.href = './' + entry.tool + '.html?restore=' + encodeURIComponent(entry.id);
          cell.append(link);
        }
      }
      holder.replaceChildren(table);
    }

    box.value = dump(config);
    $('rk-config-save').disabled = $('rk-config-reset').disabled = false;
    $('rk-config-reset').addEventListener('click', () => { box.value = dump(defaults); status('rk-config-status', 'Defaults loaded into the editor.'); });
    $('rk-config-form').addEventListener('submit', event => {
      event.preventDefault();
      try {
        const candidate = engine.validateConfig(JSON.parse(box.value));
        const saved = updateStore(data => {
          data.settings = candidate;
          data.audit.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), action: 'Saved settings', tool: 'audit', summary: 'Updated RunKung Tools configuration' });
        });
        if (!saved) throw new Error('Could not save settings in this browser.');
        config = candidate;
        status('rk-config-status', 'Settings saved. Reload an open tool to use them.');
        render();
      } catch (error) { status('rk-config-status', error.message, true); }
    });
    $('rk-clear').addEventListener('click', () => { dialog.returnValue = 'cancel'; dialog.showModal(); });
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'clear') return;
      try {
        localStorage.removeItem(key);
        fallback = {};
        config = defaults;
        box.value = dump(defaults);
        status('rk-audit-status', 'RunKung Tools data cleared.');
        status('rk-config-status', '');
        render();
      } catch {
        status('rk-audit-status', 'Could not clear browser storage.', true);
      }
    });
    window.addEventListener('storage', event => { if (event.key === key || event.key === null) render(); });
    render();
    if (readError) status('rk-config-status', 'Using defaults because saved settings could not be loaded.', true);
  }

  async function start() {
    try {
      const response = await fetch('./tools.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Tool configuration could not be loaded.');
      defaults = engine.validateConfig(await response.json());
      config = defaults;
      const local = store().settings;
      if (local) {
        try { config = engine.validateConfig(local); } catch { readError = true; }
      }
      if (page === 'query') setupQuery();
      else if (page === 'spawn') setupSpawn();
      else setupAudit();
    } catch (error) {
      status(page === 'audit' ? 'rk-audit-status' : 'rk-status', error.message, true);
    }
  }

  start();
})();
