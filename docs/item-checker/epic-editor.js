(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const editor = $('epic-editor');
  const controls = $('epic-controls');
  const capacity = $('epic-capacity');
  const enabled = $('epic-enabled');
  const mod = $('epic-mod');
  const tier = $('epic-tier');
  const source = $('epic-input');
  const experimental = $('epic-experimental');
  const loadStatus = $('epic-load-status');
  const slots = Array.from(editor.querySelectorAll('[data-epic-slot]'));
  const slotStates = Array.from(editor.querySelectorAll('[data-slot-state]'));
  let codec;
  let imported;
  let current = null;

  function updateAvailability() {
    const count = Number(capacity.value);
    slots.forEach((slot, index) => {
      const available = index < count;
      slot.disabled = !available;
      if (!available) slot.value = '0';
      slotStates[index].textContent = available ? 'Available' : 'Unavailable';
      slotStates[index].classList.toggle('hint', !available);
    });
  }

  function showValue(value, message = '', error = false) {
    current = value;
    $('epic-decimal').textContent = value === null ? '—' : String(value);
    $('epic-hex').textContent = value === null ? '—' : '0x' + value.toString(16).toUpperCase();
    $('epic-status').textContent = message;
    $('epic-status').hidden = !message;
    $('epic-status').classList.toggle('epic-error', error);
    $('epic-copy').disabled = value === null;
    $('epic-reward').disabled = value === null;
    $('epic-copy-status').textContent = '';
  }

  function readSlots() {
    return slots.slice(0, Number(capacity.value)).map(slot => slot.value);
  }

  function preview() {
    const regular = readSlots();
    // Keep the original packed group order when only the Epic fields change.
    const sameSlots = imported?.capacity === Number(capacity.value) && imported.signature === regular.join(',');
    try {
      const value = codec.encodeEpic({
        epicEnabled: enabled.checked,
        epicMod: mod.value,
        epicTier: tier.value,
        extraSlotCount: capacity.value,
        allowExperimental: experimental.checked,
        ...(sameSlots ? { groups: imported.groups } : { slots: regular }),
      });
      const decoded = codec.decodeEpic(value);
      showValue(value, decoded.warnings.join(' · '));
    } catch (error) {
      const message = error.message.replace('; use allowExperimental', '. Enable Allow experimental encoding to proceed.');
      showValue(null, message, true);
    }
  }

  controls.addEventListener('input', event => {
    if (event.target === capacity) updateAvailability();
    if (event.target === enabled && !enabled.checked) {
      mod.value = '0';
      tier.value = '0';
    }
    preview();
  });

  source.addEventListener('input', () => {
    loadStatus.textContent = '';
    loadStatus.hidden = true;
  });

  $('epic-load').addEventListener('submit', event => {
    event.preventDefault();
    if (!codec) return;
    const raw = source.value.trim();
    try {
      const decoded = codec.decodeEpic(raw);
      const maximum = codec.EpicLimits.MaxExtraSlots;
      enabled.checked = decoded.epicEnabled;
      mod.value = decoded.epicMod;
      tier.value = decoded.epicTier;
      capacity.value = Math.min(decoded.extraSlotCount, maximum);
      slots.forEach((slot, index) => { slot.value = decoded.slots[index] ?? 0; });
      updateAvailability();

      imported = {
        capacity: decoded.extraSlotCount,
        signature: readSlots().join(','),
        groups: decoded.groups,
      };
      const warnings = [...decoded.warnings];
      if (decoded.extraSlotCount > maximum) {
        warnings.push('Encoded capacity is ' + decoded.extraSlotCount + '. The table displays at most three regular slots.');
      }
      if (decoded.slots.length > Number(capacity.value)) warnings.push('Some encoded mods do not fit in the displayed slots.');
      showValue(BigInt(raw), warnings.join(' · '));
      loadStatus.hidden = true;
    } catch (error) {
      loadStatus.textContent = error.message;
      loadStatus.hidden = false;
    }
  });

  $('epic-copy').addEventListener('click', async () => {
    if (current === null) return;
    try {
      await navigator.clipboard.writeText(String(current));
      $('epic-copy-status').textContent = 'Copied.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('epic-decimal'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      $('epic-copy-status').textContent = 'Selected. Use your keyboard to copy.';
    }
  });

  $('epic-reward').addEventListener('click', () => {
    if (current === null) return;
    document.dispatchEvent(new CustomEvent('reward-option-selected', {
      detail: { value: String(current) },
    }));
  });

  loadScript('./itemoptions.js').then(() => {
    codec = globalThis.cabalItemOption;
    controls.disabled = false;
    $('epic-decode').disabled = false;
    updateAvailability();
    preview();
  }).catch(() => showValue(null, 'Could not load the Epic ItemOption codec.', true));
})();
