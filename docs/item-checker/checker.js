(() => {
  const header = '[EventInventoryItem]\tKind\tOption\tPeriod\tCount';

  globalThis.checkEventInventory = function checkEventInventory(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((value, index) => ({
      number: index + 1,
      value,
    })).filter(({ value }) => value.trim() !== '');
    const [first, ...rows] = lines;

    if (first?.value !== header) {
      return 'Expected a tab-separated [EventInventoryItem], Kind, Option, Period, Count header.';
    }
    if (rows.length === 0) {
      return 'Add at least one item row.';
    }

    for (const [index, row] of rows.entries()) {
      const [ordinal, ...values] = row.value.split('\t');
      if (ordinal !== String(index) || values.length !== 4 || values.some((value) => !/^\d+$/.test(value))) {
        return `Line ${row.number} must contain row index ${index} and four tab-separated nonnegative integers.`;
      }
    }

    return `Format valid. Checked ${rows.length} item ${rows.length === 1 ? 'row' : 'rows'}.`;
  };
})();
