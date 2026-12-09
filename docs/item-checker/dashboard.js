(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const search = $('search');
  const number = new Intl.NumberFormat('en-US');
  const pageSize = 10;
  let catalogue = [];
  let byId = new Map();
  let page = 0;
  let matches = [];
  let lookupNote = '';

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function describeItem(id) {
    const item = byId.get(id);
    return item ? item.names.join(' · ') || 'Unnamed catalogue ID' : 'Item ID not found in the catalogue';
  }

  function showResult(target, fields, code, warning) {
    target.replaceChildren();
    target.hidden = false;
    target.classList.toggle('has-error', Boolean(warning));

    if (code !== undefined) {
      const output = element('div');
      output.className = 'code-result';
      const value = element('code', String(code));
      const copy = element('button', 'Copy');
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(String(code));
          copy.textContent = 'Copied';
        } catch {
          const range = document.createRange();
          range.selectNodeContents(value);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          copy.textContent = 'Selected';
        }
      });
      output.append(value, copy);
      target.append(output);
    }
    if (fields.length) {
      const list = element('dl');
      for (const [label, value] of fields) {
        const row = element('div');
        row.append(element('dt', label), element('dd', String(value)));
        list.append(row);
      }
      target.append(list);
    }
    if (warning) target.append(element('p', warning));
  }

  function useId(id, decoded) {
    const field = $('encode-id');
    field.value = id;
    if (decoded) {
      const controls = field.form.elements;
      controls.namedItem('upgradeLevel').value = decoded.upgradeLevel;
      controls.namedItem('extreme').value = decoded.extreme;
      controls.namedItem('divine').value = decoded.divine;
      controls.namedItem('accountsBelonging').checked = decoded.AccountsBelonging;
      controls.namedItem('characterAttribution').checked = decoded.CharacterAttribution;
      controls.namedItem('special').checked = decoded.Special;
    }
    $('encode-kind-result').hidden = true;
    $('kind').scrollIntoView();
    field.focus({ preventScroll: true });
  }

  function renderCatalogue() {
    const count = matches.length;
    const total = Math.max(1, Math.ceil(count / pageSize));
    $('lookup-status').textContent = lookupNote || (count
      ? number.format(count) + (count === 1 ? ' matching ID' : ' matching IDs')
      : 'No items match this search.');
    $('table-wrap').hidden = !count;
    $('pagination').hidden = total <= 1;
    $('prev-page').disabled = page === 0;
    $('next-page').disabled = page >= total - 1;
    $('page-label').textContent = 'Page ' + (page + 1) + ' of ' + number.format(total);

    const rows = matches.slice(page * pageSize, (page + 1) * pageSize).map(({ item, nameIndex }) => {
      const row = element('tr');
      const name = element('td', item.names[nameIndex] ?? 'Unnamed item');
      const otherNames = item.names.filter((_, index) => index !== nameIndex);
      if (otherNames.length) {
        const details = element('details');
        details.append(element('summary', otherNames.length + (otherNames.length === 1 ? ' other name' : ' other names')));
        const aliases = element('ul');
        aliases.append(...otherNames.map(alias => element('li', alias)));
        details.append(aliases);
        name.append(details);
      }
      const id = element('td', item.id);
      id.className = 'item-id';
      const action = element('td');
      const button = element('button', 'Use ID');
      button.type = 'button';
      button.setAttribute('aria-label', 'Use Item ID ' + item.id + ' in encoder');
      button.addEventListener('click', () => useId(item.id));
      const reward = element('button', 'Build reward');
      reward.type = 'button';
      reward.setAttribute('aria-label', 'Build reward for Item ID ' + item.id);
      reward.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('reward-item-selected', {
          detail: { id: item.id, name: item.names[nameIndex] ?? '' },
        }));
      });
      const actions = element('div');
      actions.className = 'lookup-actions';
      actions.append(button, reward);
      action.append(actions);
      row.append(name, id, action);
      return row;
    });
    $('item-results').replaceChildren(...rows);
  }

  function normalized(text) {
    return text.normalize('NFKC').toLowerCase();
  }

  function searchCatalogue() {
    page = 0;
    lookupNote = '';
    const query = normalized(search.value.trim());
    if (/^(?:[0-9]+|0x[0-9a-f]+)$/.test(query)) {
      const value = BigInt(query).toString();
      let item = byId.get(value);
      if (!item && globalThis.cabalItemKind) {
        const decoded = globalThis.cabalItemKind.decodeItemKind(query);
        item = byId.get(String(decoded.ItemIndex));
        if (item) {
          lookupNote = 'ItemKind ' + value + ' resolves to base ID ' + item.id + '.';
        }
      }
      matches = item ? [{ item, nameIndex: 0 }] : [];
      if (!item) lookupNote = 'No base ID matches this value in the catalogue.';
    } else {
      matches = [];
      const exact = [];
      for (const item of catalogue) {
        const exactIndex = query ? item.searchNames.indexOf(query) : -1;
        const matchIndex = query ? item.searchNames.findIndex(name => name.includes(query)) : 0;
        if (exactIndex >= 0) exact.push({ item, nameIndex: exactIndex });
        else if (matchIndex >= 0) matches.push({ item, nameIndex: matchIndex });
      }
      matches = exact.concat(matches);
    }
    renderCatalogue();
  }

  search.addEventListener('input', searchCatalogue);
  $('clear-search').addEventListener('click', () => {
    search.value = '';
    searchCatalogue();
    search.focus();
  });
  $('prev-page').addEventListener('click', () => { page--; renderCatalogue(); });
  $('next-page').addEventListener('click', () => { page++; renderCatalogue(); });

  const kindCodec = loadScript('./itemkind.js').then(() => globalThis.cabalItemKind, () => null);
  loadScript('./catalog.js').then(async () => {
    const data = globalThis.cabalItemCatalog;
    catalogue = data.items.map(([id, names]) => ({ id, names, searchNames: names.map(normalized) }));
    byId = new Map(catalogue.map(item => [item.id, item]));
    $('row-count').textContent = number.format(data.sourceRows);
    $('id-count').textContent = number.format(catalogue.length);
    $('unnamed-count').textContent = number.format(catalogue.filter(item => !item.names.length).length);
    await kindCodec;
    search.disabled = false;
    $('clear-search').disabled = false;
    searchCatalogue();
  }).catch(() => {
    $('lookup-status').textContent = 'Could not load the item catalogue. Reload this page to retry.';
  });

  function bindForm(formId, resultId, handler) {
    const form = $(formId);
    const result = $(resultId);
    const button = form.querySelector('button[type="submit"]');
    form.addEventListener('input', () => { result.hidden = true; });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fields = new FormData(form);
      button.disabled = true;
      try {
        await handler(fields, result);
      } catch (error) {
        showResult(result, [], undefined, error.message);
      } finally {
        button.disabled = false;
      }
    });
  }

  const field = (fields, name) => String(fields.get(name) ?? '').trim();
  const onOff = (flag) => flag ? 'On' : 'Off';

  bindForm('decode-kind', 'decode-kind-result', async (fields, result) => {
    const codec = await kindCodec;
    if (!codec) throw new Error('Could not load the ItemKind codec.');
    const decoded = codec.decodeItemKind(field(fields, 'kind'));
    const id = String(decoded.ItemIndex);
    const potion = codec.AmpMasterPotion;
    showResult(result, [
      ['Item', describeItem(id)],
      ['Base ID', id],
      ['Hex', decoded.hex],
      ['Normal / Chaos', decoded.upgradeLevel],
      ['Extreme', decoded.extreme],
      ['Divine', decoded.divine],
      ['Account belonging', onOff(decoded.AccountsBelonging)],
      ['Character attribution', onOff(decoded.CharacterAttribution)],
      ['Special', onOff(decoded.Special)],
      ...(decoded.ItemKind === potion.itemKind ? [['Recorded ItemOption', potion.itemOption + ' · x' + potion.quantity]] : []),
    ], decoded.ItemKind);
    const use = element('button', 'Edit in encoder');
    use.type = 'button';
    use.addEventListener('click', () => useId(id, decoded));
    result.append(use);
  });

  bindForm('encode-kind', 'encode-kind-result', async (fields, result) => {
    const codec = await kindCodec;
    if (!codec) throw new Error('Could not load the ItemKind codec.');
    const value = codec.encodeItemKind(field(fields, 'id'), {
      upgradeLevel: field(fields, 'upgradeLevel'),
      extreme: field(fields, 'extreme'),
      divine: field(fields, 'divine'),
      accountsBelonging: fields.has('accountsBelonging'),
      characterAttribution: fields.has('characterAttribution'),
      special: fields.has('special'),
    });
    const decoded = codec.decodeItemKind(value);
    const id = String(decoded.ItemIndex);
    showResult(result, [['Item', describeItem(id)], ['Base ID', id], ['Hex', decoded.hex]], value);
  });

  const encodeFields = {
    none: [],
    raw: [['value', 'Raw value']],
    stack: [['quantity', 'Quantity', '1']],
    'amp-potion': [['quantity', 'Quantity', '2']],
    scroll: [['forceCode', 'Force Code'], ['quantity', 'Quantity', '1']],
    stored: [['storedValue', 'Stored value'], ['quantity', 'Quantity', '1']],
  };
  const optionNotes = {
    unique: 'The meaning of bit 7 is unknown. Preserve it when editing an existing slot.',
    scroll: 'Force Code is a numeric stat identifier, such as 80 for Penetration.',
    'amp-potion': 'The workbook confirms the x2 option for this potion. Set the number of awards separately in Amount.',
  };

  function optionInput([name, label, value = '', required = true], type = 'text') {
    const container = element('label', label);
    const input = element('input');
    input.name = name;
    input.type = type;
    input.autocomplete = 'off';
    input.required = required;
    input.value = value;
    if (type === 'checkbox') container.prepend(input);
    else container.append(input);
    return container;
  }

  function renderOptionFields() {
    const action = $('option-action').value;
    const mode = $('option-mode').value;
    const holder = $('option-fields');
    holder.replaceChildren();
    const epic = mode === 'epic';
    $('epic-editor').hidden = !epic;
    $('option-action-field').hidden = epic;
    $('run-option').hidden = epic;
    $('option-result').hidden = true;
    if (epic) {
      $('option-warning').hidden = true;
      loadScript('./epic-editor.js').catch(() => {
        $('epic-status').textContent = 'Could not load the Epic editor.';
        $('epic-status').hidden = false;
      });
      return;
    }
    if (action === 'decode') {
      holder.append(optionInput(['value', 'ItemOption']));
    } else if (mode === 'unique') {
      for (let slot = 0; slot < 4; slot++) {
        const group = element('fieldset');
        group.className = 'unique-slot';
        group.append(
          element('legend', 'Slot ' + (slot + 1)),
          optionInput(['grade' + slot, 'Grade (0–7)', '0']),
          optionInput(['code' + slot, 'Code (0–15)', '0']),
          optionInput(['flag' + slot, ' Bit 7', 'on', false], 'checkbox'),
        );
        holder.append(group);
      }
    } else {
      holder.append(...encodeFields[mode].map(definition => optionInput(definition)));
    }
    const note = optionNotes[mode];
    $('option-warning').hidden = !note;
    $('option-warning').textContent = note ?? '';
    $('run-option').textContent = action === 'decode' ? 'Decode option' : 'Encode option';
  }

  $('option-action').addEventListener('change', renderOptionFields);
  $('option-mode').addEventListener('change', renderOptionFields);
  function openEpicFromLink() {
    if (location.hash !== '#epic-editor') return;
    $('option-mode').value = 'epic';
    renderOptionFields();
    requestAnimationFrame(() => $('epic-editor').scrollIntoView());
  }
  window.addEventListener('hashchange', openEpicFromLink);
  if (location.hash === '#epic-editor') openEpicFromLink();
  else renderOptionFields();

  function optionConfig(fields, mode) {
    if (mode === 'unique') {
      return { slots: Array.from({ length: 4 }, (_, index) => ({
        grade: field(fields, 'grade' + index),
        code: field(fields, 'code' + index),
        flag: fields.has('flag' + index),
      })) };
    }
    return Object.fromEntries(encodeFields[mode].map(([name]) => [name, field(fields, name)]));
  }

  function optionDetails(codec, mode, data) {
    switch (mode) {
      case 'none': return [['Option', 'None']];
      case 'raw': return [['Value', data.value]];
      case 'stack': return [['Quantity', data.quantity]];
      case 'scroll': {
        const stat = Object.keys(codec.ForceCode).find(key => BigInt(codec.ForceCode[key]) === data.forceCode);
        return [['Force Code', String(data.forceCode) + (stat ? ' · ' + stat : '')], ['Quantity', data.quantity]];
      }
      case 'stored': return [['Stored value', data.storedValue], ['Quantity', data.quantity]];
      case 'unique':
        return data.slots.map((slot, index) => ['Slot ' + (index + 1),
          'Grade ' + slot.grade + ' · Code ' + slot.code + ' · Bit 7 ' + onOff(slot.flag)]);
    }
  }

  bindForm('option-form', 'option-result', async (fields, result) => {
    const mode = field(fields, 'mode');
    if (mode === 'epic') return;
    const potion = mode === 'amp-potion' ? (await kindCodec)?.AmpMasterPotion : null;
    if (mode === 'amp-potion' && !potion) throw new Error('Could not load the potion rule.');
    if (!potion) await loadScript('./itemoptions.js');
    if (field(fields, 'action') !== $('option-action').value || mode !== $('option-mode').value) return;
    const decode = field(fields, 'action') === 'decode';
    let value;
    if (potion) {
      const input = field(fields, decode ? 'value' : 'quantity');
      if (BigInt(input) !== (decode ? potion.itemOption : potion.quantity)) {
        throw new Error('The workbook confirms only ItemOption ' + potion.itemOption + ' for x' + potion.quantity + '.');
      }
      value = potion.itemOption;
      showResult(result, [['Item', 'Amp. Master Potion'], ['Quantity per award', potion.quantity],
        ['Base ID', potion.itemIndex], ['Account-bound ItemKind', potion.itemKind]], value);
    } else {
      const codec = globalThis.cabalItemOption;
      value = decode ? field(fields, 'value') : codec.encodeItemOption(mode, optionConfig(fields, mode));
      const data = codec.decodeItemOption(mode, value);
      showResult(result, optionDetails(codec, mode, data), BigInt(value), data.warnings?.join(' · '));
    }
    const use = element('button', 'Use in Reward Builder');
    use.type = 'button';
    use.addEventListener('click', () => {
      if (potion) {
        document.dispatchEvent(new CustomEvent('reward-item-selected', {
          detail: { id: String(potion.itemIndex), name: 'Amp. Master Potion' },
        }));
      } else {
        document.dispatchEvent(new CustomEvent('reward-option-selected', {
          detail: { value: String(BigInt(value)) },
        }));
      }
    });
    result.append(use);
  });

  bindForm('checker', 'result', async (_, result) => {
    const input = $('inventory').value;
    await loadScript('./checker.js');
    const message = globalThis.checkEventInventory(input);
    result.hidden = false;
    result.textContent = message;
    result.classList.toggle('has-error', !message.startsWith('Format valid.'));
  });
})();
