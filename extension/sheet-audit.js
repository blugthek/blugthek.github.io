(() => {
  'use strict';

  const auditPrefix = 'reward-audit:';

  function sheetAddress(url) {
    if (url.origin !== 'https://docs.google.com') return null;
    const match = /^(\/spreadsheets\/(?:u\/\d+\/)?d\/[a-z0-9_-]+)\/edit\/?$/i.exec(url.pathname);
    if (!match) return null;
    const gid = new URLSearchParams(url.hash.slice(1)).get('gid') ?? url.searchParams.get('gid');
    const query = /^\d+$/.test(gid ?? '') ? '&gid=' + gid : '';
    const root = url.origin + match[1];
    return {
      key: root + query,
      urls: [root + '/export?format=csv' + query, root + '/gviz/tq?tqx=out:csv&headers=0' + query],
    };
  }

  function rewardRows(text, bulk) {
    const rows = [];
    let columns;
    for (const [index, csvRow] of bulk.parseDelimitedRows(text, ',').entries()) {
      const cells = csvRow.map(cell => cell.trim());
      const header = bulk.rewardHeaderOrder(cells);
      if (header[0] >= 0 && header[2] >= 0 && (header[1] >= 0 || header[6] >= 0)) {
        columns = header;
        continue;
      }
      if (!columns) continue;
      const values = columns.map(position => cells[position] ?? '');
      if (!looksLikeRewardRow(values)) {
        // A blank row or unrelated section ends this header's scope. Only a new reward header can reopen it.
        columns = undefined;
        continue;
      }
      rows.push({ number: index + 1, values });
    }
    return rows;
  }

  function looksLikeRewardRow([kind, index, option, duration, stackable, movable, name]) {
    const hasId = [kind, index].some(value => optionNumber(value) !== null);
    const hasOptionFields = [option, duration].some(value => optionNumber(value) !== null) ||
      [stackable, movable].some(value => /^(?:yes|no)$/i.test(value));
    // Keep incomplete reward rows for QA, while distinguishing a row number in a different table.
    return (hasOptionFields && (hasId || Boolean(name))) ||
      (hasId && Boolean(name) && Boolean((kind && index) || option || duration));
  }

  function optionNumber(value) {
    const text = value.replace(/^'/, '').replace(/^(\d{1,3})(?:,\d{3})+$/, match => match.replace(/,/g, ''));
    return /^(?:\d+|0x[0-9a-f]+)$/i.test(text) ? String(BigInt(text)) : null;
  }

  function comparisonKey(text) {
    return text.normalize('NFKC').toLowerCase().replace(/[\s()·]+/g, '').replace(/,(?=[\p{L}])/gu, '');
  }

  function auditState(audit, record) {
    if (!record?.expected) return 'New';
    return audit.observations.every(({ text }) => comparisonKey(text) === comparisonKey(record.expected))
      ? 'Confirmed' : 'Different';
  }

  function checkSheet(rows, bulk, kind, catalogue) {
    const periods = new Map(bulk.rewardPeriods(kind));
    const audits = new Map();
    const results = rows.map(({ number, values }) => {
      const row = bulk.fillRewardRow(values, kind, catalogue, periods);
      const checked = bulk.checkRewardRow(row, kind, catalogue);
      const itemKind = optionNumber(row[0]);
      const itemOption = optionNumber(row[2]);
      const { name, stats } = bulk.splitRewardName(row[6]);
      if (itemKind !== null && itemOption !== null && itemOption !== '0' && (name || stats.length)) {
        const key = auditPrefix + itemKind + ':' + itemOption;
        const audit = audits.get(key) ?? { key, itemKind, itemOption, name, observations: [] };
        const text = stats.length ? stats.join(' · ') : name;
        if (!audit.observations.some(observation => observation.text === text)) {
          audit.observations.push({ text, row: number });
        }
        audits.set(key, audit);
      }
      return { number, ...checked };
    });
    return { rows: results, audits: [...audits.values()] };
  }

  const api = { sheetAddress, rewardRows, auditState, checkSheet };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.cabalSheetAudit = api;
})();
