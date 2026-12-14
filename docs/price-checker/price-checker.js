(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat('en-US');
  const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rateFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

  function formatThb(value) {
    return value > 0 && value < 1 ? value.toFixed(4) : money.format(value);
  }

  function csvNumber(value) {
    return value > 0 && value < 1 ? value.toFixed(4) : value.toFixed(2);
  }
  const RATE_KEY = 'cabalPriceChecker.rate';
  const OVERLAY_KEY = 'cabalPriceChecker.entries';

  const search = $('price-search');
  const rateInput = $('gem-rate');
  const idInput = $('add-item-id');
  const nameInput = $('add-item-name');

  let workbookRate = 0.0061;
  let fileRate = workbookRate;
  let rate = fileRate;
  let packs = [];
  let baseItems = {};
  let catalogue = new Map();
  let pricesById = new Map();
  let rows = [];
  let overlay = [];
  let evRaw = [];
  let evRows = [];
  let evTotal = 0;
  let evPriced = 0;
  let evUnpriced = 0;
  let evBasis = 'low';

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function normalized(text) {
    return text.normalize('NFKC').toLowerCase();
  }

  function normalizeId(value) {
    const text = String(value ?? '').trim();
    if (/^0x[0-9a-f]+$/i.test(text)) return BigInt(text).toString();
    if (/^[0-9]+$/.test(text)) return BigInt(text).toString();
    return text;
  }

  function readStored(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? null;
    } catch {
      return null;
    }
  }

  function store(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage can be blocked; the page still works for this visit */
    }
  }

  function setStatus(id, message, isError) {
    const target = $(id);
    target.textContent = message;
    target.classList.toggle('has-error', Boolean(isError));
  }

  function thbValue(entry) {
    return entry.type === 'gems' ? entry.value * rate : entry.value;
  }

  function parseUnsigned(text) {
    const value = String(text ?? '').trim().replace(/^'/, '');
    if (/^\d{1,3}(?:,\d{3})+$/.test(value)) return BigInt(value.replace(/,/g, ''));
    if (/^(?:\d+|0x[0-9a-f]+)$/i.test(value)) return BigInt(value);
    return null;
  }

  function itemName(index) {
    const names = index === null ? undefined : catalogue.get(String(index));
    return names && names.length ? names.join(' · ') : '';
  }

  function renderEv() {
    evRows = evRaw.map(item => {
      if (item.index === null || item.amount === null) {
        return { ...item, unit: null, value: null, status: 'Needs an ItemIndex and Amount' };
      }
      const entries = pricesById.get(String(item.index)) ?? [];
      const amount = String(item.amount);
      const applicable = entries.filter(entry => entry.awardAmount == null || entry.awardAmount === amount);
      const exact = item.option === null ? [] : applicable.filter(entry => entry.itemOption === item.option);
      const matches = exact.length ? exact : applicable.filter(entry => entry.itemOption == null);
      const tier = matches.filter(entry => entry.awardAmount === amount);
      const prices = (tier.length ? tier : matches).map(thbValue);
      if (!prices.length) {
        const status = entries.length
          ? item.option === null ? 'Enter ItemOption for this item'
            : entries.some(entry => entry.itemOption === item.option)
              ? 'No price for Amount ' + amount : 'No price for ItemOption ' + item.option
          : 'No price in prices.json';
        return { ...item, unit: null, value: null, status };
      }
      const unit = evBasis === 'high' ? Math.max(...prices) : Math.min(...prices);
      return {
        ...item,
        unit,
        value: unit * Number(item.amount),
        status: evBasis === 'high' ? 'Priced · highest' : 'Priced · lowest',
      };
    });
    const priced = evRows.filter(row => row.value !== null);
    evTotal = priced.reduce((sum, row) => sum + row.value, 0);
    evPriced = priced.length;
    evUnpriced = evRows.length - priced.length;

    $('ev-result').hidden = false;
    $('ev-total').textContent = formatThb(evTotal) + ' THB';
    $('ev-row-count').textContent = number.format(evRows.length);
    $('ev-priced').textContent = number.format(evPriced);
    $('ev-unpriced').textContent = number.format(evUnpriced);

    $('ev-rows-body').replaceChildren(...evRows.map((row, position) => {
      const tr = element('tr');
      const idCell = element('td', row.index === null ? '—' : String(row.index));
      idCell.className = 'item-id';
      tr.append(
        element('td', position + 1),
        element('td', row.name || 'Unknown item'),
        idCell,
        element('td', row.option ?? '—'),
        element('td', row.amount === null ? '—' : number.format(Number(row.amount))),
        element('td', row.unit === null ? '—' : formatThb(row.unit)),
        element('td', row.value === null ? '—' : formatThb(row.value)),
        element('td', row.status),
      );
      return tr;
    }));
  }

  function csvCell(value) {
    const raw = String(value ?? '');
    const text = /^[-=+@－＝＋＠]/.test(raw.trimStart()) ? "'" + raw : raw;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function evCsv() {
    const lines = [['Row', 'ItemIndex', 'ItemOption', 'Item Name', 'Amount', 'Unit Price (THB)', 'EV (THB)', 'Status'].join(',')];
    evRows.forEach((row, position) => {
      lines.push([
        position + 1,
        row.index === null ? '' : String(row.index),
        row.option ?? '',
        row.name,
        row.amount === null ? '' : String(row.amount),
        row.unit === null ? '' : csvNumber(row.unit),
        row.value === null ? '' : csvNumber(row.value),
        row.status,
      ].map(csvCell).join(','));
    });
    lines.push([
      'Total', '', '', '', evRows.length + ' rows', '', csvNumber(evTotal),
      evPriced + ' priced · ' + evUnpriced + ' unpriced',
    ].map(csvCell).join(','));
    return lines.join('\r\n');
  }

  function normalizeEntry(raw, local) {
    if (!raw || typeof raw !== 'object') return [];
    const entries = [];
    const note = typeof raw.note === 'string' ? raw.note : '';
    const option = parseUnsigned(raw.itemOption);
    if (raw.itemOption != null && option === null) return [];
    const amount = parseUnsigned(raw.awardAmount);
    if (raw.awardAmount != null && (amount === null || amount === 0n)) return [];
    const itemOption = option === null ? null : String(option);
    const awardAmount = amount === null ? null : String(amount);
    for (const [key, type] of [['thb', 'thb'], ['gems', 'gems']]) {
      if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
      const value = Number(raw[key]);
      if (Number.isFinite(value) && value >= 0) entries.push({ type, value, note, local, itemOption, awardAmount });
    }
    return entries;
  }

  function readOverlay() {
    const saved = readStored(OVERLAY_KEY);
    if (!Array.isArray(saved)) return [];
    return saved.filter(entry => entry
      && typeof entry.id === 'string'
      && (entry.type === 'thb' || entry.type === 'gems')
      && Number.isFinite(Number(entry.value)));
  }

  function rebuild() {
    pricesById = new Map();
    for (const [id, raw] of Object.entries(baseItems)) {
      const entries = (Array.isArray(raw) ? raw : [raw]).flatMap(item => normalizeEntry(item, false));
      if (entries.length) pricesById.set(normalizeId(id), entries);
    }
    for (const entry of overlay) {
      const entries = pricesById.get(entry.id) ?? [];
      entries.push({ type: entry.type, value: Number(entry.value), note: entry.note || '', local: true, key: entry.key });
      pricesById.set(entry.id, entries);
    }
    rows = [...pricesById].map(([id, entries]) => ({ id, names: catalogue.get(id) ?? [], entries }));
    rows.sort((a, b) => (a.names[0] ?? '~' + a.id).localeCompare(b.names[0] ?? '~' + b.id));
  }

  function priceCell(text, note) {
    const cell = element('td', text);
    cell.className = 'price-num';
    if (note) cell.title = note;
    return cell;
  }

  function estimateCell(value, format) {
    const cell = priceCell(format(value) + ' (est.)');
    cell.classList.add('price-estimate');
    return cell;
  }

  function renderRow(row) {
    const grouped = Map.groupBy(row.entries, entry => entry.itemOption ?? null);
    return [...grouped.values()].flat().map((entry, position) => {
      const tr = element('tr');
      const group = grouped.get(entry.itemOption ?? null);
      const firstOfOption = entry === group[0];

      if (position === 0) {
        const nameCell = element('td', row.names.length ? row.names.join(' · ') : 'Unknown item ID');
        if (!row.names.length) nameCell.className = 'price-unknown';
        nameCell.rowSpan = row.entries.length;
        const idCell = element('td', row.id);
        idCell.className = 'item-id';
        idCell.rowSpan = row.entries.length;
        tr.append(nameCell, idCell);
      }
      if (firstOfOption) {
        const optionCell = element('td', entry.itemOption ?? '—');
        optionCell.className = 'item-id';
        optionCell.rowSpan = group.length;
        tr.append(optionCell);
      }

      const inGems = entry.type === 'gems';
      const gems = inGems ? entry.value : entry.value / workbookRate;
      const thb = value => formatThb(value) + ' THB';
      const estimatedThb = gemRate => estimateCell(gems * gemRate, thb);
      const amountCell = inGems ? priceCell(number.format(gems), entry.note)
        : estimateCell(gems, value => number.format(Math.round(value)));
      const referenceCell = inGems ? estimatedThb(workbookRate) : priceCell(thb(entry.value), entry.note);
      tr.append(amountCell, referenceCell, estimatedThb(rate));

      if (entry.local) {
        const remove = element('button', 'Remove');
        remove.type = 'button';
        remove.className = 'price-remove';
        remove.setAttribute('aria-label', 'Remove this local price from item ' + row.id);
        remove.addEventListener('click', () => {
          overlay = overlay.filter(candidate => candidate.key !== entry.key);
          store(OVERLAY_KEY, overlay);
          rebuild();
          render();
          setStatus('add-status', 'Removed the local price from ' + (row.names[0] ?? row.id) + '.', false);
        });
        (inGems ? amountCell : referenceCell).append(remove);
      }
      return tr;
    });
  }

  function render() {
    const query = normalized(search.value.trim());
    const matches = rows.filter(row => !query
      || row.id.includes(query)
      || row.names.some(name => normalized(name).includes(query))
      || row.entries.some(entry => normalized(entry.note).includes(query)));

    $('item-count').textContent = number.format(rows.length);
    $('point-count').textContent = number.format(rows.reduce((total, row) => total + row.entries.length, 0));
    $('gem-rate-metric').textContent = rateFormat.format(rate);
    $('price-table-wrap').hidden = !matches.length;

    if (!rows.length) {
      $('price-status').textContent = 'No prices loaded. Add a price below or edit prices.json.';
    } else if (!matches.length) {
      $('price-status').textContent = 'No priced item matches this search.';
    } else {
      $('price-status').textContent = number.format(matches.length)
        + (matches.length === 1 ? ' priced item' : ' priced items');
    }

    $('price-rows').replaceChildren(...matches.flatMap(renderRow));
    if (evRaw.length) renderEv();
  }

  function applyRate(value) {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) {
      setStatus('rate-status', 'Enter a rate above 0.', true);
      return;
    }
    rate = next;
    store(RATE_KEY, next);
    rateInput.value = next.toFixed(4);
    setStatus('rate-status', 'Saved on this device: ' + rateFormat.format(next) + ' THB per gem.', false);
    render();
  }

  function exportData() {
    const items = {};
    for (const [id, entries] of pricesById) {
      items[id] = entries.map(({ type, value, note, itemOption, awardAmount }) => {
        const out = { [type === 'gems' ? 'gems' : 'thb']: value };
        if (itemOption != null) out.itemOption = itemOption;
        if (awardAmount != null) out.awardAmount = awardAmount;
        if (note) out.note = note;
        return out;
      });
    }
    return {
      updated: new Date().toISOString().slice(0, 10),
      currency: 'THB',
      forceGem: { median: workbookRate, rate, ...(packs.length ? { packs } : {}) },
      items,
    };
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify(exportData(), null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'prices.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('add-status', 'Downloaded prices.json. Replace docs/price-checker/prices.json with it to keep the prices.', false);
  }

  async function copyJson() {
    const text = JSON.stringify(exportData(), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('add-status', 'Copied prices.json contents.', false);
    } catch {
      setStatus('add-status', 'Clipboard is unavailable in this browser. Use Download instead.', true);
    }
  }

  search.addEventListener('input', render);
  $('clear-price-search').addEventListener('click', () => {
    search.value = '';
    render();
    search.focus();
  });

  $('rate-form').addEventListener('submit', (event) => {
    event.preventDefault();
    applyRate(rateInput.value);
  });

  $('reset-rate').addEventListener('click', () => {
    try {
      localStorage.removeItem(RATE_KEY);
    } catch {
      /* ignore blocked storage */
    }
    rate = fileRate;
    rateInput.value = fileRate.toFixed(4);
    setStatus('rate-status', 'Back to the file rate: ' + rateFormat.format(fileRate) + ' THB per gem.', false);
    render();
  });

  idInput.addEventListener('input', () => {
    const id = normalizeId(idInput.value);
    const names = catalogue.get(id);
    nameInput.value = names ? names.join(' · ') : (id ? 'Unknown item ID' : '');
  });

  $('add-price-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = normalizeId(idInput.value);
    const names = catalogue.get(id);
    if (!id) return setStatus('add-status', 'Enter a base item ID.', true);
    if (!names) return setStatus('add-status', 'Base ID ' + id + ' is not in the item index.', true);
    const type = $('add-type').value === 'gems' ? 'gems' : 'thb';
    const value = Number($('add-value').value);
    if (!Number.isFinite(value) || value <= 0) return setStatus('add-status', 'Enter an amount above 0.', true);

    overlay.push({ key: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), id, type, value, note: $('add-note').value.trim() });
    store(OVERLAY_KEY, overlay);
    rebuild();
    render();
    $('add-value').value = '';
    $('add-note').value = '';
    setStatus('add-status', 'Added ' + (type === 'gems' ? number.format(value) + ' gems' : money.format(value) + ' THB')
      + ' to ' + names[0] + '.', false);
  });

  $('export-json').addEventListener('click', downloadJson);
  $('copy-json').addEventListener('click', copyJson);
  $('clear-local').addEventListener('click', () => {
    if (!overlay.length) {
      setStatus('add-status', 'There are no local prices to clear.', false);
      return;
    }
    overlay = [];
    store(OVERLAY_KEY, overlay);
    rebuild();
    render();
    setStatus('add-status', 'Cleared the prices added in this browser.', false);
  });

  $('ev-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('ev-form').querySelector('button[type=submit]');
    $('ev-error').hidden = true;
    $('ev-csv-fallback').hidden = true;
    $('ev-copy-status').textContent = '';
    button.disabled = true;
    try {
      await Promise.all([
        loadScript('../item-checker/bulk-rewards.js'),
        loadScript('../item-checker/itemkind.js'),
      ]);
      const bulk = globalThis.cabalBulkRewards;
      const kind = globalThis.cabalItemKind;
      if (!bulk || !kind) throw new Error('The reward table parser did not load.');
      const periods = new Map(bulk.rewardPeriods(kind));
      const parsed = bulk.parseRewardRows($('ev-paste').value)
        .map(row => bulk.fillRewardRow(row, kind, catalogue, periods));
      evRaw = parsed.map(row => {
        const pastedIndex = parseUnsigned(row[1]);
        const itemKind = parseUnsigned(row[0]);
        const decoded = itemKind === null ? null : kind.decodeItemKind(itemKind).ItemIndex;
        const index = !catalogue.has(String(pastedIndex)) && catalogue.has(String(decoded)) ? decoded : pastedIndex;
        const option = parseUnsigned(row[2]);
        return { index, option: option === null ? null : String(option),
          name: row[6].trim() || itemName(index), amount: parseUnsigned(row[7]) };
      });
      renderEv();
    } catch (error) {
      evRaw = [];
      evRows = [];
      $('ev-result').hidden = true;
      $('ev-error').textContent = error.message;
      $('ev-error').hidden = false;
    } finally {
      button.disabled = false;
    }
  });

  $('ev-clear').addEventListener('click', () => {
    $('ev-paste').value = '';
    $('ev-result').hidden = true;
    $('ev-error').hidden = true;
    $('ev-csv-fallback').hidden = true;
    $('ev-copy-status').textContent = '';
    evRaw = [];
    evRows = [];
    $('ev-paste').focus();
  });

  $('ev-basis').addEventListener('change', () => {
    evBasis = $('ev-basis').value === 'high' ? 'high' : 'low';
    if (evRaw.length) renderEv();
  });

  $('ev-copy').addEventListener('click', async () => {
    const csv = evCsv();
    try {
      await navigator.clipboard.writeText(csv);
      setStatus('ev-copy-status', 'Copied ' + evRows.length + ' rows as CSV.', false);
    } catch {
      const fallback = $('ev-csv-fallback');
      fallback.value = csv;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      setStatus('ev-copy-status', 'Selected the CSV. Copy it with your keyboard.', false);
    }
  });

  async function start() {
    try {
      const response = await fetch('./prices.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();

      const storedWorkbookRate = Number(data?.forceGem?.median);
      if (Number.isFinite(storedWorkbookRate) && storedWorkbookRate > 0) workbookRate = storedWorkbookRate;
      const storedDefaultRate = Number(data?.forceGem?.rate);
      fileRate = Number.isFinite(storedDefaultRate) && storedDefaultRate > 0 ? storedDefaultRate : workbookRate;
      const savedRate = Number(readStored(RATE_KEY));
      rate = Number.isFinite(savedRate) && savedRate > 0 ? savedRate : fileRate;
      baseItems = data?.items && typeof data.items === 'object' ? data.items : {};

      $('median-rate').value = workbookRate.toFixed(4);
      rateInput.value = rate.toFixed(4);

      packs = Array.isArray(data?.forceGem?.packs) ? data.forceGem.packs.filter(pack =>
        Number(pack.thb) > 0 && Number(pack.gems) > 0) : [];
      const packRates = packs.map(pack => Number(pack.thb) / Number(pack.gems));
      $('direct-rate').value = packRates.length ? rateFormat.format(Math.min(...packRates)) : '—';

      await loadScript('../item-checker/catalog.js');
      const catalog = globalThis.cabalItemCatalog;
      if (!catalog) throw new Error('the item index did not load');
      catalogue = new Map(catalog.items.map(([id, names]) => [id, names]));

      overlay = readOverlay();
      rebuild();
      search.disabled = false;
      $('clear-price-search').disabled = false;
      render();
    } catch (error) {
      $('price-status').textContent = 'Could not load the price table (' + error.message + '). Serve the site from a web server and reload.';
    }
  }

  start();
})();
