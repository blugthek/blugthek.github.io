(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const form = $('bulk-import');
  const paste = $('bulk-paste');
  const grid = $('bulk-grid');
  const table = $('bulk-rows');
  const summary = $('bulk-summary');
  const loadButton = form.querySelector('button[type=submit]');
  const recheck = $('bulk-recheck');
  const exportButton = $('bulk-export');
  const exportOutput = $('bulk-output');
  const exportText = $('bulk-tsv');
  const excelStatus = $('bulk-excel-status');
  const excelText = $('bulk-excel-fallback');
  const errorOutput = $('bulk-import-error');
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
    }
    return tools;
  }

  function setImportError(message) {
    errorOutput.textContent = message;
    errorOutput.hidden = !message;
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
      const rowNumber = create('td', index + 1);
      rowNumber.className = 'bulk-row-number';
      tr.append(rowNumber);
      const inputs = columns.map((column, columnIndex) => {
        const cell = create('td');
        const input = create('input');
        input.type = 'text';
        input.value = entries[columnIndex];
        if (columnIndex === 6) input.title = input.value;
        input.setAttribute('aria-label', 'Row ' + (index + 1) + ' ' + column);
        input.autocomplete = 'off';
        input.spellcheck = false;
        if ([0, 1, 2, 3, 7].includes(columnIndex)) input.className = 'bulk-code';
        cell.append(input);
        tr.append(cell);
        return input;
      });
      const status = create('td');
      status.className = 'bulk-status';
      tr.append(status);
      return { tr, inputs, status };
    });
    const fragment = document.createDocumentFragment();
    for (const { tr } of rows) fragment.append(tr);
    table.replaceChildren(fragment);
    grid.hidden = false;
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
    checked = rows.map(({ inputs, status }) => {
      const value = tools.bulk.checkRewardRow(inputs.map(input => input.value), tools.kind, tools.catalogue);
      const level = value.errors.length ? 'error' : value.notes.length ? 'review' : 'pass';
      const label = { error: 'Fix', review: 'Review', pass: 'Pass' }[level];
      totals[level]++;
      setStatus(status, level, label, [...value.errors, ...value.notes]);
      return value;
    });
    summary.textContent = rows.length + ' rows · ' + totals.pass + ' passed · ' + totals.review +
      ' to review · ' + totals.error + ' to fix';
    recheck.disabled = true;
    exportButton.disabled = totals.error > 0;
    exportOutput.hidden = true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = paste.value;
    setImportError('');
    loadButton.disabled = true;
    try {
      const { bulk } = await loadTools();
      showRows(bulk.parseRewardRows(text), bulk.columns);
      checkRows();
    } catch (error) {
      setImportError(error.message);
    } finally {
      loadButton.disabled = false;
    }
  });

  table.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.includes('\t') || loadButton.disabled) return;
    event.preventDefault();
    paste.value = text;
    form.requestSubmit();
  });

  table.addEventListener('input', (event) => {
    if (event.target.hasAttribute("title")) event.target.title = event.target.value;
    const status = event.target.closest('tr')?.querySelector('.bulk-status');
    if (status) setStatus(status, 'stale', 'Edited');
    summary.textContent = 'Table edited. Check the rows again before exporting.';
    recheck.disabled = false;
    exportButton.disabled = true;
    exportOutput.hidden = true;
    excelStatus.textContent = '';
    excelText.hidden = true;
  });

  recheck.addEventListener('click', checkRows);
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
    const values = rows.map(({ inputs }) => inputs.map(input => input.value));
    const text = tools.bulk.buildExcelRows(values, { includeHeaders: $('bulk-excel-headers').checked });
    excelText.hidden = true;
    copyText(text, excelStatus, () => {
      excelText.value = text;
      excelText.hidden = false;
      return excelText;
    });
  });
})();
