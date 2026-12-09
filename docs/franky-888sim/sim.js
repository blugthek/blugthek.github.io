(() => {
  'use strict';

  // rewards.json is the default data. Visitors can edit it on the page; their
  // edits are kept in localStorage and can be exported back to rewards.json.

  const $ = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat('en-US');
  const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const STORAGE_KEY = 'franky888.data';
  const HISTORY_LIMIT = 1000;
  const HISTORY_PAGE_SIZE = 100;
  const spinButtons = ['spin', 'spin-10', 'spin-100'];
  const rewardHeaders = ['Item', 'Rank', 'Awarded amount', 'Reward weight', 'THB', 'Crit'];
  const rewardDefaults = { amount: 1, chance: 1, thb: 0, crit: 1 };
  const packFields = [
    ['label', 'Pack'], ['spins', 'Spins'], ['walletPoints', 'Wallet Points'],
    ['arkGems', 'Bonus Ark Gems'], ['ankhCoins', 'Bonus Ankh Coins'],
  ];
  const shopFields = [['name', 'Item'], ['amount', 'Amount'], ['cost', 'Price (AC)'], ['limit', 'Limit']];
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isNumber = value => Number.isFinite(value) && value >= 0;

  let baseData = null;
  let data = null;
  let symbols = {};
  let symbolKeys = [];
  let ranks = {};
  let busy = false;
  let importing = false;
  let spins = 0;
  let totalValue = 0;
  let best = null;
  let counts = Object.create(null);
  let history = [];
  let historyPage = 0;
  let acBalance = 0;
  const purchases = new Map();

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function rankLabel(key) {
    return ranks[key]?.label ?? key;
  }

  function rankPill(key) {
    const pill = element('span', rankLabel(key));
    pill.className = 'rank-pill';
    if (ranks[key]?.color) pill.style.color = ranks[key].color;
    return pill;
  }

  function trimNumber(value) {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  }

  function positiveWeight(value) {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  const branchWeight = branch => positiveWeight(branch.chance);
  const itemWeight = item => positiveWeight(item.chance ?? 1);

  function pick(list, weightOf) {
    const total = list.reduce((sum, entry) => sum + weightOf(entry), 0);
    let roll = Math.random() * total;
    for (const entry of list) {
      roll -= weightOf(entry);
      if (roll < 0) return entry;
    }
    return list.findLast(entry => weightOf(entry) > 0);
  }

  function branchTotal(branch) {
    return branch.items.reduce((sum, item) => sum + itemWeight(item), 0);
  }

  function branchEv(branch) {
    const total = branchTotal(branch);
    if (!total) return 0;
    return branch.items.reduce((sum, item) => sum + (itemWeight(item) / total) * (item.thb ?? 0), 0);
  }

  function branchWeightTotal() {
    return data.branches.reduce((sum, branch) => sum + branchWeight(branch), 0);
  }

  function expectedValue(total = branchWeightTotal()) {
    if (!total) return 0;
    return data.branches.reduce((sum, branch) => sum + (branchWeight(branch) / total) * branchEv(branch), 0);
  }

  function reelsFor(branch) {
    const pattern = branch.pattern ?? 'reels';
    if (pattern === 'pair') {
      const same = symbolKeys[Math.floor(Math.random() * symbolKeys.length)];
      const alternatives = symbolKeys.filter(key => key !== same);
      const other = alternatives[Math.floor(Math.random() * alternatives.length)];
      const odd = Math.floor(Math.random() * 3);
      return [0, 1, 2].map(index => (index === odd ? other : same));
    }
    if (pattern === 'distinct') {
      const pool = [...symbolKeys];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, 3);
    }
    return branch.reels ?? [];
  }

  function eventFor(branch) {
    if (!branch.events?.length) return '';
    let roll = Math.random() * 100;
    for (const event of branch.events) {
      roll -= positiveWeight(event.chance ?? 1);
      if (roll < 0) return event.label;
    }
    return '';
  }

  function spinOnce() {
    const branch = pick(data.branches, branchWeight);
    const item = pick(branch.items, itemWeight);
    const result = {
      branch,
      item,
      reels: reelsFor(branch),
      event: eventFor(branch),
      value: item.thb ?? 0,
      crit: item.crit ?? 1,
    };
    spins++;
    if (branch.key === 'ankh') acBalance += Math.trunc(item.amount ?? 0);
    counts[branch.key] = (counts[branch.key] ?? 0) + 1;
    totalValue += result.value;
    if (!best || result.value > best.value) best = result;
    history.unshift({ item: { ...item }, rank: item.rank ?? branch.key, value: result.value });
    if (history.length > HISTORY_LIMIT) history.length = HISTORY_LIMIT;
    return result;
  }

  function renderReels(reels, spinning) {
    const holder = $('reels');
    holder.classList.toggle('spinning', Boolean(spinning));
    [...holder.children].forEach((node, index) => {
      const key = reels[index];
      const symbol = key ? symbols[key] : null;
      node.className = 'reel' + (symbol ? ' tone-symbol' : '');
      node.style.borderColor = symbol?.color ?? '';
      node.replaceChildren(
        element('span', symbol ? symbol.glyph : '?'),
        element('small', symbol ? symbol.name : '—'),
      );
      node.firstChild.className = 'glyph';
      node.firstChild.style.color = symbol?.color ?? '';
    });
  }

  function itemLabel(item) {
    return item.name
      + (item.amount > 1 ? ' ×' + item.amount : '')
      + ((item.crit ?? 1) > 1 ? ' (crit ×' + item.crit + ')' : '');
  }

  function renderOutcome(result) {
    $('outcome').hidden = false;
    const pill = rankPill(result.item.rank ?? result.branch.key);
    pill.id = 'outcome-rank';
    const old = $('outcome-rank');
    if (old) old.replaceWith(pill);
    $('outcome-item').textContent = result.item.name;
    const crit = $('outcome-crit');
    crit.hidden = !(result.crit > 1);
    if (result.crit > 1) crit.textContent = 'CRIT ×' + result.crit;
    $('outcome-meta').textContent = rankLabel(result.branch.key)
      + (result.item.amount > 1 ? ' ×' + result.item.amount : '')
      + (result.value ? ' · ' + money.format(result.value) + ' THB value' : '')
      + ' · ' + trimNumber((itemWeight(result.item) / branchTotal(result.branch)) * 100) + '% in this branch';
    const event = $('outcome-event');
    event.hidden = !result.event;
    event.textContent = result.event;
  }

  function renderStats() {
    $('stat-spins').textContent = number.format(spins);
    $('stat-value').textContent = money.format(totalValue);
    $('stat-ev').textContent = spins ? money.format(totalValue / spins) : '—';

    const rankKeys = new Set([...data.branches.map(branch => branch.key), ...Object.keys(counts)]);
    $('rank-counts').replaceChildren(...Array.from(rankKeys, key => {
      const count = counts[key] ?? 0;
      const row = element('li');
      const share = spins ? ((count / spins) * 100).toFixed(1) + '%' : '—';
      row.append(rankPill(key), element('span', number.format(count) + ' · ' + share));
      return row;
    }));
  }

  function renderHistory() {
    const list = $('history');
    $('history-pages').hidden = !history.length;
    if (!history.length) {
      list.replaceChildren(element('li', 'No spins yet.'));
      list.firstChild.className = 'hint';
      return;
    }

    const start = historyPage * HISTORY_PAGE_SIZE;
    const end = Math.min(start + HISTORY_PAGE_SIZE, history.length);
    const pages = Math.ceil(history.length / HISTORY_PAGE_SIZE);
    list.start = spins - start;
    $('history-newer').disabled = historyPage === 0;
    $('history-older').disabled = historyPage + 1 === pages;
    $('history-page-status').textContent = 'Page ' + (historyPage + 1) + ' of ' + pages
      + ' · Spins ' + number.format(spins - start) + '–' + number.format(spins - end + 1);
    list.replaceChildren(...history.slice(start, end).map(result => {
      const row = element('li');
      const value = element('span', result.value ? money.format(result.value) : '—');
      value.className = 'history-value';
      row.append(rankPill(result.rank), element('span', itemLabel(result.item)), value);
      return row;
    }));
  }

  function renderOdds() {
    const total = branchWeightTotal();
    $('odds-rows').replaceChildren(...data.branches.map(branch => {
      const row = element('tr');
      const outcome = element('td');
      outcome.append(rankPill(branch.key));
      const pattern = branch.pattern ?? 'reels';
      const symbolText = pattern === 'pair' ? '2 matching + 1 other'
        : pattern === 'distinct' ? '3 different'
          : (branch.reels ?? []).map(key => symbols[key]?.glyph ?? key).join(' · ');
      const crits = branch.items.filter(item => (item.crit ?? 1) > 1);
      row.append(
        outcome,
        element('td', symbolText),
        element('td', trimNumber(total ? (branchWeight(branch) / total) * 100 : 0) + '%'),
        element('td', number.format(branch.items.length) + (branch.items.length === 1 ? ' reward' : ' rewards')
          + (crits.length ? ' · ' + crits.length + ' crit' : '')),
        element('td', money.format(branchEv(branch)) + ' THB avg'),
        element('td', money.format(branch.items.reduce((max, item) => Math.max(max, item.thb ?? 0), 0)) + ' THB'),
      );
      return row;
    }));
    const issue = updateSpinControls();
    $('odds-caption').textContent = issue ? '' : 'Estimated reward value per spin is '
      + money.format(expectedValue(total)) + ' THB.';
  }

  function renderNotes() {
    const notes = data.notes ?? [];
    const box = $('data-notes');
    if (!notes.length) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren(...notes.map(note => element('li', note)));
  }

  function renderRules() {
    const { eventPeriod, spinNotes, eventNotes, paidPacks } = data.rules;
    $('event-period').textContent = eventPeriod;
    $('event-period').hidden = !eventPeriod;
    $('spin-rules').replaceChildren(...spinNotes.map(note => element('li', note)));
    $('event-rules').replaceChildren(...eventNotes.map(note => element('li', note)));
    $('paid-packs').hidden = !paidPacks.length;
    $('paid-pack-rows').replaceChildren(...paidPacks.map(pack => {
      const row = element('tr');
      for (const [key] of packFields) {
        row.append(element('td', key === 'label' ? pack[key] : number.format(pack[key])));
      }
      return row;
    }));
    const select = $('spin-pack-select');
    const selected = select.value;
    select.replaceChildren(...paidPacks.map((pack, index) => {
      const option = element('option', pack.label + ' · ' + number.format(pack.spins) + ' spins · +'
        + number.format(pack.ankhCoins) + ' AC');
      option.value = index;
      return option;
    }));
    if (selected !== '' && paidPacks[Number(selected)]) select.value = selected;
    $('pack-spin-form').hidden = !paidPacks.length;
    $('rules-edit-toggle').disabled = false;
  }

  function renderShop() {
    $('spin-ac-balance').textContent = $('shop-ac-balance').textContent = number.format(acBalance);
    $('shop-edit').hidden = false;
    if ($('shop-panel').hidden) return;
    const rows = data.shop.map(offer => {
      const bought = purchases.get(offer.id) ?? 0;
      const atLimit = offer.limit !== null && bought >= offer.limit;
      const buy = element('button', atLimit ? 'Limit reached' : 'Buy');
      buy.type = 'button';
      buy.setAttribute('aria-label', (atLimit ? 'Limit reached for ' : 'Buy ') + offer.name);
      buy.disabled = atLimit || acBalance < offer.cost;
      buy.addEventListener('click', () => {
        const count = purchases.get(offer.id) ?? 0;
        if (acBalance < offer.cost || (offer.limit !== null && count >= offer.limit)) return;
        acBalance -= offer.cost;
        purchases.set(offer.id, count + 1);
        $('shop-status').textContent = 'Bought ' + number.format(offer.amount) + ' × ' + offer.name
          + ' for ' + number.format(offer.cost) + ' AC.';
        renderShop();
      });
      const action = element('td');
      action.append(buy);
      const row = element('tr');
      row.append(element('td', offer.name), element('td', number.format(offer.amount)),
        element('td', number.format(offer.cost)), element('td', number.format(bought) + ' / '
          + (offer.limit === null ? 'Unlimited' : number.format(offer.limit))), action);
      return row;
    });
    $('shop-rows').replaceChildren(...rows);
    if (!rows.length) $('shop-status').textContent = 'No offers. Use Edit offers to add one.';
  }

  function shopEditorRow(offer) {
    const row = element('tr');
    row.dataset.offerId = offer.id;
    for (const [key, label] of shopFields) {
      const field = key === 'name' ? input('text', offer[key]) : input('number', offer[key] ?? '', 1);
      if (key !== 'name') field.min = key === 'cost' ? '0' : '1';
      field.required = key !== 'limit';
      field.setAttribute('aria-label', label);
      const cell = element('td');
      cell.append(field);
      row.append(cell);
    }
    const remove = element('button', 'Remove');
    remove.type = 'button';
    remove.addEventListener('click', () => row.remove());
    const cell = element('td');
    cell.append(remove);
    row.append(cell);
    return row;
  }

  function fillShopEditor() {
    $('shop-editor-rows').replaceChildren(...data.shop.map(shopEditorRow));
    $('shop-editor-status').textContent = '';
  }

  function saveShop(event) {
    event.preventDefault();
    if (importing) return;
    const shop = Array.from($('shop-editor-rows').rows, row => {
      const [name, amount, cost, limit] = Array.from(row.querySelectorAll('input'));
      return { id: row.dataset.offerId, name: name.value.trim(), amount: amount.valueAsNumber,
        cost: cost.valueAsNumber, limit: limit.value === '' ? null : limit.valueAsNumber };
    });
    const status = $('shop-editor-status');
    try {
      validateShop(shop);
      data.shop = shop;
      $('shop-status').textContent = '';
      renderShop();
      saveEdits('Shop offers saved in this browser.', status);
    } catch (error) {
      status.textContent = error.message;
    }
  }

  function packEditorRow(pack) {
    const row = element('tr');
    for (const [key, label] of packFields) {
      const field = key === 'label' ? input('text', pack[key]) : input('number', pack[key], 1);
      if (key !== 'label') field.min = key === 'spins' ? '1' : '0';
      field.required = true;
      field.setAttribute('aria-label', label);
      const cell = element('td');
      cell.append(field);
      row.append(cell);
    }
    const remove = element('button', 'Remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove pack');
    remove.addEventListener('click', () => row.remove());
    const cell = element('td');
    cell.append(remove);
    row.append(cell);
    return row;
  }

  function fillRulesEditor() {
    const { eventPeriod, spinNotes, eventNotes, paidPacks } = data.rules;
    $('rules-period').value = eventPeriod;
    $('rules-spin-input').value = spinNotes.join('\n');
    $('rules-event-input').value = eventNotes.join('\n');
    $('rules-pack-editor').replaceChildren(...paidPacks.map(packEditorRow));
    $('rules-status').textContent = '';
  }

  function saveRules(event) {
    event.preventDefault();
    if (importing) return;
    const lines = id => $(id).value.split('\n').map(line => line.trim()).filter(Boolean);
    const paidPacks = Array.from($('rules-pack-editor').rows, row =>
      Object.fromEntries(packFields.map(([key], index) => {
        const field = row.cells[index].firstElementChild;
        return [key, key === 'label' ? field.value.trim() : field.valueAsNumber];
      })));
    const rules = {
      eventPeriod: $('rules-period').value.trim(),
      spinNotes: lines('rules-spin-input'),
      eventNotes: lines('rules-event-input'),
      paidPacks,
    };
    const status = $('rules-status');
    try {
      validateRules(rules);
      data.rules = rules;
      renderRules();
      saveEdits('Rules saved in this browser.', status);
    } catch (error) {
      status.textContent = error.message;
    }
  }

  // ---------- editor ----------

  function saveEdits(message = 'Saved in this browser. Download the JSON to publish these edits.', status = $('data-status')) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      status.textContent = message;
    } catch (error) {
      status.textContent = 'Could not save in this browser (' + error.message + '). Use Download JSON.';
    }
  }

  function input(type, value, step) {
    const node = document.createElement('input');
    node.type = type;
    if (value !== undefined) node.value = value;
    if (step !== undefined) node.step = step;
    return node;
  }

  function editNumber(obj, key, step, defaultValue = 0) {
    const node = input('number', obj[key] ?? defaultValue, step ?? 1);
    node.min = '0';
    node.addEventListener('input', () => {
      const value = node.valueAsNumber;
      if (!Number.isFinite(value) || value < 0) return;
      obj[key] = value;
      saveEdits();
      renderOdds();
    });
    node.addEventListener('change', () => { node.value = obj[key] ?? defaultValue; });
    return node;
  }

  function editText(obj, key) {
    const node = input('text', obj[key] ?? '');
    node.addEventListener('input', () => {
      obj[key] = node.value;
      saveEdits();
      renderOdds();
      renderHistory();
    });
    return node;
  }

  function rankSelect(obj, defaultRank) {
    const select = document.createElement('select');
    for (const key of Object.keys(data.ranks)) {
      const option = element('option', data.ranks[key].label ?? key);
      option.value = key;
      select.append(option);
    }
    select.value = obj.rank ?? defaultRank;
    select.addEventListener('change', () => {
      obj.rank = select.value;
      saveEdits();
      renderOdds();
      renderHistory();
    });
    return select;
  }

  function rankEditor() {
    const block = element('div');
    block.className = 'edit-block';
    block.append(element('h3', 'Rarity labels & colours'));
    const wrap = element('div');
    wrap.className = 'table-wrap';
    const table = element('table');
    table.className = 'edit-table';
    const head = element('tr');
    head.append(element('th', 'Key'), element('th', 'Label'), element('th', 'Colour'), element('th', 'Pill'));
    const thead = element('thead');
    thead.append(head);
    const tbody = element('tbody');
    for (const [key, rank] of Object.entries(data.ranks)) {
      const row = element('tr');
      const labelCell = element('td');
      labelCell.append(editText(rank, 'label'));
      const pillCell = element('td');
      pillCell.append(rankPill(key));
      const color = input('color', rank.color ?? '#ffffff');
      color.addEventListener('input', () => {
        rank.color = color.value;
        pillCell.firstChild.style.color = color.value;
        saveEdits();
        renderOdds();
        renderStats();
        renderHistory();
      });
      const colorCell = element('td');
      colorCell.append(color);
      row.append(element('td', key), labelCell, colorCell, pillCell);
      tbody.append(row);
    }
    table.append(thead, tbody);
    wrap.append(table);
    block.append(wrap);
    return block;
  }

  function branchEditor(branch) {
    const block = element('div');
    block.className = 'edit-block';
    block.append(element('h3', (branch.code ? branch.code + ' ' : '') + branch.key
      + ' · ' + branch.items.length + ' rewards'));

    const chanceRow = element('p');
    chanceRow.className = 'edit-branch-row';
    const chanceInput = editNumber(branch, 'chance', 0.01);
    const chanceLabel = element('label', 'Outcome weight ');
    chanceLabel.append(chanceInput);
    chanceRow.append(chanceLabel);
    block.append(chanceRow);

    const wrap = element('div');
    wrap.className = 'table-wrap';
    const table = element('table');
    table.className = 'edit-table';
    const head = element('tr');
    for (const label of [...rewardHeaders, '']) head.append(element('th', label));
    const thead = element('thead');
    thead.append(head);
    const tbody = element('tbody');

    branch.items.forEach((item, itemIndex) => {
      const row = element('tr');
      const nameCell = element('td');
      nameCell.append(editText(item, 'name'));
      const rankCell = element('td');
      rankCell.append(rankSelect(item, branch.key));
      row.append(nameCell, rankCell);
      for (const [key, step] of [['amount', 1], ['chance', 0.001], ['thb', 0.01], ['crit', 1]]) {
        const cell = element('td');
        cell.append(editNumber(item, key, step, rewardDefaults[key]));
        row.append(cell);
      }
      const remove = element('button', 'Delete');
      remove.type = 'button';
      remove.className = 'edit-remove';
      remove.addEventListener('click', () => {
        branch.items.splice(itemIndex, 1);
        saveEdits();
        renderEditor();
        renderOdds();
      });
      const removeCell = element('td');
      removeCell.append(remove);
      row.append(removeCell);
      tbody.append(row);
    });

    table.append(thead, tbody);
    wrap.append(table);
    block.append(wrap);

    const add = element('button', 'Add reward');
    add.type = 'button';
    add.addEventListener('click', () => {
      branch.items.push({
        name: 'New reward',
        rank: branch.items[0]?.rank ?? Object.keys(data.ranks)[0],
        ...rewardDefaults,
      });
      saveEdits();
      renderEditor();
      renderOdds();
    });
    const actions = element('div');
    actions.className = 'edit-actions';
    const copy = element('button', 'Copy CSV');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copy ' + rankLabel(branch.key) + ' rewards as CSV');
    const status = element('span');
    status.className = 'hint';
    status.setAttribute('role', 'status');
    copy.addEventListener('click', () => copyRewardTable(branch, status));
    actions.append(add, copy, status);
    block.append(actions);
    return block;
  }

  function renderEditor() {
    const box = $('editor');
    if (!box || box.hidden) return;
    box.replaceChildren(rankEditor(), ...data.branches.map(branchEditor));
  }

  function setEditing(state) {
    $('editor').hidden = !state;
    $('edit-toggle').textContent = state ? 'Done editing' : 'Edit data';
    $('edit-toggle').setAttribute('aria-expanded', String(state));
    if (state) {
      renderEditor();
    }
  }

  function download() {
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'rewards.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    $('data-status').textContent = 'Downloaded rewards.json — put it next to index.html to publish these numbers.';
  }

  async function copyText(text, status, label, html) {
    document.querySelectorAll('.copy-fallback').forEach(node => node.remove());
    try {
      if (html && typeof ClipboardItem === 'function') {
        try {
          await navigator.clipboard.write([new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          })]);
          status.textContent = label + ' copied.';
          return;
        } catch {
          // Plain text is still available when the browser rejects HTML clipboard data.
        }
      }
      await navigator.clipboard.writeText(text);
      status.textContent = label + ' copied.';
    } catch {
      status.textContent = 'Press Ctrl+C or ⌘C to copy the selected ' + label + '.';
      const box = element('textarea');
      box.className = 'copy-fallback';
      box.setAttribute('aria-label', label);
      box.value = text;
      box.rows = 8;
      box.readOnly = true;
      status.after(box);
      box.focus();
      box.select();
    }
  }

  function copyRewardTable(branch, status) {
    const rows = [rewardHeaders, ...branch.items.map(item => [item.name, rankLabel(item.rank ?? branch.key),
      ...Object.keys(rewardDefaults).map(key => item[key] ?? rewardDefaults[key])].map(value => {
      const text = String(value);
      return /^[-=+@－＝＋＠]/.test(text.trimStart()) ? "'" + text : text;
    }))];
    const csv = rows.map(row => row.map(value => /[",\r\n]/.test(value)
      ? '"' + value.replace(/"/g, '""') + '"' : value).join(',')).join('\r\n');
    const table = element('table');
    for (const [index, values] of rows.entries()) {
      const row = table.insertRow();
      row.append(...values.map(value => element(index === 0 ? 'th' : 'td', value)));
    }
    return copyText(csv, status, 'CSV', table.outerHTML);
  }

  function validateRules(rules) {
    const isTextList = list => Array.isArray(list) && list.every(entry => typeof entry === 'string');
    if (!isObject(rules) || typeof rules.eventPeriod !== 'string' ||
        !isTextList(rules.spinNotes) || !isTextList(rules.eventNotes) || !Array.isArray(rules.paidPacks)) {
      throw new Error('Rules need event dates, both lists of notes, and a list of paid packs.');
    }
    for (const [index, pack] of rules.paidPacks.entries()) {
      if (!isObject(pack) || typeof pack.label !== 'string' || !pack.label.trim() ||
          packFields.slice(1).some(([key]) => !Number.isSafeInteger(pack[key]) || pack[key] < (key === 'spins' ? 1 : 0))) {
        throw new Error('Pack ' + (index + 1) + ' needs a name, a positive spin count, and nonnegative whole costs and bonuses.');
      }
    }
  }

  function validateShop(shop) {
    if (!Array.isArray(shop)) throw new Error('Shop offers must be a list.');
    const ids = new Set();
    for (const [index, offer] of shop.entries()) {
      if (!isObject(offer) || typeof offer.id !== 'string' || !offer.id.trim() || ids.has(offer.id) ||
          typeof offer.name !== 'string' || !offer.name.trim() || !Number.isSafeInteger(offer.amount) ||
          offer.amount < 1 || !Number.isSafeInteger(offer.cost) || offer.cost < 0 ||
          (offer.limit !== null && (!Number.isSafeInteger(offer.limit) || offer.limit < 1))) {
        throw new Error('Shop offer ' + (index + 1) + ' needs a unique ID, a name, whole amounts, and a positive or blank limit.');
      }
      ids.add(offer.id);
    }
  }

  function validateRewards(candidate) {
    if (!isObject(candidate) || !Array.isArray(candidate.branches) || !candidate.branches.length ||
        !isObject(candidate.ranks) || !isObject(candidate.symbols)) {
      throw new Error('Choose a Franky rewards.json with branches, ranks, and symbols.');
    }
    if (!Object.keys(candidate.ranks).length || Object.values(candidate.ranks).some(rank =>
      !isObject(rank) || typeof rank.label !== 'string')) {
      throw new Error('Each rank needs a label.');
    }
    const symbolCount = Object.keys(candidate.symbols).length;
    if (Object.values(candidate.symbols).some(symbol =>
      !isObject(symbol) || typeof symbol.name !== 'string' || typeof symbol.glyph !== 'string')) {
      throw new Error('Each reel symbol needs a name and a glyph.');
    }
    if (candidate.notes != null && (!Array.isArray(candidate.notes) ||
        candidate.notes.some(note => typeof note !== 'string'))) {
      throw new Error('Notes must be a list of text entries.');
    }
    if (candidate.rules !== undefined) validateRules(candidate.rules);
    if (candidate.shop !== undefined) validateShop(candidate.shop);

    const used = new Set();
    for (const [index, branch] of candidate.branches.entries()) {
      const where = 'Outcome ' + (index + 1);
      if (!isObject(branch) || typeof branch.key !== 'string' || !Object.hasOwn(candidate.ranks, branch.key) ||
          used.has(branch.key) || !isNumber(branch.chance) || !Array.isArray(branch.items)) {
        throw new Error(where + ' needs a unique rank key, a nonnegative weight, and a reward list.');
      }
      used.add(branch.key);
      const pattern = branch.pattern ?? 'reels';
      const hasReels = pattern === 'pair' ? symbolCount >= 2 : pattern === 'distinct' ? symbolCount >= 3
        : pattern === 'reels' && Array.isArray(branch.reels) && branch.reels.length === 3 &&
          branch.reels.every(key => typeof key === 'string' && Object.hasOwn(candidate.symbols, key));
      if (!hasReels) throw new Error(where + ' has an invalid reel pattern.');
      if (branch.events != null && (!Array.isArray(branch.events) || branch.events.some(event =>
        !isObject(event) || typeof event.label !== 'string' || !isNumber(event.chance ?? 1)))) {
        throw new Error(where + ' has an invalid special event.');
      }
      for (const [itemIndex, item] of branch.items.entries()) {
        if (!isObject(item) || typeof item.name !== 'string' ||
            (item.rank != null && (typeof item.rank !== 'string' || !Object.hasOwn(candidate.ranks, item.rank))) ||
            ['amount', 'chance', 'thb', 'crit'].some(key => item[key] != null && !isNumber(item[key]))) {
          throw new Error(where + ', reward ' + (itemIndex + 1) + ' has an invalid name, rank, or number.');
        }
      }
    }
  }

  async function uploadRewards(event) {
    const [file] = event.currentTarget.files;
    event.currentTarget.value = '';
    if (!file || busy || importing) return;
    importing = true;
    updateSpinControls();
    $('data-status').textContent = 'Reading rewards JSON…';
    try {
      const uploaded = JSON.parse(await file.text());
      validateRewards(uploaded);
      useData(uploaded);
      renderOdds();
      renderNotes();
      renderStats();
      renderHistory();
      renderEditor();
      saveEdits('Loaded and saved ' + file.name + ' in this browser.');
    } catch (error) {
      $('data-status').textContent = 'Could not load ' + file.name + '. ' +
        (error instanceof SyntaxError ? 'The file is not valid JSON.' : error.message);
    } finally {
      importing = false;
      updateSpinControls();
    }
  }

  function useData(next) {
    data = next;
    data.rules ??= structuredClone(baseData.rules);
    data.shop ??= structuredClone(baseData.shop);
    symbols = data.symbols ?? {};
    symbolKeys = Object.keys(symbols);
    ranks = data.ranks ?? {};
    renderRules();
    $('shop-status').textContent = '';
    renderShop();
    if (!$('rules-editor').hidden) fillRulesEditor();
    if ($('shop-edit').open) fillShopEditor();
  }

  function resetEdits() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (error) { /* ignore */ }
    useData(structuredClone(baseData));
    $('data-status').textContent = 'Back to the default sheet data.';
    renderOdds();
    renderNotes();
    resetSession();
    renderEditor();
  }

  // ---------- actions ----------

  function updateSpinControls() {
    let issue = '';
    const total = branchWeightTotal();
    if (!Number.isFinite(total) || !total) issue = 'Give at least one outcome a positive weight.';
    else {
      const invalid = data.branches.find(branch => {
        const rewardWeight = branchTotal(branch);
        return branchWeight(branch) > 0 && (!rewardWeight || !Number.isFinite(rewardWeight));
      });
      if (invalid) issue = 'Give ' + rankLabel(invalid.key) + ' at least one reward with a positive weight.';
    }
    for (const id of spinButtons) $(id).disabled = busy || importing || Boolean(issue);
    $('spin-pack').disabled = $('spin').disabled;
    $('reset').disabled = $('data-reset').disabled = $('data-upload').disabled = busy || importing;
    $('odds-warning').textContent = issue;
    $('odds-warning').hidden = !issue;
    return issue;
  }

  function spin(times, packBonus = 0) {
    if ($('spin').disabled) return;
    busy = true;
    updateSpinControls();
    let result;
    for (let i = 0; i < times; i++) result = spinOnce();
    acBalance += packBonus;
    const animate = times === 1;
    $('slot-status').textContent = times === 1 ? 'Spinning…' : 'Running ' + times + ' spins…';

    const run = () => {
      renderReels(result.reels, false);
      renderOutcome(result);
      renderStats();
      renderShop();
      historyPage = 0;
      renderHistory();
      $('slot-status').textContent = times === 1
        ? 'One spin played.'
        : times + ' spins played · ' + money.format(totalValue) + ' THB in total · best '
          + (best ? best.item.name : '—');
      if (packBonus) $('slot-status').textContent += ' · +' + number.format(packBonus) + ' bonus AC';
      busy = false;
      updateSpinControls();
    };

    if (animate) {
      renderReels(['?', '?', '?'], true);
      $('outcome').hidden = true;
      setTimeout(run, 450);
    } else {
      run();
    }
  }

  $('spin').addEventListener('click', () => spin(1));
  $('spin-10').addEventListener('click', () => spin(10));
  $('spin-100').addEventListener('click', () => spin(100));
  $('pack-spin-form').addEventListener('submit', event => {
    event.preventDefault();
    const pack = data.rules.paidPacks[$('spin-pack-select').value];
    if (pack) spin(pack.spins, pack.ankhCoins);
  });
  function resetSession() {
    spins = 0;
    totalValue = 0;
    best = null;
    counts = Object.create(null);
    history = [];
    historyPage = 0;
    acBalance = 0;
    purchases.clear();
    $('shop-status').textContent = '';
    $('outcome').hidden = true;
    $('slot-status').textContent = 'Session reset. Spin when you are ready.';
    renderReels(['?', '?', '?'], false);
    renderStats();
    renderHistory();
    renderShop();
  }
  $('reset').addEventListener('click', resetSession);
  $('history-newer').addEventListener('click', () => {
    historyPage--;
    renderHistory();
  });
  $('history-older').addEventListener('click', () => {
    historyPage++;
    renderHistory();
  });
  $('rules-edit-toggle').addEventListener('click', () => {
    const show = $('rules-editor').hidden;
    const toggle = $('rules-edit-toggle');
    $('rules-editor').hidden = !show;
    toggle.textContent = show ? 'Close editor' : 'Edit rules';
    toggle.setAttribute('aria-expanded', String(show));
    if (show) fillRulesEditor();
  });
  $('rules-add-pack').addEventListener('click', () => {
    const row = packEditorRow({ label: '', spins: 1, walletPoints: 0, arkGems: 0, ankhCoins: 0 });
    $('rules-pack-editor').append(row);
    row.querySelector('input').focus();
  });
  $('rules-editor').addEventListener('submit', saveRules);
  $('shop-edit').addEventListener('toggle', () => {
    if ($('shop-edit').open && data) fillShopEditor();
  });
  $('shop-add').addEventListener('click', () => {
    const row = shopEditorRow({ id: crypto.randomUUID(), name: '', amount: 1, cost: 1, limit: null });
    $('shop-editor-rows').append(row);
    row.querySelector('input').focus();
  });
  $('shop-form').addEventListener('submit', saveShop);
  $('edit-toggle').addEventListener('click', () => setEditing($('editor').hidden));
  $('data-upload').addEventListener('click', () => $('data-file').click());
  $('data-file').addEventListener('change', uploadRewards);
  $('data-download').addEventListener('click', download);
  $('data-copy').addEventListener('click', () => copyText(JSON.stringify(data, null, 2), $('data-status'), 'JSON'));
  $('data-reset').addEventListener('click', resetEdits);

  const tabs = Array.from(document.querySelectorAll('.franky-tabs [role="tab"]'));
  function showTab(active) {
    for (const tab of tabs) {
      const selected = tab === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      $(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    if (data && active.id === 'shop-tab') renderShop();
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => showTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs.find(item => item !== tab);
      showTab(next);
      next.focus();
    });
  }

  async function start() {
    try {
      const response = await fetch('./rewards.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      baseData = await response.json();
      if (!baseData.branches?.length) throw new Error('no branches in rewards.json');
      validateRules(baseData.rules);
      validateShop(baseData.shop);

      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (error) { saved = null; }
      if (saved?.rules !== undefined) {
        try { validateRules(saved.rules); } catch { delete saved.rules; }
      }
      if (saved?.shop !== undefined) {
        try { validateShop(saved.shop); } catch { delete saved.shop; }
      }
      useData(saved?.branches?.length ? saved : structuredClone(baseData));

      renderOdds();
      renderNotes();
      renderStats();
      renderHistory();
      renderReels(['?', '?', '?'], false);
      for (const id of ['edit-toggle', 'data-download', 'data-copy']) $(id).disabled = false;
      $('data-status').textContent = saved?.branches?.length
        ? 'Loaded your saved edits from this browser. Reset to defaults restores the sheet.'
        : 'Showing the default data from rewards.json.';
      $('slot-status').textContent = 'Choose how many practice spins to run.';
    } catch (error) {
      $('slot-status').textContent = 'Could not load rewards.json (' + error.message + '). Serve the site over HTTP and reload.';
    }
  }

  start();
})();
