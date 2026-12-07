(() => {
  'use strict';

  const audit = globalThis.cabalSheetAudit;
  const bulk = globalThis.cabalBulkRewards;
  const kind = globalThis.cabalItemKind;
  const address = () => audit.sheetAddress(new URL(location.href));
  if (!address()) return;

  const catalogue = new Map(globalThis.cabalItemCatalog.items);
  const panel = document.createElement('aside');
  panel.id = 'cbm-sheet-audit';
  panel.setAttribute('aria-label', 'Cabal reward QA');
  document.body.append(panel);

  function add(parent, tag, text = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }

  const badge = add(panel, 'button', 'Cabal QA');
  const body = add(panel, 'section');
  body.id = 'cbm-sheet-audit-panel';
  body.hidden = true;
  badge.setAttribute('aria-controls', body.id);
  badge.setAttribute('aria-expanded', 'false');
  badge.addEventListener('click', () => {
    body.hidden = !body.hidden;
    badge.setAttribute('aria-expanded', String(!body.hidden));
  });

  add(body, 'h2', 'Cabal Reward QA');
  const status = add(body, 'p', 'Waiting to check this sheet.');
  status.setAttribute('role', 'status');
  const actions = add(body, 'div');
  actions.className = 'cbm-actions';
  const check = add(actions, 'button', 'Check now');
  const autoLabel = add(actions, 'label', ' Auto-check every 30s');
  const auto = add(autoLabel, 'input');
  auto.type = 'checkbox';
  auto.checked = true;
  autoLabel.prepend(auto);
  const issues = add(body, 'ul');
  issues.className = 'cbm-issues';
  issues.hidden = true;

  const confirmedLabel = add(body, 'label');
  const showConfirmed = add(confirmedLabel, 'input');
  showConfirmed.type = 'checkbox';
  const confirmedText = add(confirmedLabel, 'span');
  confirmedLabel.prepend(showConfirmed);
  confirmedLabel.hidden = true;

  const review = add(body, 'form');
  const auditLabel = add(review, 'label', 'ItemOption audit');
  const choices = add(auditLabel, 'select');
  add(review, 'p', 'Does this option represent the displayed text?');
  const observed = add(review, 'p');
  observed.className = 'cbm-observed';
  const expectedLabel = add(review, 'label', 'Confirmed interpretation');
  const expected = add(expectedLabel, 'textarea');
  expected.rows = 3;
  expected.required = true;
  expected.maxLength = 2000;
  const save = add(review, 'button', 'Save locally');
  save.type = 'submit';
  const auditStatus = add(review, 'span');
  auditStatus.setAttribute('role', 'status');
  review.hidden = true;

  const exportActions = add(body, 'div');
  exportActions.className = 'cbm-actions';
  const exportCount = add(exportActions, 'span', 'Loading saved audits…');
  const exportJsonl = add(exportActions, 'button', 'Export JSONL');
  const exportCsv = add(exportActions, 'button', 'Export CSV');
  exportCsv.title = 'In Excel, import itemKind and itemOption as Text to keep every digit.';
  exportJsonl.disabled = exportCsv.disabled = true;

  const manual = add(body, 'details');
  add(manual, 'summary', 'Check a pasted selection');
  const pasteLabel = add(manual, 'label', 'Paste reward rows from Sheets');
  const paste = add(pasteLabel, 'textarea');
  paste.rows = 3;
  const checkPaste = add(manual, 'button', 'Check selection');

  let activeKey;
  let report;
  let pending = false;
  let request;
  let records = {};
  let selectedKey = '';
  let dirty = false;
  let lastError = '';
  const flaggedCells = new Map();

  function updateAuditExport() {
    const count = audit.confirmedAudits(records).length;
    exportCount.textContent = count + (count === 1 ? ' saved audit' : ' saved audits');
    exportJsonl.disabled = exportCsv.disabled = count === 0;
  }

  function downloadAudits(format) {
    const confirmed = audit.confirmedAudits(records);
    if (!confirmed.length) return;
    const isCsv = format === 'csv';
    const data = isCsv ? audit.buildAuditCsv(confirmed) : confirmed.map(record => JSON.stringify(record)).join('\n') + '\n';
    const type = isCsv ? 'text/csv;charset=utf-8' : 'application/jsonl;charset=utf-8';
    const link = add(exportActions, 'a');
    link.hidden = true;
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = 'cabal-confirmed-audits.' + format;
    link.click();
    const url = link.href;
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  exportJsonl.addEventListener('click', () => downloadAudits('jsonl'));
  exportCsv.addEventListener('click', () => downloadAudits('csv'));

  function describeStatus(message, level = '') {
    badge.textContent = 'Cabal QA · ' + message;
    panel.dataset.level = level;
  }

  function selectedAudit() {
    return report?.audits.find(entry => entry.key === choices.value);
  }

  function showAudit() {
    const entry = selectedAudit();
    if (!entry) return;
    const record = records[entry.key];
    review.dataset.level = audit.auditState(entry, record) === 'Different' ? 'error' : '';
    observed.textContent = entry.observations.map(item => 'Row ' + item.row + ' · ' + item.text).join('\n');
    if (selectedKey !== entry.key || !dirty) {
      expected.value = record?.expected ?? entry.observations[0].text;
      auditStatus.textContent = '';
      dirty = false;
    }
    selectedKey = entry.key;
  }

  function updateSelectionHighlight() {
    const root = document.documentElement;
    const nameBox = flaggedCells.size ? document.querySelector('#t-name-box') : null;
    const input = nameBox?.matches('input') ? nameBox : nameBox?.querySelector('input');
    const cell = (input?.value ?? '').trim().replace(/\$/g, '').toUpperCase();
    const level = flaggedCells.get(cell);
    if (level) root.dataset.cbmRewardFocus = level;
    else delete root.dataset.cbmRewardFocus;
  }

  function goToCell(cell) {
    const link = audit.cellLink(location.href, cell);
    // Repeat the range navigation if Sheets kept its previous link in the address bar.
    if (link === location.href) {
      const current = new URL(location.href);
      const fragment = new URLSearchParams(current.hash.slice(1));
      fragment.delete('range');
      current.hash = fragment;
      history.replaceState(history.state, '', current);
    }
    location.href = link;
  }

  async function applyFix(button, fix, original) {
    try {
      await navigator.clipboard.writeText(fix.value);
      button.textContent = fix.cell
        ? 'Copied · select ' + fix.cell + ' and paste (Ctrl+V)'
        : 'Copied · paste it into the ' + fix.label.split(' ')[1] + ' cell';
    } catch {
      button.textContent = 'Copy blocked · type: ' + fix.value;
    }
    if (fix.cell) goToCell(fix.cell);
    setTimeout(() => { button.textContent = original; }, 6000);
  }

  function addIssue(row, diagnostic) {
    const level = diagnostic.severity === 'review' ? 'review' : 'error';
    const card = add(issues, 'li');
    card.className = 'cbm-issue';
    card.dataset.level = level;
    const heading = { error: 'Fix', mismatch: 'Mismatch', review: 'Review' }[diagnostic.severity];
    add(card, 'strong', 'Row ' + row.number + ' · ' + heading);
    add(card, 'p', diagnostic.message);
    const cells = add(card, 'div');
    cells.className = 'cbm-issue-cells';
    for (const { address: cell, label, value } of diagnostic.cells) {
      const chip = add(cells, cell ? 'a' : 'span', (cell ? cell + ' · ' : '') + label + ' · ' + (value || 'Empty'));
      chip.className = 'cbm-issue-cell';
      if (!cell) continue;
      chip.href = audit.cellLink(location.href, cell);
      chip.title = 'Select ' + cell + ' in Google Sheets';
      chip.addEventListener('click', event => {
        if (chip.href !== location.href) return;
        event.preventDefault();
        goToCell(cell);
      });
    }
    if (diagnostic.fixes?.length) {
      const fixes = add(card, 'div');
      fixes.className = 'cbm-fixes';
      add(fixes, 'small', 'Which side is right? Pick one to copy the corrected value.');
      for (const fix of diagnostic.fixes) {
        const button = add(fixes, 'button', fix.label);
        button.type = 'button';
        button.title = 'Copies: ' + fix.value;
        button.addEventListener('click', () => applyFix(button, fix, fix.label));
      }
    }
  }

  function render() {
    issues.replaceChildren();
    flaggedCells.clear();
    review.hidden = true;
    confirmedLabel.hidden = true;
    if (!report?.rows.length) {
      issues.hidden = true;
      describeStatus(lastError ? 'Read unavailable' : 'No reward table');
      status.textContent = lastError || 'No rows with a reward header were found on this tab.';
      updateSelectionHighlight();
      return;
    }

    const errors = report.rows.filter(row => row.errors.length);
    const notes = report.rows.filter(row => !row.errors.length && row.notes.length);
    const mismatches = notes.filter(row => row.diagnostics.some(issue => issue.severity === 'mismatch'));
    const state = entry => audit.auditState(entry, records[entry.key]);
    const audits = report.audits.filter(entry => state(entry) !== 'Confirmed');
    const count = report.rows.length - errors.length - notes.length;
    describeStatus(errors.length ? errors.length + ' to fix' :
      mismatches.length ? mismatches.length + (mismatches.length === 1 ? ' mismatch' : ' mismatches') :
      notes.length ? notes.length + ' to review' :
      audits.length ? 'Rows pass · ' + audits.length + ' audits' : 'Table checks passed',
      errors.length || mismatches.length ? 'error' : notes.length || audits.length ? 'review' : 'pass');
    status.textContent = report.source + ' · ' + count + ' passed · ' + notes.length + ' to review · ' +
      errors.length + ' to fix · ' + audits.length + ' option audits' + (lastError ? '. ' + lastError : '');
    const redReviews = new Set(mismatches);
    const flagged = [...errors, ...mismatches, ...notes.filter(row => !redReviews.has(row))];
    for (const [index, row] of flagged.entries()) {
      for (const issue of row.diagnostics) {
        for (const { address: cell } of issue.cells) {
          if (cell && flaggedCells.get(cell) !== 'error') {
            flaggedCells.set(cell, issue.severity === 'review' ? 'review' : 'error');
          }
        }
        if (index < 8) addIssue(row, issue);
      }
    }
    if (errors.length + notes.length > 8) add(issues, 'li', 'Showing the first 8 flagged rows.');
    issues.hidden = !issues.children.length;
    updateSelectionHighlight();

    // Confirmed options are not shown again unless the person asks for them. A confirmed option whose
    // displayed text later changes becomes 'Different' and is prompted again automatically.
    const confirmed = report.audits.filter(item => state(item) === 'Confirmed');
    confirmedLabel.hidden = !confirmed.length;
    confirmedText.textContent = ' Show ' + confirmed.length + ' confirmed option' + (confirmed.length === 1 ? '' : 's');
    const listed = showConfirmed.checked ? [...audits, ...confirmed] : audits;
    review.hidden = !listed.length;
    const prior = selectedKey;
    choices.replaceChildren();
    for (const entry of listed) {
      const option = add(choices, 'option', state(entry) + ' · ' + entry.itemKind + ' / ' + entry.itemOption);
      option.value = entry.key;
    }
    if (listed.some(entry => entry.key === prior)) choices.value = prior;
    showAudit();
  }

  showConfirmed.addEventListener('change', () => {
    if (report) render();
  });
  choices.addEventListener('change', () => {
    dirty = false;
    showAudit();
  });
  expected.addEventListener('input', () => { dirty = true; });
  review.addEventListener('submit', async event => {
    event.preventDefault();
    const entry = selectedAudit();
    const interpretation = expected.value.trim();
    if (!entry || !interpretation) return;
    save.disabled = true;
    try {
      const record = {
        itemKind: entry.itemKind,
        itemOption: entry.itemOption,
        expected: interpretation,
        observed: entry.observations.map(item => item.text),
        updatedAt: new Date().toISOString(),
      };
      await chrome.storage.local.set({ [entry.key]: record });
      records[entry.key] = record;
      if (selectedKey === entry.key) dirty = false;
      render();
      auditStatus.textContent = ' Saved locally.';
    } catch {
      auditStatus.textContent = ' Could not save this audit.';
    } finally {
      save.disabled = false;
    }
  });

  function showRows(rows, source) {
    report = { ...audit.checkSheet(rows, bulk, kind, catalogue), source };
    lastError = '';
    render();
  }

  checkPaste.addEventListener('click', () => {
    try {
      showRows(bulk.parseRewardRows(paste.value).map((values, index) => ({ values, number: index + 1 })), 'Pasted rows');
    } catch (error) {
      lastError = error.message;
      render();
    }
  });

  async function readSheet(sheet, signal) {
    for (const url of sheet.urls) {
      try {
        const response = await fetch(url, {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        });
        const type = response.headers.get('content-type') ?? '';
        if (!response.ok || /html|javascript|json/i.test(type)) continue;
        const text = await response.text();
        if (text.length > 5000000) throw new RangeError('This sheet is too large for automatic checks. Paste the reward table to check it.');
        if (!/^\s*(?:<!doctype|<html|google\.visualization)/i.test(text)) return audit.rewardRows(text, bulk);
      } catch (error) {
        if (signal.aborted || error instanceof RangeError) throw error;
      }
    }
    throw new Error('Google Sheets did not allow this read. Check a pasted selection below.');
  }

  async function refresh() {
    const sheet = address();
    if (!sheet || (pending && activeKey === sheet.key)) return;
    if (activeKey !== sheet.key) {
      request?.abort();
      clearTab(sheet.key, 'Checking', 'Checking this sheet tab…');
    }
    const controller = new AbortController();
    request = controller;
    pending = true;
    check.disabled = true;
    try {
      const rows = await readSheet(sheet, controller.signal);
      if (request === controller && address()?.key === sheet.key) showRows(rows, 'Current sheet tab');
    } catch (error) {
      if (request === controller && !controller.signal.aborted) {
        lastError = error.message;
        render();
      }
    } finally {
      if (request === controller) {
        pending = false;
        check.disabled = false;
      }
    }
  }

  function clearTab(key, label, message) {
    activeKey = key;
    report = null;
    selectedKey = '';
    dirty = false;
    lastError = '';
    issues.hidden = true;
    review.hidden = true;
    confirmedLabel.hidden = true;
    flaggedCells.clear();
    updateSelectionHighlight();
    status.textContent = message;
    describeStatus(label);
  }

  function routineCheck() {
    const sheet = address();
    if (sheet && sheet.key !== activeKey && !auto.checked) {
      request?.abort();
      request = null;
      pending = false;
      check.disabled = false;
      clearTab(sheet.key, 'Paused', 'Auto-check is paused for this tab.');
    }
    if (auto.checked && document.visibilityState === 'visible') refresh();
  }

  check.addEventListener('click', refresh);
  auto.addEventListener('change', routineCheck);
  window.addEventListener('hashchange', () => {
    if (address()?.key !== activeKey) routineCheck();
    else updateSelectionHighlight();
  });
  window.addEventListener('focus', routineCheck);
  document.addEventListener('visibilitychange', routineCheck);
  setInterval(routineCheck, 30000);
  setInterval(() => {
    if (flaggedCells.size && document.visibilityState === 'visible') updateSelectionHighlight();
  }, 150);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) {
      if (change.newValue === undefined) delete records[key];
      else records[key] = change.newValue;
    }
    updateAuditExport();
    if (report) render();
  });
  chrome.storage.local.get(null).then(saved => {
    records = saved;
    updateAuditExport();
  }).catch(() => {
    exportCount.textContent = 'Saved audits unavailable';
  }).finally(routineCheck);
})();
