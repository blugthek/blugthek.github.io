(() => {
  'use strict';

  const columns = ['ItemKind', 'ItemIndex', 'ItemOption', 'DurationIndex', 'Stackable',
    'Itemmove', 'Item Name', 'Amount', 'Period'];
  const headerNames = [
    ['itemkind', 'kind'], ['itemindex', 'itemid', 'index'], ['itemoption', 'option'],
    ['durationindex', 'periodindex'], ['stackable'], ['itemmove', 'itemmovable', 'movable'],
    ['itemname', 'displayname', 'name'], ['amount', 'amt', 'count'], ['period', 'duration', 'ระยะเวลา'],
  ];
  const exportHeader = '[EventInventoryItem]\tKind\tOption\tPeriod\tCount';

  function parseTsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let closedQuote = false;

    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (quoted) {
        if (character !== '"') {
          field += character;
        } else if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else if (character === '\t' || character === '\n' || character === '\r') {
        row.push(field);
        field = '';
        closedQuote = false;
        if (character !== '\t') {
          rows.push(row);
          row = [];
          if (character === '\r' && text[index + 1] === '\n') index++;
        }
      } else if (character === '"' && !field && !closedQuote) {
        quoted = true;
      } else if (closedQuote) {
        throw new Error('A quoted spreadsheet cell has unexpected text after its closing quote.');
      } else {
        field += character;
      }
    }
    if (quoted) throw new Error('A quoted spreadsheet cell is missing its closing quote.');
    rows.push([...row, field]);
    return rows;
  }

  function parseMarkdown(text) {
    return text.split(/\r\n|\n|\r/).map(line =>
      line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.replace(/\\\|/g, '|')),
    );
  }

  function parseRewardRows(text) {
    const input = text.replace(/^\uFEFF/, '');
    const first = input.split(/\r\n|\n|\r/).find(line => line.trim()) ?? '';
    const markdown = !first.includes('\t') && first.includes('|');
    const raw = markdown ? parseMarkdown(input) : parseTsv(input);
    const rows = raw.map(row => row.map(cell => cell.trim())).filter(row => row.some(Boolean) &&
      !(markdown && row.every(cell => /^:?-{3,}:?$/.test(cell))));

    const head = rows[0]?.map(cell => cell.toLowerCase().replace(/[\s_-]/g, '')) ?? [];
    const order = headerNames.map(aliases => head.findIndex(cell => aliases.includes(cell)));
    const hasHeader = headerNames[0].includes(head[0]) || order.filter(index => index >= 0).length >= 3;
    if (hasHeader && (order.includes(-1) || head.length !== columns.length)) {
      throw new Error('The pasted header must include all nine reward columns.');
    }
    const body = hasHeader ? rows.slice(1) : rows;
    if (!body.length) throw new Error('Paste at least one reward row.');

    return body.map((row, index) => {
      if (row.length !== columns.length) {
        throw new Error('Pasted row ' + (index + 1) + ' has ' + row.length + ' columns. Expected nine.');
      }
      return hasHeader ? order.map(position => row[position]) : row;
    });
  }

  function integer(text) {
    if (text.startsWith("'")) text = text.slice(1);
    if (/^\d{1,3}(?:,\d{3})+$/.test(text)) return BigInt(text.replace(/,/g, ''));
    return /^(?:\d+|0x[0-9a-f]+)$/i.test(text) ? BigInt(text) : null;
  }

  function nameKey(text) {
    return text.normalize('NFKC').toLowerCase().replace(/<br\s*\/?>/gi, ' ')
      .replace(/&nbsp;|&#x20;|&#32;/gi, ' ').replace(/&amp;/gi, '&')
      .replace(/[\s\u200b]+/g, '');
  }

  function durationValue(text, durations) {
    const value = text.normalize('NFKC').trim();
    if (/^(?:ถาวร|permanent)$/i.test(value)) return durations.Permanent;
    const parts = /^(\d+)\s*(วัน|ชั่วโมง|นาที|days?|hours?|minutes?)$/i.exec(value);
    if (!parts) return undefined;
    const [, amount, unit] = parts;
    const family = /^(?:วัน|day)/i.test(unit) ? 'Day' : /^(?:ชั่วโมง|hour)/i.test(unit) ? 'Hour' : 'Minute';
    return durations[family + Number(amount)];
  }

  function checkRewardRow(row, codec, catalogue) {
    const [kindText, indexText, optionText, durationText, stackable, movable, name, amountText, period] = row.map(value => value.trim());
    const errors = [];
    const notes = [];
    const kind = integer(kindText);
    const index = integer(indexText);
    const option = integer(optionText);
    const duration = integer(durationText);
    const amount = integer(amountText);

    if (kind === null) errors.push('ItemKind must be an unsigned integer.');
    if (index === null) errors.push('ItemIndex must be an unsigned integer.');
    if (option === null) errors.push('ItemOption must be an unsigned integer.');
    if (duration === null) errors.push('DurationIndex must be an unsigned integer.');
    if (amount === null || amount < 1n) errors.push('Amount must be a positive integer.');
    if (!/^(?:yes|no)$/i.test(stackable)) errors.push('Stackable must be Yes or No.');
    if (!/^(?:yes|no)$/i.test(movable)) errors.push('Itemmove must be Yes or No.');

    const decoded = kind === null ? null : codec.decodeItemKind(kind);
    if (decoded && index !== null && decoded.ItemIndex !== index) {
      errors.push('ItemKind resolves to ItemIndex ' + decoded.ItemIndex + '.');
    }
    const names = index === null ? undefined : catalogue.get(String(index));
    if (index !== null && !names) notes.push('ItemIndex is absent from the catalogue.');
    else if (names && !names.length) notes.push('The catalogue has no name for this ID.');

    if (!name) {
      notes.push('Item Name is empty.');
    } else if (names?.length) {
      const keys = names.map(nameKey);
      if (!keys.includes(nameKey(name))) {
        const quantity = /[\s\u00a0]*[x×]\s*(\d{1,3}(?:,\d{3})+|\d+)\s*$/i.exec(name);
        const upgrade = /(?:\(\s*(?:Chaos\s+)?Upgrade\s*\+\s*(\d+)\s*\)|\s*\+\s*(\d+))\s*$/i.exec(name);
        const suffix = quantity ?? upgrade;
        const baseName = suffix ? name.slice(0, suffix.index) : name;
        if (!keys.includes(nameKey(baseName))) {
          notes.push('Catalogue name: ' + names[0] + (names.length > 1 ? ' (and other aliases)' : '') + '.');
        } else if (quantity && /^yes$/i.test(stackable) && option !== null &&
            BigInt(quantity[1].replace(/,/g, '')) !== option) {
          errors.push('Stack quantity in Item Name differs from ItemOption ' + option + '.');
        } else if (upgrade && decoded && BigInt(upgrade[1] ?? upgrade[2]) !== BigInt(decoded.upgradeLevel)) {
          errors.push('Upgrade in Item Name differs from decoded +' + decoded.upgradeLevel + '.');
        }
      }
    }

    if (duration !== null) {
      const periodIndex = durationValue(period, codec.DurationIndex);
      if (!Object.values(codec.DurationIndex).includes(Number(duration))) {
        notes.push('DurationIndex is outside the supplied duration table.');
      } else if (periodIndex === undefined) {
        notes.push('Period label could not be matched to the duration table.');
      } else if (BigInt(periodIndex) !== duration) {
        notes.push('Period label maps to DurationIndex ' + periodIndex + ' in the supplied table.');
      }
    }

    return { errors, notes, fields: errors.length ? null : [kind, option, duration, amount].map(String) };
  }

  function buildRewardExport(checked) {
    if (!checked.length || checked.some(row => !row.fields)) {
      throw new Error('Fix the flagged rows before building an export.');
    }
    return [exportHeader, ...checked.map(({ fields }, index) => [index, ...fields].join('\t'))].join('\n');
  }

  function buildExcelRows(rows, { includeHeaders = false } = {}) {
    const data = includeHeaders ? [columns, ...rows] : rows;
    return data.map(row => row.map(value => {
      const trimmed = value.trim();
      const digits = /^\d{1,3}(?:,\d{3})+$/.test(trimmed) ? trimmed.replace(/,/g, '') : trimmed;
      // A leading apostrophe keeps long codes and formula-like cells as text in Excel.
      const needsText = /^[-=+@－＝＋＠]/.test(trimmed) || /^(?:0\d+|\d{16,})$/.test(digits);
      const cell = needsText ? "'" + value : value;
      return /["\t\r\n]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell;
    }).join('\t')).join('\r\n');
  }

  const api = { columns, parseRewardRows, checkRewardRow, buildRewardExport, buildExcelRows };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.cabalBulkRewards = api;
})();
