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
      rows.push({ number: index + 1, values, columns });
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

  function confirmedAudits(records) {
    const confirmed = [];
    for (const [key, record] of Object.entries(records)) {
      if (!key.startsWith(auditPrefix) || typeof record?.expected !== 'string' || !record.expected.trim()) continue;
      const pair = /^(\d+):(\d+)$/.exec(key.slice(auditPrefix.length));
      if (!pair) continue;
      confirmed.push({
        itemKind: pair[1],
        itemOption: pair[2],
        confirmedText: record.expected,
        observations: Array.isArray(record.observed) ? record.observed.filter(text => typeof text === 'string') : [],
        confirmedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
      });
    }
    return confirmed;
  }

  function buildAuditCsv(audits) {
    function quote(value) {
      const text = /^[-=+@－＝＋＠]/.test(value.trimStart()) ? "'" + value : value;
      return '"' + text.replace(/"/g, '""') + '"';
    }

    const header = 'itemKind,itemOption,confirmedText,observationsJson,confirmedAt';
    const rows = audits.map(({ itemKind, itemOption, confirmedText, observations, confirmedAt }) =>
      [itemKind, itemOption, confirmedText, JSON.stringify(observations), confirmedAt ?? ''].map(quote).join(','));
    return '\uFEFF' + [header, ...rows].join('\r\n');
  }

  function cellAddress(column, row) {
    if (!Number.isInteger(column) || column < 0) return null;
    let label = '';
    for (let value = column + 1; value > 0; value = Math.floor((value - 1) / 26)) {
      label = String.fromCharCode(65 + (value - 1) % 26) + label;
    }
    return label + row;
  }

  function cellLink(url, cell) {
    const target = new URL(url);
    const fragment = new URLSearchParams(target.hash.slice(1));
    const gid = fragment.get('gid') ?? target.searchParams.get('gid');
    if (gid !== null) fragment.set('gid', gid);
    fragment.set('range', cell);
    target.hash = fragment;
    return target.href;
  }


  const upgradeSuffix = /(\(\s*(?:Chaos\s+)?Upgrade\s*\+\s*)(\d+)(\s*\))\s*$|(\s*\+\s*)(\d+)\s*$/i;
  const quantitySuffix = /([\s\u00a0]*[x×]\s*)(\d{1,3}(?:,\d{3})+|\d+)\s*$/i;

  // Offers the two ways to resolve a mismatch: change the structured value or change the displayed text.
  // Each fix names the cell to edit and the exact text to put there.
  function fixesFor(diagnostic, { row, number, columns, periods, bulk, kind }) {
    const at = field => cellAddress(columns?.[field], number);
    const fix = (field, label, value) => ({ field, cell: at(field), label, value: String(value) });
    const { name, suffix } = bulk.splitRewardName(row[6]);

    let match = /^Period label maps to DurationIndex (\d+)/.exec(diagnostic.message);
    if (match) {
      const label = periods.get(Number(row[3]));
      return [
        fix(3, 'Set DurationIndex to ' + match[1] + ' (keep the Period label)', match[1]),
        ...(label ? [fix(8, 'Set Period to "' + label + '" (keep the DurationIndex)', label)] : []),
      ];
    }

    match = /^Upgrade in Item Name differs from decoded \+(\d+)/.exec(diagnostic.message);
    if (match) {
      const named = upgradeSuffix.exec(name);
      const wanted = named ? Number(named[2] ?? named[5]) : null;
      const level = Number(match[1]);
      const fixes = [];
      if (wanted !== null) {
        const decoded = kind.decodeItemKind(optionNumber(row[0]));
        const encoded = kind.encodeItemKind(decoded.ItemIndex, {
          upgradeLevel: wanted,
          extreme: decoded.extreme,
          divine: decoded.divine,
          AccountsBelonging: decoded.AccountsBelonging,
          CharacterAttribution: decoded.CharacterAttribution,
          Special: decoded.Special,
        });
        fixes.push(fix(0, 'Set ItemKind to +' + wanted + ' (keep the name)', encoded));
      }
      const renamed = level === 0
        ? name.replace(upgradeSuffix, '').trimEnd()
        : name.replace(upgradeSuffix, (all, open, digits, close, plus) => open !== undefined
          ? open + level + close : plus + level);
      fixes.push(fix(6, 'Set Item Name to +' + level + ' (keep the ItemKind)', renamed + suffix));
      return fixes;
    }

    match = /^Stack quantity in Item Name differs from ItemOption (\d+)/.exec(diagnostic.message);
    if (match) {
      const named = quantitySuffix.exec(name);
      if (!named) return [];
      const fixes = [fix(2, 'Set ItemOption to ' + named[2].replace(/,/g, '') + ' (keep the name)', named[2].replace(/,/g, ''))];
      const formatted = named[2].includes(',') ? Number(match[1]).toLocaleString('en-US') : match[1];
      fixes.push(fix(6, 'Set Item Name quantity to ' + formatted + ' (keep the ItemOption)',
        name.replace(quantitySuffix, (all, lead) => lead + formatted) + suffix));
      return fixes;
    }
    return [];
  }

  function checkSheet(rows, bulk, kind, catalogue) {
    const periods = new Map(bulk.rewardPeriods(kind));
    const audits = new Map();
    const results = rows.map(({ number, values, columns }) => {
      const row = bulk.fillRewardRow(values, kind, catalogue, periods);
      const checked = bulk.checkRewardRow(row, kind, catalogue);
      const itemKind = optionNumber(row[0]);
      const itemOption = optionNumber(row[2]);
      const { name, stats } = bulk.splitRewardName(row[6]);
      if (!checked.knownOption && itemKind !== null && itemOption !== null && itemOption !== '0' && (name || stats.length)) {
        const key = auditPrefix + itemKind + ':' + itemOption;
        const audit = audits.get(key) ?? { key, itemKind, itemOption, name, observations: [] };
        const text = stats.length ? stats.join(' · ') : name;
        if (!audit.observations.some(observation => observation.text === text)) {
          audit.observations.push({ text, row: number });
        }
        audits.set(key, audit);
      }
      const diagnostics = checked.diagnostics.map(({ severity, fields, message, fixes: recordedFixes }) => {
        let fixes = [];
        try {
          fixes = recordedFixes?.map(fix => ({ ...fix, cell: cellAddress(columns?.[fix.field], number) }))
            ?? fixesFor({ message }, { row, number, columns, periods, bulk, kind });
        } catch {
          // A malformed cell simply gets no suggested fix.
        }
        return {
          severity,
          message,
          fixes,
          cells: fields.map(field => ({
            address: cellAddress(columns?.[field], number),
            label: bulk.columns[field],
            value: values[field],
          })),
        };
      });
      return { number, ...checked, diagnostics };
    });
    return { rows: results, audits: [...audits.values()] };
  }

  const api = { sheetAddress, rewardRows, auditState, confirmedAudits, buildAuditCsv, checkSheet, cellLink };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.cabalSheetAudit = api;
})();
