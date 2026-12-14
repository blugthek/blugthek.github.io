(() => {
  'use strict';

  const columns = ['ItemKind', 'ItemIndex', 'ItemOption', 'DurationIndex', 'Stackable',
    'Itemmove', 'Item Name', 'Amount', 'Period'];
  const headerNames = [
    ['itemkind', 'kind'], ['itemindex', 'itemid', 'index'], ['itemoption', 'option'],
    ['durationindex', 'itemduration', 'periodindex'], ['stackable'], ['itemmove', 'itemmovable', 'movable'],
    ['itemname', 'displayname', 'name'], ['amount', 'amt', 'count'], ['period', 'duration', 'ระยะเวลา'],
  ];
  const exportHeader = '[EventInventoryItem]\tKind\tOption\tPeriod\tCount';
  const periodLabel = /^(?:ถาวร|permanent|\d+\s*(?:วัน|ชั่วโมง|นาที|days?|hours?|hrs?|minutes?|mins?)\.?)$/i;
  const yesNo = /^(?:yes|no)$/i;
  const tailLayouts = [
    [4, 5, 6, 7, 8], // Stackable, Itemmove, Name, Amount, Period
    [4, 6, 8, 7, 5], // Stackable, Name, Period, Amount, Itemmove
    [4, 6, 7, 8, 5],
    [4, 5, 6, 8, 7],
    [4, 6, 7, 8],
    [4, 6, 8, 7],
    [6, 7, 8, 4, 5],
    [6, 8, 7, 4, 5],
  ];
  const recordedEpicStats = new Map([
    // This option has different display values on other costumes.
    ['33556322:806758360', ['Max Critical Rate +5%', 'Critical Rate +4%', 'Critical DMG +4%']],
  ]);

  function parseDelimitedRows(text, delimiter = '\t') {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let closedQuote = false;

    if (text.startsWith('\uFEFF')) text = text.slice(1);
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
      } else if (character === delimiter || character === '\n' || character === '\r') {
        row.push(field);
        field = '';
        closedQuote = false;
        if (character !== delimiter) {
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

  function splitRewardName(value) {
    const groups = Array.from(value.matchAll(
      /\((?!\s*(?:chaos\s+)?upgrade\b)\s*([\p{L}][^()\r\n]*?)\s*([+\-]\s*\d+(?:[.,]\d+)?\s*%?)\s*\)/giu,
    ));
    const separator = /^(?:[\s,;]|<br\s*\/?>)*$/i;
    let start = value.length;
    const stats = [];
    for (const match of groups.reverse()) {
      if (!separator.test(value.slice(match.index + match[0].length, start))) break;
      stats.unshift(match[1].trim() + ' ' + match[2].replace(/\s+/g, ''));
      start = match.index;
    }
    if (!stats.length) return { name: value, suffix: '', stats };
    const name = value.slice(0, start).replace(/(?:\s|<br\s*\/?>)+$/gi, '');
    return { name, suffix: value.slice(name.length), stats };
  }

  function scoreLayout(row, layout) {
    let score = 0;
    for (const [position, value] of row.slice(4).entries()) {
      if (!value) continue;
      const column = layout[position];
      const flag = yesNo.test(value);
      const period = periodLabel.test(value);
      const amount = integer(value) !== null;
      if (column === undefined) score -= 20;
      else if (column === 4 || column === 5) score += flag ? 4 : -5;
      else if (column === 6) score += flag || period || amount ? -5 : 5;
      else if (column === 7) score += amount ? 3 : -4;
      else if (column === 8) score += period ? 4 : -3;
    }
    return score;
  }

  function bestLayout(rows, preferred = tailLayouts[0]) {
    return tailLayouts.reduce((best, candidate) => {
      const score = rows.reduce((sum, row) => sum + scoreLayout(row, candidate), 0);
      return score > best.score ? { layout: candidate, score } : best;
    }, { layout: preferred, score: rows.reduce((sum, row) => sum + scoreLayout(row, preferred), 0) }).layout;
  }

  function rewardHeaderOrder(row) {
    const names = row.map(cell => cell.toLowerCase().replace(/[\s_.?:#-]/g, ''));
    return headerNames.map(aliases => names.findIndex(cell => aliases.includes(cell)));
  }

  function parseRewardRows(text) {
    const input = text.replace(/^\uFEFF/, '');
    const first = input.split(/\r\n|\n|\r/).find(line => line.trim()) ?? '';
    const markdown = !first.includes('\t') && first.includes('|');
    const raw = markdown ? parseMarkdown(input) : parseDelimitedRows(input);
    const rows = [];
    for (const cells of raw) {
      const row = cells.map(cell => cell.trim());
      if (!row.some(Boolean) || (markdown && row.every(cell => /^:?-{3,}:?$/.test(cell)))) continue;
      const annotation = splitRewardName(row[0]);
      const previous = rows.at(-1);
      // Some plain-text clipboards leave the second line of a display name unquoted.
      if (previous && annotation.stats.length && !annotation.name && previous.length >= 5 &&
          splitRewardName(previous.at(-1)).name && !yesNo.test(previous.at(-1)) &&
          !periodLabel.test(previous.at(-1)) && integer(previous.at(-1)) === null) {
        previous[previous.length - 1] += '\n' + row[0];
        previous.push(...row.slice(1));
      } else {
        rows.push(row);
      }
    }

    const head = rows[0]?.map(cell => cell.toLowerCase().replace(/[\s_.?:#-]/g, '')) ?? [];
    const order = rewardHeaderOrder(rows[0] ?? []);
    const recognized = order.filter(index => index >= 0).length;
    const hasHeader = head.length > 0 &&
      (recognized === head.length || headerNames[0].includes(head[0]) || recognized >= 3);
    if (hasHeader && headerNames.some(aliases => head.filter(cell => aliases.includes(cell)).length > 1)) {
      throw new Error('The pasted header contains duplicate reward columns.');
    }
    const body = hasHeader ? rows.slice(1) : rows;
    if (!body.length) throw new Error('Paste at least one reward row.');

    const batchLayout = hasHeader ? null : bestLayout(body);
    return body.map((row, index) => {
      const width = hasHeader ? head.length : columns.length;
      if (row.slice(width).some(Boolean)) {
        throw new Error('Pasted row ' + (index + 1) + ' has more cells than its reward columns.');
      }
      if (hasHeader) return columns.map((_, position) => row[order[position]] ?? '');
      const layout = bestLayout([row], batchLayout);
      const mapped = columns.map((_, position) => position < 4 ? row[position] ?? '' : '');
      for (const [position, value] of row.slice(4).entries()) {
        if (layout[position] !== undefined) mapped[layout[position]] = value;
      }
      return mapped;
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
      .replace(/(\d+)\s*(?:นาที|minutes?|mins?)\.?(?=\s*\))/gi, '$1min')
      .replace(/[\s\u200b]+/g, '');
  }

  function durationValue(text, durations) {
    const value = text.normalize('NFKC').trim();
    if (/^(?:ถาวร|permanent)$/i.test(value)) return durations.Permanent;
    const parts = /^(\d+)\s*(วัน|ชั่วโมง|นาที|days?|hours?|hrs?|minutes?|mins?)\.?$/i.exec(value);
    if (!parts) return undefined;
    const [, amount, unit] = parts;
    const family = /^(?:วัน|day)/i.test(unit) ? 'Day' : /^(?:ชั่วโมง|hour|hr)/i.test(unit) ? 'Hour' : 'Minute';
    return durations[family + Number(amount)];
  }

  function isTimedBead(itemIndex, catalogue) {
    // Stat and service buff beads. Wing rentals and storage unlocks have their own options.
    const index = typeof itemIndex === 'string' ? integer(itemIndex) : itemIndex;
    return catalogue?.get(String(index))?.some(name =>
      /^blessing bead\s*-\s*(?:(?:(?:force wing|skill|pet)\s+)?exp|axp|wexp|(?:box\s+)?drop rate|plus|superior|supreme|ultimate|alz bomb rate|t point)\b/i.test(name)) ?? false;
  }

  function namedBuffDuration(name, durations) {
    const normalized = name.normalize('NFKC');
    const suffix = /(?:\(\s*(\d+\s*[\p{L}\p{M}.]+)\s*\)|\s+(\d+\s*[\p{L}\p{M}.]+))\s*$/u.exec(normalized);
    if (!suffix) return {};
    const duration = durationValue(suffix[1] ?? suffix[2], durations);
    return duration === undefined ? {} : { duration, base: normalized.slice(0, suffix.index).trimEnd() };
  }

  function rewardPeriods(codec) {
    const units = { Day: 'วัน', Hour: 'ชั่วโมง', Minute: 'นาที' };
    return Object.entries(codec.DurationIndex).map(([name, index]) => {
      if (name === 'Permanent') return [index, 'ถาวร'];
      const [, unit, amount] = /^(Day|Hour|Minute)(\d+)$/.exec(name);
      return [index, amount + ' ' + units[unit]];
    });
  }

  function fillRewardRow(row, codec, catalogue, periods = new Map(rewardPeriods(codec))) {
    const completed = [...row];
    const kind = integer(completed[0]);
    if (!completed[1] && kind !== null) {
      completed[1] = String(codec.decodeItemKind(kind).ItemIndex);
    }
    const index = integer(completed[1]);
    const names = index === null ? [] : catalogue.get(String(index)) ?? [];
    const potion = codec.AmpMasterPotion;
    if (!completed[6] && names.length === 1) {
      completed[6] = names[0];
      if (index === potion?.itemIndex && integer(completed[2]) === potion.itemOption) {
        completed[6] += ' x' + potion.quantity;
      }
    }
    if (!completed[7]) completed[7] = '1';

    const bead = isTimedBead(index, catalogue);
    const periodField = bead ? 2 : 3;
    if (!completed[periodField] && completed[8]) {
      const duration = durationValue(completed[8], codec.DurationIndex);
      if (duration !== undefined) completed[periodField] = String(duration);
    }
    if (bead && !completed[3]) {
      const { duration } = namedBuffDuration(splitRewardName(completed[6]).name, codec.DurationIndex);
      if (duration !== undefined) completed[3] = String(duration);
    }
    if (!completed[8]) {
      const duration = integer(completed[periodField]);
      if (duration !== null) completed[8] = periods.get(Number(duration)) ?? '';
    }
    return completed;
  }

  function buildRewardRow(details, codec, catalogue, periods) {
    const index = integer(details.itemIndex.trim());
    if (index === null) throw new Error('Enter a valid base Item ID.');
    const kind = codec.encodeItemKind(index, details.modifiers);
    const potion = codec.AmpMasterPotion;
    const bead = isTimedBead(index, catalogue);
    const input = integer(details.itemOption.trim());
    const option = index === potion?.itemIndex && details.stackable && input === potion.quantity ? potion.itemOption : input;
    if (option === null || (details.stackable && !bead && option < 1n)) {
      throw new Error(details.stackable && !bead ? 'Enter a positive stack quantity.' : 'Enter a valid ItemOption.');
    }
    return fillRewardRow([
      String(kind), String(index), String(option), details.duration,
      details.stackable ? 'Yes' : 'No', details.movable ? 'Yes' : 'No',
      details.name.trim(), details.amount, '',
    ], codec, catalogue, periods);
  }

  function checkRewardRow(row, codec, catalogue) {
    const [kindText, indexText, optionText, durationText, stackable, movable, displayName, amountText, period] = row.map(value => value.trim());
    const { name, stats, suffix: nameSuffix } = splitRewardName(displayName);
    const errors = [];
    const notes = [];
    const diagnostics = [];
    const flag = (severity, fields, message, fixes) => {
      (severity === 'error' ? errors : notes).push(message);
      diagnostics.push(fixes ? { severity, fields, message, fixes } : { severity, fields, message });
    };
    const kind = integer(kindText);
    const index = integer(indexText);
    const option = integer(optionText);
    const duration = integer(durationText);
    const amount = integer(amountText);

    if (kind === null) flag('error', [0], 'ItemKind must be an unsigned integer.');
    if (index === null) flag('error', [1], 'ItemIndex must be an unsigned integer.');
    if (option === null) flag('error', [2], 'ItemOption must be an unsigned integer.');
    if (duration === null) flag('error', [3], 'DurationIndex must be an unsigned integer.');
    if (amount === null || amount < 1n) flag('error', [7], 'Amount must be a positive integer.');
    for (const [field, label, value] of [[4, 'Stackable', stackable], [5, 'Itemmove', movable]]) {
      if (!value) flag('review', [field], label + ' is empty.');
      else if (!yesNo.test(value)) flag('error', [field], label + ' must be Yes or No.');
    }

    const decoded = kind === null ? null : codec.decodeItemKind(kind);
    if (decoded && index !== null && decoded.ItemIndex !== index) {
      flag('error', [1, 0], 'ItemKind resolves to ItemIndex ' + decoded.ItemIndex + '.');
    }
    const names = index === null ? undefined : catalogue.get(String(index));
    if (index !== null && !names) flag('review', [1], 'ItemIndex is absent from the catalogue.');
    else if (names && !names.length) flag('review', [1], 'The catalogue has no name for this ID.');

    const potion = index === codec.AmpMasterPotion?.itemIndex ? codec.AmpMasterPotion : null;
    const bead = isTimedBead(index, catalogue);
    const buff = bead ? namedBuffDuration(name, codec.DurationIndex) : {};
    const baseDisplayName = buff.base ?? name;
    const quantity = /([\s\u00a0]*[x×]\s*)(\d{1,3}(?:,\d{3})+|\d+)\s*$/i.exec(baseDisplayName);
    const namedQuantity = quantity ? BigInt(quantity[2].replace(/,/g, '')) : null;
    const validDuration = code => code !== null && Object.values(codec.DurationIndex).includes(Number(code));
    const knownOption = (bead && validDuration(option)) || Boolean(potion && kind === potion.itemKind && option === potion.itemOption);
    if (potion && option !== null) {
      const isPotionName = names?.some(alias => nameKey(alias) === nameKey(quantity ? name.slice(0, quantity.index) : name));
      if (option === potion.itemOption) {
        if (decoded?.ItemIndex === index && kind !== potion.itemKind) {
          flag('mismatch', [0, 2], 'The recorded Amp. Master Potion x2 uses account-bound ItemKind ' + potion.itemKind + '.',
            [{ field: 0, label: 'Use recorded ItemKind ' + potion.itemKind, value: String(potion.itemKind) }]);
        }
        if (isPotionName && quantity && namedQuantity !== potion.quantity) {
          flag('error', [6, 2], 'Amp. Master Potion ItemOption ' + potion.itemOption + ' represents x' + potion.quantity + '.',
            [{ field: 6, label: 'Use recorded quantity x' + potion.quantity,
              value: name.slice(0, quantity.index) + quantity[1] + potion.quantity + nameSuffix }]);
        }
      } else {
        const fixes = isPotionName && namedQuantity === potion.quantity
          ? [{ field: 2, label: 'Use recorded ItemOption ' + potion.itemOption, value: String(potion.itemOption) }]
          : [];
        flag('review', [2], 'Unverified Amp. Master Potion option. The recorded x2 option is ' + potion.itemOption + '.', fixes);
      }
    }

    if (!name) {
      flag('review', [6], 'Item Name is empty.');
    } else if (names?.length) {
      const keys = names.map(nameKey);
      if (!keys.includes(nameKey(baseDisplayName)) && !keys.includes(nameKey(displayName))) {
        const upgrade = /(?:\(\s*(?:Chaos\s+)?Upgrade\s*\+\s*(\d+)\s*\)|\s*\+\s*(\d+))\s*$/i.exec(name);
        const suffix = quantity ?? upgrade;
        const baseName = suffix ? baseDisplayName.slice(0, suffix.index) : baseDisplayName;
        if (!keys.includes(nameKey(baseName))) {
          flag('review', [6], 'Catalogue name: ' + names[0] + (names.length > 1 ? ' (and other aliases)' : '') + '.');
        } else if (!potion && !bead && quantity && /^yes$/i.test(stackable) && option !== null && namedQuantity !== option) {
          flag('error', [2, 6], 'Stack quantity in Item Name differs from ItemOption ' + option + '.');
        } else if (upgrade && decoded && BigInt(upgrade[1] ?? upgrade[2]) !== BigInt(decoded.upgradeLevel)) {
          flag('error', [0, 6], 'Upgrade in Item Name differs from decoded +' + decoded.upgradeLevel + '.');
        }
      }
    }

    const recorded = recordedEpicStats.get(String(index) + ':' + String(option));
    if (stats.length && recorded) {
      const statKeys = values => values.map(nameKey).sort().join('|');
      if (statKeys(stats) !== statKeys(recorded)) {
        flag('mismatch', [6, 2], 'Pasted stats differ from the recorded stats for this item and option.');
      }
    }

    if (bead) {
      if (option !== null && !validDuration(option)) {
        flag('review', [2], 'Bead ItemOption is outside the supplied item availability duration table.');
      } else if (option !== null) {
        const periodIndex = durationValue(period, codec.DurationIndex);
        if (periodIndex === undefined) {
          flag('review', [8], 'Period label could not be matched to the bead item availability table.');
        } else if (BigInt(periodIndex) !== option) {
          const label = new Map(rewardPeriods(codec)).get(Number(option));
          flag('mismatch', [2, 8], 'For this bead, Period describes item availability and maps to ItemOption ' + periodIndex + '.',
            [{ field: 2, label: 'Set ItemOption to ' + periodIndex + ' (keep the Period label)', value: String(periodIndex) },
              { field: 8, label: 'Set Period to "' + label + '" (keep the ItemOption)', value: label }]);
        }
      }
      if (duration !== null && !validDuration(duration)) {
        flag('review', [3], 'Bead DurationIndex is outside the supplied buff duration table.');
      } else if (duration !== null && buff.duration !== undefined && BigInt(buff.duration) !== duration) {
        flag('mismatch', [3, 6], 'The buff duration in the bead name maps to DurationIndex ' + buff.duration + '.',
          [{ field: 3, label: 'Set DurationIndex to ' + buff.duration + ' (keep the name)', value: String(buff.duration) }]);
      }
    } else if (duration !== null) {
      const periodIndex = durationValue(period, codec.DurationIndex);
      if (!Object.values(codec.DurationIndex).includes(Number(duration))) {
        flag('review', [3], 'DurationIndex is outside the supplied duration table.');
      } else if (periodIndex === undefined) {
        flag('review', [8], 'Period label could not be matched to the duration table.');
      } else if (BigInt(periodIndex) !== duration) {
        flag('mismatch', [3, 8], 'Period label maps to DurationIndex ' + periodIndex + ' in the supplied table.');
      }
    }

    return { errors, notes, diagnostics, knownOption, fields: errors.length ? null : [kind, option, duration, amount].map(String) };
  }

  function rewardEpicPreview(row, codec, kindCodec, catalogue) {
    const { name, stats } = splitRewardName(row[6]);
    const [index, option] = [integer(row[1].trim()), integer(row[2].trim())];
    if (kindCodec && isTimedBead(index, catalogue)) {
      const periods = new Map(rewardPeriods(kindCodec));
      const label = code => code === null ? '—' : periods.get(Number(code)) ?? 'Unmapped ' + code;
      return 'Item available: ' + label(option) + ' · Buff lasts: ' + label(integer(row[3]));
    }
    const potion = kindCodec?.AmpMasterPotion;
    if (index === potion?.itemIndex) {
      return option === potion.itemOption ? 'Recorded ItemOption ' + option + ' · x' + potion.quantity + ' per award' : '';
    }
    const recorded = recordedEpicStats.get(String(index) + ':' + String(option));
    if (stats.length) return 'Pasted stats · ' + stats.join(' · ');
    if (recorded) return 'Epic / slots · ' + recorded.join(' · ');
    if (!codec || option === null || option <= 0n || option > 0xFFFFFFFFn || /^yes$/i.test(row[4].trim())) return '';

    const decoded = codec.decodeEpic(option);
    const costume = /costume/i.test(name);
    if (!decoded.epicEnabled || !decoded.epicTier ||
        (!costume && (!decoded.extraSlotCount || !decoded.groups.length || decoded.warnings.length))) return '';
    const groups = decoded.groups.map(group => group.code + ' × ' + group.count).join(', ');
    return (costume ? 'Epic' : 'Possible Epic') + ' · grade ' + decoded.epicTier + ' · code ' + decoded.epicMod +
      (groups ? ' · slot codes ' + groups : '') + (decoded.warnings.length ? ' · layout needs review' : '');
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

  const api = { columns, parseDelimitedRows, rewardHeaderOrder, parseRewardRows, splitRewardName, rewardPeriods, isTimedBead, fillRewardRow, buildRewardRow,
    checkRewardRow, rewardEpicPreview, buildRewardExport, buildExcelRows };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.cabalBulkRewards = api;
})();
