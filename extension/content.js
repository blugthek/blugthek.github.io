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
  issues.hidden = true;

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
    observed.textContent = entry.observations.map(item => 'Row ' + item.row + ' · ' + item.text).join('\n');
    if (selectedKey !== entry.key || !dirty) {
      expected.value = record?.expected ?? entry.observations[0].text;
      auditStatus.textContent = '';
      dirty = false;
    }
    selectedKey = entry.key;
  }

  function render() {
    issues.replaceChildren();
    review.hidden = !report?.audits.length;
    if (!report?.rows.length) {
      issues.hidden = true;
      describeStatus(lastError ? 'Read unavailable' : 'No reward table');
      status.textContent = lastError || 'No rows with a reward header were found on this tab.';
      return;
    }

    const errors = report.rows.filter(row => row.errors.length);
    const notes = report.rows.filter(row => !row.errors.length && row.notes.length);
    const state = entry => audit.auditState(entry, records[entry.key]);
    const audits = report.audits.filter(entry => state(entry) !== 'Confirmed');
    const count = report.rows.length - errors.length - notes.length;
    describeStatus(errors.length ? errors.length + ' to fix' : notes.length ? notes.length + ' to review' :
      audits.length ? 'Rows pass · ' + audits.length + ' audits' : 'Table checks passed',
      errors.length ? 'error' : notes.length || audits.length ? 'review' : 'pass');
    status.textContent = report.source + ' · ' + count + ' passed · ' + notes.length + ' to review · ' +
      errors.length + ' to fix · ' + audits.length + ' option audits' + (lastError ? '. ' + lastError : '');
    for (const row of [...errors, ...notes].slice(0, 8)) {
      add(issues, 'li', 'Row ' + row.number + ' · ' + [...row.errors, ...row.notes].join(' '));
    }
    if (errors.length + notes.length > 8) add(issues, 'li', 'Showing the first 8 flagged rows.');
    issues.hidden = !issues.children.length;

    const prior = selectedKey;
    choices.replaceChildren();
    for (const entry of [...audits, ...report.audits.filter(item => state(item) === 'Confirmed')]) {
      const option = add(choices, 'option', state(entry) + ' · ' + entry.itemKind + ' / ' + entry.itemOption);
      option.value = entry.key;
    }
    if (report.audits.some(entry => entry.key === prior)) choices.value = prior;
    showAudit();
  }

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
      if (selectedKey === entry.key) auditStatus.textContent = ' Saved locally.';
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
  window.addEventListener('hashchange', routineCheck);
  window.addEventListener('focus', routineCheck);
  document.addEventListener('visibilitychange', routineCheck);
  setInterval(routineCheck, 30000);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) {
      if (change.newValue === undefined) delete records[key];
      else records[key] = change.newValue;
    }
    if (report) render();
  });
  chrome.storage.local.get(null).then(saved => {
    records = saved;
  }).catch(() => {}).finally(routineCheck);
})();
