(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const form = $('bulk-import');
  const paste = $('bulk-paste');
  const grid = $('bulk-grid');
  const table = $('bulk-rows');
  const summary = $('bulk-summary');
  const loadButton = form.querySelector('button[type=submit]');
  const appendButton = $('append-reward-paste');
  const recheck = $('bulk-recheck');
  const exportButton = $('bulk-export');
  const exportOutput = $('bulk-output');
  const exportText = $('bulk-tsv');
  const excelStatus = $('bulk-excel-status');
  const excelText = $('bulk-excel-fallback');
  const errorOutput = $('bulk-import-error');
  const builder = $('reward-builder-form');
  const builderResult = $('builder-result');
  const builderButton = $('add-reward');
  const builderOption = $('reward-option');
  const beadAvailability = $('reward-bead-availability');
  beadAvailability.append(...Array.from($('reward-duration').options, option => option.cloneNode(true)));
  let tools;
  let rows = [];
  let checked = [];

  function create(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function loadTools() {
    if (!tools) {
      await Promise.all([
        loadScript('./bulk-rewards.js'),
        loadScript('./itemkind.js'),
        loadScript('./catalog.js'),
      ]);
      tools = {
        bulk: globalThis.cabalBulkRewards,
        kind: globalThis.cabalItemKind,
        catalogue: new Map(globalThis.cabalItemCatalog.items),
      };
      tools.periods = new Map(tools.bulk.rewardPeriods(tools.kind));
    }
    return tools;
  }

  function setImportError(message) {
    errorOutput.textContent = message;
    errorOutput.hidden = !message;
  }

  function readRows() {
    return rows.map(rowValues);
  }

  function rowValues({ inputs, nameSuffix }) {
    const values = inputs.map(input => input.value);
    values[6] += nameSuffix;
    return values;
  }

  function updateEpic(row) {
    const text = tools.bulk.rewardEpicPreview(rowValues(row), tools.optionCodec, tools.kind, tools.catalogue);
    row.epic.textContent = text;
    row.epic.hidden = !text;
  }

  function replaceRows(values) {
    showRows(values, tools.bulk.columns);
    checkRows();
    if (rows.length && !tools.optionCodec) {
      loadScript('./itemoptions.js').then(() => {
        tools.optionCodec = globalThis.cabalItemOption;
        rows.forEach(updateEpic);
      }).catch(() => {
        // Pasted and recorded stats remain available without the option decoder.
      });
    }
  }

  function showRows(values, columns) {
    excelStatus.textContent = '';
    excelText.hidden = true;
    const header = create('tr');
    for (const title of ['#', ...columns, 'Result']) {
      const cell = create('th', title);
      cell.scope = 'col';
      header.append(cell);
    }
    $('bulk-head').replaceChildren(header);
    rows = values.map((entries, index) => {
      const tr = create('tr');
      const parsedName = tools.bulk.splitRewardName(entries[6]);
      const epic = create('small');
      epic.className = 'reward-epic';
      epic.hidden = true;
      const rowNumber = create('td', index + 1);
      rowNumber.className = 'bulk-row-number';
      tr.append(rowNumber);
      const inputs = columns.map((column, columnIndex) => {
        const cell = create('td');
        const isName = columnIndex === 6;
        const input = create(isName ? 'textarea' : 'input');
        if (isName) {
          input.rows = 1;
          input.value = parsedName.name;
          input.title = input.value;
        } else {
          input.type = 'text';
          input.value = entries[columnIndex];
        }
        input.setAttribute('aria-label', 'Row ' + (index + 1) + ' ' + column);
        input.autocomplete = 'off';
        input.spellcheck = false;
        if ([0, 1, 2, 3, 7].includes(columnIndex)) input.className = 'bulk-code';
        cell.append(input);
        if (isName) cell.append(epic);
        tr.append(cell);
        return input;
      });
      const actionCell = create('td');
      const status = create('div');
      status.className = 'bulk-status';
      const remove = create('button', 'Remove');
      remove.type = 'button';
      remove.className = 'bulk-remove';
      remove.setAttribute('aria-label', 'Remove reward row ' + (index + 1));
      remove.addEventListener('click', () => {
        const current = readRows();
        current.splice(index, 1);
        replaceRows(current);
        const next = table.querySelectorAll('.bulk-remove')[Math.min(index, current.length - 1)];
        (next ?? loadButton).focus();
      });
      actionCell.append(status, remove);
      tr.append(actionCell);
      const row = { tr, inputs, status, epic, nameSuffix: parsedName.suffix };
      updateEpic(row);
      return row;
    });
    const fragment = document.createDocumentFragment();
    for (const { tr } of rows) fragment.append(tr);
    table.replaceChildren(fragment);
    grid.hidden = !rows.length;
    appendButton.hidden = !rows.length;
    $('view-rewards').hidden = !rows.length;
  }

  function setStatus(cell, level, label, messages = []) {
    cell.dataset.level = level;
    cell.replaceChildren(create('strong', label));
    if (messages.length) {
      const list = create('ul');
      for (const message of messages) list.append(create('li', message));
      cell.append(list);
    }
  }

  function checkRows() {
    const totals = { pass: 0, review: 0, error: 0 };
    checked = rows.map(row => {
      const value = tools.bulk.checkRewardRow(rowValues(row), tools.kind, tools.catalogue);
      const level = value.errors.length ? 'error' : value.notes.length ? 'review' : 'pass';
      const label = { error: 'Fix', review: 'Review', pass: 'Pass' }[level];
      totals[level]++;
      setStatus(row.status, level, label, [...value.errors, ...value.notes]);
      updateEpic(row);
      return value;
    });
    summary.textContent = rows.length + ' rows · ' + totals.pass + ' passed · ' + totals.review +
      ' to review · ' + totals.error + ' to fix';
    recheck.disabled = true;
    exportButton.disabled = !checked.length || totals.error > 0;
    exportOutput.hidden = true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = paste.value;
    setImportError('');
    loadButton.disabled = true;
    appendButton.disabled = true;
    try {
      const { bulk, kind, catalogue, periods } = await loadTools();
      const imported = bulk.parseRewardRows(text).map(row => bulk.fillRewardRow(row, kind, catalogue, periods));
      replaceRows(event.submitter === appendButton ? [...readRows(), ...imported] : imported);
    } catch (error) {
      setImportError(error.message);
    } finally {
      loadButton.disabled = false;
      appendButton.disabled = false;
    }
  });

  table.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if ((!text.includes('\t') && !/^\s*\|[^\r\n]+\|/m.test(text)) || loadButton.disabled) return;
    event.preventDefault();
    paste.value = text;
    form.requestSubmit();
  });

  table.addEventListener('input', (event) => {
    if (event.target.hasAttribute("title")) event.target.title = event.target.value;
    const row = rows[event.target.closest('tr')?.sectionRowIndex];
    if (row) {
      setStatus(row.status, 'stale', 'Edited');
      updateEpic(row);
    }
    summary.textContent = 'Table edited. Check the rows again before exporting.';
    recheck.disabled = false;
    exportButton.disabled = true;
    exportOutput.hidden = true;
    excelStatus.textContent = '';
    excelText.hidden = true;
  });

  recheck.addEventListener('click', checkRows);

  function builderStatus(message, error = false) {
    builderResult.textContent = message;
    builderResult.classList.toggle('has-error', error);
    builderResult.hidden = !message;
  }

  function focusBuilder(field) {
    $('reward-builder').scrollIntoView();
    field.focus({ preventScroll: true });
  }

  document.addEventListener('reward-item-selected', ({ detail }) => {
    $('reward-item-id').value = detail.id;
    $('reward-item-name').value = detail.name;
    const potion = globalThis.cabalItemKind?.AmpMasterPotion;
    if (potion && detail.id === String(potion.itemIndex)) {
      $('reward-item-name').value = detail.name + ' x' + potion.quantity;
      $('reward-option').value = String(potion.itemOption);
      $('reward-duration').value = '0';
      for (const key of ['upgradeLevel', 'extreme', 'divine']) builder.elements.namedItem(key).value = '0';
      for (const key of ['characterAttribution', 'special']) builder.elements.namedItem(key).checked = false;
      builder.elements.namedItem('accountsBelonging').checked = true;
    }
    updateBuilderOptionLabel();
    builderStatus('');
    focusBuilder($('reward-item-id'));
  });

  document.addEventListener('reward-option-selected', ({ detail }) => {
    $('reward-option').value = detail.value;
    builderStatus('');
    focusBuilder($('reward-option'));
  });

  function updateBuilderOptionLabel() {
    const index = $('reward-item-id').value.trim();
    const potion = globalThis.cabalItemKind?.AmpMasterPotion;
    const bead = tools?.bulk.isTimedBead(index, tools.catalogue) ?? false;
    $('reward-option-label').textContent = bead ? 'Item availability (ItemOption)'
      : potion && index === String(potion.itemIndex) ? 'ItemOption (' + potion.itemOption + ' for x' + potion.quantity + ')'
        : $('reward-stackable').checked ? 'Stack quantity (ItemOption)' : 'ItemOption';
    $('reward-duration-label').textContent = bead ? 'Buff duration (DurationIndex)' : 'Period / DurationIndex';
    builderOption.disabled = builderOption.hidden = bead;
    beadAvailability.disabled = beadAvailability.hidden = !bead;
  }

  builder.addEventListener('focusin', () => loadTools().then(updateBuilderOptionLabel)
    .catch(() => builderStatus('Could not load reward data.', true)), { once: true });
  $('reward-item-id').addEventListener('input', updateBuilderOptionLabel);
  $('reward-stackable').addEventListener('change', event => {
    const stackable = event.target.checked;
    updateBuilderOptionLabel();
    if (stackable && !builderOption.disabled && builderOption.value === '0') builderOption.value = '1';
  });

  builder.addEventListener('input', () => builderStatus(''));
  builder.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = new FormData(builder);
    builderButton.disabled = true;
    try {
      const { bulk, kind, catalogue, periods } = await loadTools();
      const row = bulk.buildRewardRow({
        itemIndex: fields.get('itemIndex'),
        itemOption: fields.get('itemOption'),
        duration: fields.get('duration'),
        amount: fields.get('amount'),
        name: fields.get('name'),
        stackable: fields.has('stackable'),
        movable: fields.has('movable'),
        modifiers: {
          upgradeLevel: fields.get('upgradeLevel'),
          extreme: fields.get('extreme'),
          divine: fields.get('divine'),
          accountsBelonging: fields.has('accountsBelonging'),
          characterAttribution: fields.has('characterAttribution'),
          special: fields.has('special'),
        },
      }, kind, catalogue, periods);
      replaceRows([...readRows(), row]);
      builderStatus('Added row ' + rows.length + ' · ' + (row[6] || 'Item ID ' + row[1]));
    } catch (error) {
      builderStatus(error.message, true);
    } finally {
      builderButton.disabled = false;
    }
  });

  exportButton.addEventListener('click', () => {
    exportText.value = tools.bulk.buildRewardExport(checked);
    $('bulk-copy-status').textContent = '';
    exportOutput.hidden = false;
    exportText.focus();
    exportText.select();
  });

  async function copyText(text, status, showFallback) {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied.';
    } catch {
      const input = showFallback();
      input.focus();
      input.select();
      status.textContent = 'Selected. Use your keyboard to copy.';
    }
  }

  $('bulk-copy').addEventListener('click', () => {
    copyText(exportText.value, $('bulk-copy-status'), () => exportText);
  });

  $('bulk-copy-excel').addEventListener('click', () => {
    const text = tools.bulk.buildExcelRows(readRows(), { includeHeaders: $('bulk-excel-headers').checked });
    excelText.hidden = true;
    copyText(text, excelStatus, () => {
      excelText.value = text;
      excelText.hidden = false;
      return excelText;
    });
  });
})();
